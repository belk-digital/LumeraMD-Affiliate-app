// Welcome and bulk email: welcome off by default and sent once at the chosen moment, audiences,
// unsubscribe links, batches that never send twice, stop and retry, and escaping. Logs emails instead
// of sending, refuses production, deletes what it makes and puts the settings back.
//
//   export DATABASE_URL="$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-)"
//   pnpm dlx tsx --env-file=.env.local scripts/testEmails.ts
import "dotenv/config";
delete process.env.RESEND_API_KEY;
process.env.AFFILIATE_SESSION_SECRET ||= "test-secret";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import { buildMessageEmail, parseContent, personalise } from "../src/lib/email/message";
import { emailFromLink, optOut, unsubscribeQuery } from "../src/lib/email/unsubscribe";
import { saveWelcomeTemplate, sendWelcome } from "../src/lib/email/welcome";
import { cancelBroadcast, createBroadcast, recipientsFor, sendBatch } from "../src/lib/email/broadcast";
import { mailingAddress, postalAddress, setMailingAddress } from "../src/lib/email/settings";
import { exportTemplate, importTemplates } from "../src/lib/email/import";
import { createTemplate, deleteTemplate, duplicateTemplate, setTemplateStatus, updateTemplate } from "../src/lib/email/library";

const TAG = `em${Date.now()}`;
const say = (s: string) => process.stdout.write(`${s}\n`);
const ok = (label: string) => say(`  ✓ ${label}`);
console.log = () => {}; // the email stand-in prints whole messages

const mail = (n: string) => `${TAG}.${n}@example.com`;
const logged = (to: string, subject?: string) => prisma.emailLog.count({ where: { toEmail: to, ...(subject ? { subject } : {}) } });

async function main() {
  const host = (process.env.DATABASE_URL ?? "").replace(/.*@([^/]+)\/.*/, "$1");
  say(`database host: ${host}`);
  if (!host || host.match(/cold-forest|silent-breeze/)) throw new Error("Refusing to run against production.");

  const startedAt = new Date();
  const addressBefore = await prisma.emailSettings.findUnique({ where: { id: "global" } });
  const templatesBefore = await prisma.emailTemplate.findMany();
  const broadcasts: string[] = [];

  try {
    // Content
    const content = { subject: `${TAG} hello`, heading: "Hi {first_name}", body: "A <b>test</b>\n\nSee https://example.com/a." };
    const html = buildMessageEmail(parseContent(content), { name: "Sam Lee" });
    assert.ok(html.includes("Hi Sam") && html.includes("&lt;b&gt;") && !html.includes("<b>"));
    assert.ok(html.includes('href="https://example.com/a"'));
    assert.equal(personalise("{first_name}", "someone@example.com"), "there");
    assert.throws(() => parseContent({ ...content, buttonLabel: "Go" }));
    assert.throws(() => parseContent({ ...content, buttonLabel: "Go", buttonUrl: "javascript:alert(1)" }));
    ok("typed text is escaped, links work, names are filled in, bad buttons are refused");

    // Formatting
    const rich = buildMessageEmail(
      parseContent({
        subject: "Fallback headline",
        body: "**bold** *soft* __line__ [docs](https://example.com/a_b_c)\n\n- one\n- two\n\n1. first\n\n> said\n\n**<script>**",
        theme: "cream",
      }),
    );
    for (const part of ["<strong>bold</strong>", "<em>soft</em>", "<u>line</u>", 'href="https://example.com/a_b_c"', ">docs</a>"]) {
      assert.ok(rich.includes(part), part);
    }
    for (const part of ["<ul", "<ol", "<blockquote", "&lt;script&gt;", "Fallback headline", "#f6efe3"]) {
      assert.ok(rich.includes(part), part);
    }
    assert.ok(!rich.includes("<script>"));
    assert.ok(!buildMessageEmail(parseContent({ subject: "s", body: "[x](javascript:alert(1))" })).includes('href="javascript'));
    assert.equal(personalise("{full_name}", "see http://evil.example"), "there");
    assert.equal(personalise("{first_name}", "[Sam](x)"), "Samx");
    ok("formatting marks work, nothing typed becomes raw HTML, and names can't add links");

    // Templates
    const made = await createTemplate({ name: `${TAG} t`, category: "announcements", status: "draft", subject: "s", body: "b", theme: "nope" });
    assert.equal(made.theme, "indigo");
    await assert.rejects(createTemplate({ name: "x", category: "nope", status: "draft", subject: "s", body: "b" }), /category/);
    await updateTemplate(made.id, { name: `${TAG} t2`, category: "payment", status: "published", subject: "s2", body: "b2", theme: "navy" });
    await setTemplateStatus(made.id, "archived");
    const copy = await duplicateTemplate(made.id);
    assert.equal(copy.status, "draft");
    assert.equal(copy.theme, "navy");
    await assert.rejects(setTemplateStatus(made.id, "sent"), /status/);
    await deleteTemplate(copy.id);
    await assert.rejects(deleteTemplate(copy.id), /no longer/);
    ok("templates are saved, published, archived, copied and deleted");

    // Import
    const design = `<!doctype html><html><head><title>${TAG} design &amp; more</title></head><body><p>Hi {first_name}</p><img src="a.png"></body></html>`;
    const imported = await importTemplates({ content: design, fileName: "x.html", category: "promotions" });
    assert.equal(imported.added, 1);
    assert.ok(imported.warnings[0].includes("images"));
    const stored = (await prisma.messageTemplate.findFirst({ where: { name: `${TAG} design & more` } }))!;
    assert.equal(stored.status, "draft");
    assert.equal(stored.category, "promotions");
    const sentHtml = buildMessageEmail(stored, { name: "<Sam> Lee", postalAddress: "1 Test St", unsubscribeUrl: "https://x.test/u" });
    assert.ok(sentHtml.includes("Hi Sam") && sentHtml.includes("1 Test St") && sentHtml.includes("https://x.test/u"));
    assert.ok(sentHtml.indexOf("Unsubscribe") < sentHtml.indexOf("</body>"));
    for (const bad of ["<div><script>x</script></div>", '<div><img src=x onerror="a()"></div>', '<p><a href="javascript:a()">x</a></p>', "<div><form></form></div>"]) {
      await assert.rejects(importTemplates({ content: bad }), /Remove the/);
    }
    await assert.rejects(importTemplates({ content: "x", fileName: "a.exe" }), /supported/);
    await assert.rejects(importTemplates({ content: "{ oops", fileName: "a.json" }), /JSON/);
    await importTemplates({ content: `Subject: ${TAG} text\n# Big news\nHello\n* one`, name: `${TAG} text` });
    const text = (await prisma.messageTemplate.findFirst({ where: { name: `${TAG} text` } }))!;
    assert.deepEqual([text.subject, text.heading, text.body, text.html], [`${TAG} text`, "Big news", "Hello\n- one", null]);
    const file = await exportTemplate(stored.id);
    await prisma.messageTemplate.delete({ where: { id: stored.id } });
    assert.equal((await importTemplates({ content: file.json, fileName: file.fileName })).added, 1);
    assert.equal((await prisma.messageTemplate.findFirst({ where: { name: stored.name } }))!.html, stored.html);
    const before = await prisma.messageTemplate.count();
    await assert.rejects(importTemplates({ content: JSON.stringify([{ name: `${TAG} a`, subject: "s", body: "b" }, { name: `${TAG} b` }]) }), /subject/);
    assert.equal(await prisma.messageTemplate.count(), before);
    ok("HTML, text and JSON import as drafts, unsafe code is refused, and a bad file saves nothing");

    // Unsubscribe links
    const q = new URLSearchParams(unsubscribeQuery(mail("A")));
    assert.equal(emailFromLink(q.get("e")!, q.get("t")!), mail("a").toLowerCase());
    const other = new URLSearchParams(unsubscribeQuery(mail("b")));
    assert.equal(emailFromLink(other.get("e")!, q.get("t")!), null);
    ok("an unsubscribe link only works for its own address");

    // Welcome
    await prisma.emailTemplate.deleteMany();
    const who = { email: mail("new"), name: "New Person" };
    await sendWelcome("welcome_customer", "approval", who);
    assert.equal(await logged(who.email), 0);
    const template = { ...content, subject: `${TAG} welcome`, enabled: true, sendAt: "approval" };
    await saveWelcomeTemplate("welcome_customer", template);
    await sendWelcome("welcome_customer", "signup", who);
    assert.equal(await logged(who.email), 0);
    await Promise.all([sendWelcome("welcome_customer", "approval", who), sendWelcome("welcome_customer", "approval", who)]);
    await sendWelcome("welcome_customer", "approval", { ...who, email: who.email.toUpperCase() });
    assert.equal(await logged(who.email), 1);
    ok("welcome is off by default, goes at the chosen moment only, and once per person");

    // Audiences
    const customer = (n: string, status: "active" | "cancelled" | "pending_payment", plan = "customer_basic") =>
      prisma.customerSignup.create({ data: { firstName: "T", lastName: n, email: mail(n), plan, status } });
    await customer("active", "active");
    await customer("gone", "cancelled");
    await customer("unpaid", "pending_payment");
    await customer("agent", "active", "agent");
    await customer("optout", "active");
    await prisma.affiliate.create({ data: { userEmail: mail("rep"), status: "approved", referralSlug: `${TAG}-rep` } });
    await prisma.affiliate.create({ data: { userEmail: mail("susp"), status: "suspended", referralSlug: `${TAG}-susp` } });
    await optOut(mail("optout"));
    const mine = async (a: "reps" | "members" | "customers" | "everyone") =>
      (await recipientsFor(a)).filter((p) => p.email.startsWith(TAG)).map((p) => p.email.split(".")[1].split("@")[0]).sort();
    assert.deepEqual(await mine("reps"), ["rep"]);
    assert.deepEqual(await mine("members"), ["active", "agent"]);
    assert.deepEqual(await mine("customers"), ["active", "gone", "unpaid"]);
    assert.deepEqual(await mine("everyone"), ["active", "agent", "gone", "rep", "unpaid"]);
    ok("each audience holds the right people, without suspended or unsubscribed ones");

    // Bulk send. The recipient list is replaced with test addresses so nobody else is touched.
    await prisma.emailSettings.deleteMany();
    await assert.rejects(createBroadcast({ ...content, audience: "everyone" }), /mailing address/);
    await assert.rejects(setMailingAddress({ line1: "1 Test Street" }), /Fill in/);
    await setMailingAddress({ line1: "1 Test Street", city: "Austin", state: "TX", zip: "78701", country: "United States" });
    assert.equal(await postalAddress(), "1 Test Street\nAustin, TX 78701\nUnited States");
    assert.equal((await mailingAddress()).city, "Austin");
    const make = async (suffix: string) => {
      const b = await createBroadcast({ ...content, subject: `${TAG} ${suffix}`, audience: "everyone" });
      broadcasts.push(b.id);
      await prisma.broadcastRecipient.deleteMany({ where: { broadcastId: b.id } });
      await prisma.broadcastRecipient.createMany({
        data: [1, 2, 3].map((n) => ({ broadcastId: b.id, email: mail(`${suffix}${n}`), name: `Person ${n}` })),
      });
      return b.id;
    };
    const first = await make("bulk");
    await assert.rejects(createBroadcast({ ...content, subject: `${TAG} bulk`, audience: "everyone" }), /few minutes/);
    await optOut(mail("bulk3"));
    const runs = await Promise.all([sendBatch(first, { gapMs: 0, batch: 2 }), sendBatch(first, { gapMs: 0, batch: 2 })]);
    await sendBatch(first, { gapMs: 0, batch: 2 });
    assert.equal(await logged(mail("bulk1")), 1);
    assert.equal(await logged(mail("bulk2")), 1);
    assert.equal(await logged(mail("bulk3")), 0);
    assert.equal(runs[0].sent + runs[1].sent, 2);
    assert.equal((await prisma.broadcast.findUnique({ where: { id: first } }))!.status, "done");
    ok("two sends at once don't duplicate, someone who unsubscribes first is skipped, and it finishes");

    const second = await make("stop");
    await sendBatch(second, { gapMs: 0, batch: 1 });
    await cancelBroadcast(second);
    assert.equal((await sendBatch(second, { gapMs: 0 })).sent, 0);
    assert.equal(await logged(mail("stop2")), 0);
    ok("a stopped email sends nothing more");
  } finally {
    await prisma.broadcast.deleteMany({ where: { id: { in: broadcasts } } });
    await prisma.customerSignup.deleteMany({ where: { email: { startsWith: TAG } } });
    await prisma.affiliate.deleteMany({ where: { userEmail: { startsWith: TAG } } });
    await prisma.emailOptOut.deleteMany({ where: { email: { startsWith: TAG } } });
    await prisma.welcomeSend.deleteMany({ where: { email: { startsWith: TAG } } });
    await prisma.emailTemplate.deleteMany();
    if (templatesBefore.length) await prisma.emailTemplate.createMany({ data: templatesBefore });
    await prisma.emailSettings.deleteMany();
    if (addressBefore) await prisma.emailSettings.create({ data: { ...addressBefore, address: addressBefore.address ?? undefined } });
    await prisma.messageTemplate.deleteMany({ where: { name: { startsWith: TAG } } });
    await prisma.emailLog.deleteMany({
      where: { createdAt: { gte: startedAt }, OR: [{ toEmail: { startsWith: TAG } }, { subject: { contains: TAG } }] },
    });
  }
  say("all email checks passed");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    say(String(err?.stack ?? err));
    await prisma.$disconnect();
    process.exit(1);
  });
