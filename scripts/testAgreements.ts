// The agreement rules: drafts are hidden from reps, publishing asks everyone to accept, a signup
// acceptance counts only once that signup is approved (never by email match), a new version asks
// again, a double click records once, published versions can't be removed, and the reminder emails
// don't repeat. Logs emails instead of sending, refuses production, deletes what it makes.
// Run it only on a database with no real agreement: its test versions become "current" meanwhile.
//
//   export DATABASE_URL="$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-)"
//   pnpm dlx tsx --env-file=.env.local scripts/testAgreements.ts
import "dotenv/config";
delete process.env.RESEND_API_KEY;
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import {
  AgreementError,
  acceptAsAffiliate,
  acceptanceStatus,
  createDraft,
  currentAgreement,
  deleteDraft,
  pendingAgreementFor,
  publishAgreement,
} from "../src/lib/agreements/service";
import { emailPendingBatch } from "../src/lib/agreements/notify";
import { deleteFile } from "../src/lib/storage";

const TAG = `agr${Date.now()}`;
const say = (s: string) => process.stdout.write(`${s}\n`);
const ok = (label: string) => say(`  ✓ ${label}`);
const proof = { ipAddress: "203.0.113.7", userAgent: "test" };
console.log = () => {}; // the email stand-in prints whole messages

async function refused(call: Promise<unknown>, status: number) {
  await assert.rejects(call, (err) => err instanceof AgreementError && err.status === status);
}

const draft = (version: string, body = "%PDF-1.4 test") =>
  createDraft({ version, title: `Test agreement ${TAG}`, fileName: "t.pdf", body: Buffer.from(body), adminEmail: "admin@example.test" });

async function main() {
  const host = (process.env.DATABASE_URL ?? "").replace(/.*@([^/]+)\/.*/, "$1");
  say(`database host: ${host}`);
  if (!host || host.match(/cold-forest|silent-breeze/)) throw new Error("Refusing to run against production.");
  if (await currentAgreement()) throw new Error("An agreement is already published here; not running over it.");

  const make = (n: string) =>
    prisma.affiliate.create({ data: { userEmail: `${TAG}-${n}@example.test`, status: "approved", referralSlug: `${TAG}${n}` } });
  const [existing, viaSignup] = [await make("a"), await make("b")];

  try {
    await refused(draft(`${TAG}-bad`, "hello"), 400);
    const v1 = await draft(`${TAG}-1`);
    await refused(draft(`${TAG}-1`), 409);
    assert.equal(await pendingAgreementFor(existing.id), null);
    ok("only PDFs, unique versions; a draft asks nothing of anyone");

    await publishAgreement(v1.id, "admin@example.test");
    await refused(publishAgreement(v1.id, "admin@example.test"), 409);
    await refused(deleteDraft(v1.id), 409);
    assert.equal((await pendingAgreementFor(existing.id))?.id, v1.id);
    ok("publishing asks existing reps; a published version can't be republished or deleted");

    // Someone typing an existing rep's email into the public form must not accept for them.
    const stranger = await prisma.salesRepSignup.create({ data: { email: existing.userEmail } });
    const accept = (salesRepSignupId: string, email: string) =>
      prisma.agreementAcceptance.create({ data: { agreementId: v1.id, salesRepSignupId, email, ipAddress: "x", source: "signup" } });
    await accept(stranger.id, existing.userEmail);
    assert.ok(await pendingAgreementFor(existing.id));
    ok("an unapproved signup with the same email does not count");

    const signup = await prisma.salesRepSignup.create({ data: { email: viaSignup.userEmail, linkedAffiliateId: viaSignup.id } });
    await accept(signup.id, viaSignup.userEmail);
    assert.equal(await pendingAgreementFor(viaSignup.id), null);
    ok("the approved signup's acceptance counts");

    await Promise.all([1, 2, 3].map(() => acceptAsAffiliate(existing.id, v1.id, proof)));
    assert.equal(await prisma.agreementAcceptance.count({ where: { affiliateId: existing.id } }), 1);
    assert.equal(await pendingAgreementFor(existing.id), null);
    let status = await acceptanceStatus(v1.id);
    assert.ok([existing.id, viaSignup.id].every((id) => status.accepted.some((a) => a.id === id)));
    ok("accepting records once, even on simultaneous clicks");

    const v2 = await draft(`${TAG}-2`);
    await publishAgreement(v2.id, "admin@example.test");
    assert.equal((await pendingAgreementFor(existing.id))?.id, v2.id);
    assert.equal((await pendingAgreementFor(viaSignup.id))?.id, v2.id);
    await refused(acceptAsAffiliate(existing.id, v1.id, proof), 409);
    ok("a new version asks everyone again, and the old one can't be accepted");

    status = await acceptanceStatus(v2.id);
    const total = status.pending.length;
    const first = await emailPendingBatch({ gapMs: 0, batch: 1 });
    assert.equal(first.sent, 1);
    assert.equal(first.remaining, total - 1);
    const rest = await emailPendingBatch({ gapMs: 0, batch: 1000 });
    assert.equal(rest.sent, total - 1);
    assert.deepEqual(await emailPendingBatch({ gapMs: 0 }), { sent: 0, failed: 0, remaining: 0 });
    ok(`reminders go to all ${total} pending in batches and are not repeated`);
  } finally {
    const mine = await prisma.agreement.findMany({ where: { version: { startsWith: TAG } } });
    await prisma.agreementAcceptance.deleteMany({ where: { agreementId: { in: mine.map((a) => a.id) } } });
    await prisma.agreement.deleteMany({ where: { id: { in: mine.map((a) => a.id) } } });
    for (const a of mine) await deleteFile(a.fileKey).catch(() => {});
    await prisma.salesRepSignup.deleteMany({ where: { email: { startsWith: TAG } } });
    await prisma.affiliate.deleteMany({ where: { id: { in: [existing.id, viaSignup.id] } } });
    await prisma.emailLog.deleteMany({ where: { subject: { contains: TAG } } });
  }
  say("all agreement checks passed");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
