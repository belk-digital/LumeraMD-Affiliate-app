// The W-9 rules: only real PDF/PNG/JPG files, a signup upload counts only once that signup is
// approved (never by email match), verify and reject, old application W-9s still count, and the
// payout block applies only while the switch is on. Logs emails instead of sending, refuses
// production, deletes what it makes and puts the switch back.
//
//   export DATABASE_URL="$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-)"
//   pnpm dlx tsx --env-file=.env.local scripts/testW9.ts
import "dotenv/config";
delete process.env.RESEND_API_KEY;
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import {
  W9Error,
  reviewW9,
  setW9Required,
  storeW9File,
  uploadW9ForAffiliate,
  w9BlocksPayout,
  w9Required,
  w9StatusFor,
} from "../src/lib/w9/service";
import { PayoutError, requestPayout } from "../src/lib/payouts/service";
import { W9_REMINDER_SUBJECT, emailMissingW9Batch } from "../src/lib/w9/notify";
import { deleteFile } from "../src/lib/storage";

const TAG = `w9t${Date.now()}`;
const say = (s: string) => process.stdout.write(`${s}\n`);
const ok = (label: string) => say(`  ✓ ${label}`);
console.log = () => {}; // the email stand-in prints whole messages

const pdf = { name: "w9.pdf", body: Buffer.from("%PDF-1.4 test") };
const state = async (id: string) => (await w9StatusFor(id)).state;

async function main() {
  const host = (process.env.DATABASE_URL ?? "").replace(/.*@([^/]+)\/.*/, "$1");
  say(`database host: ${host}`);
  if (!host || host.match(/cold-forest|silent-breeze/)) throw new Error("Refusing to run against production.");

  const startedAt = new Date();
  const wasRequired = await w9Required();
  const make = (n: string) =>
    prisma.affiliate.create({
      data: {
        userEmail: `${TAG}-${n}@example.test`,
        status: "approved",
        referralSlug: `${TAG}${n}`,
        totalCommissionApproved: 100,
        minimumPayoutThreshold: 50,
      },
    });
  const [a, b, c] = [await make("a"), await make("b"), await make("c")];
  const ids = [a.id, b.id, c.id];

  try {
    await assert.rejects(storeW9File({ name: "w9.pdf", body: Buffer.from("<html>") }), W9Error);
    const png = await storeW9File({ name: "scan.png", body: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]) });
    assert.equal(png.fileType, "image/png");
    await deleteFile(png.fileKey);
    ok("the file type comes from the file itself");

    // Someone typing an existing rep's email into the public form must not give them a W-9.
    const stranger = await prisma.salesRepSignup.create({ data: { email: a.userEmail } });
    const onSignup = async (salesRepSignupId: string) =>
      prisma.w9Form.create({ data: { ...(await storeW9File(pdf)), salesRepSignupId, source: "signup" } });
    await onSignup(stranger.id);
    assert.equal(await state(a.id), "missing");
    const signup = await prisma.salesRepSignup.create({ data: { email: b.userEmail, linkedAffiliateId: b.id } });
    await onSignup(signup.id);
    assert.equal(await state(b.id), "pending");
    ok("a signup upload counts only for the affiliate it was approved into");

    await setW9Required(false);
    assert.equal(await w9BlocksPayout(a.id), null);
    await setW9Required(true);
    await assert.rejects(requestPayout(a.id, { amount: 60, payoutMethod: "PayPal" }), (e) => e instanceof PayoutError && e.status === 409);
    ok("payouts are blocked only while the switch is on");

    const first = await uploadW9ForAffiliate(a.id, pdf);
    assert.equal(await state(a.id), "pending");
    assert.match((await w9BlocksPayout(a.id))!, /reviewing/);
    await assert.rejects(reviewW9(first.id, "rejected", "admin@example.test"), W9Error);
    await reviewW9(first.id, "rejected", "admin@example.test", "Not signed");
    await reviewW9(first.id, "rejected", "admin@example.test", "Not signed");
    assert.equal(await state(a.id), "rejected");
    assert.equal(await prisma.notification.count({ where: { affiliateId: a.id, type: "w9_rejected" } }), 1);
    ok("rejecting needs a reason and tells the rep once");

    const second = await uploadW9ForAffiliate(a.id, pdf);
    assert.equal(await state(a.id), "pending");
    await reviewW9(second.id, "verified", "admin@example.test");
    assert.equal(await state(a.id), "verified");
    await uploadW9ForAffiliate(a.id, pdf);
    assert.equal(await state(a.id), "verified");
    const payout = await requestPayout(a.id, { amount: 60, payoutMethod: "PayPal" });
    assert.equal(payout.amount, 60);
    ok("a verified rep can request a payout, and a later upload doesn't undo it");

    await prisma.affiliateApplication.create({
      data: { displayName: "Old", email: c.userEmail, linkedAffiliateId: c.id, w9VerifiedAt: new Date() },
    });
    assert.equal(await state(c.id), "verified");
    assert.equal(await w9BlocksPayout(c.id), null);
    ok("a W-9 verified on the old application form still counts");

    // a and c are verified, b is waiting for review, d has none.
    const d = await make("d");
    ids.push(d.id);
    const mine = () => prisma.emailLog.findMany({ where: { subject: W9_REMINDER_SUBJECT, toEmail: { startsWith: TAG } } });
    const run = await emailMissingW9Batch({ gapMs: 0, batch: 1000 });
    assert.ok(run.sent >= 1);
    assert.deepEqual((await mine()).map((l) => l.toEmail), [d.userEmail]);
    assert.deepEqual(await emailMissingW9Batch({ gapMs: 0 }), { sent: 0, failed: 0, remaining: 0 });
    ok("the reminder goes only to those with no usable W-9, and not twice in a day");
  } finally {
    await setW9Required(wasRequired);
    const signups = await prisma.salesRepSignup.findMany({ where: { email: { startsWith: TAG } }, select: { id: true } });
    const where = { OR: [{ affiliateId: { in: ids } }, { salesRepSignupId: { in: signups.map((s) => s.id) } }] };
    for (const f of await prisma.w9Form.findMany({ where })) await deleteFile(f.fileKey).catch(() => {});
    await prisma.w9Form.deleteMany({ where });
    await prisma.salesRepSignup.deleteMany({ where: { email: { startsWith: TAG } } });
    await prisma.affiliateApplication.deleteMany({ where: { email: { startsWith: TAG } } });
    await prisma.affiliatePayout.deleteMany({ where: { affiliateId: { in: ids } } });
    await prisma.notification.deleteMany({ where: { affiliateId: { in: ids } } });
    await prisma.emailLog.deleteMany({
      where: { OR: [{ toEmail: { startsWith: TAG } }, { subject: W9_REMINDER_SUBJECT, status: "logged", createdAt: { gte: startedAt } }] },
    });
    await prisma.affiliate.deleteMany({ where: { id: { in: ids } } });
  }
  say("all W-9 checks passed");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
