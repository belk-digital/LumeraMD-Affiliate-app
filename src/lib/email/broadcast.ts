/**
 * Bulk emails. The list of recipients is saved when the email is created, then sent in batches. Each
 * person is claimed before sending, so a closed tab, a double click or two admins never send twice.
 */
import { prisma } from "@/lib/prisma";
import { MONITOR_CC, sendEmail } from "@/lib/email/send";
import { EmailError, buildMessageEmail, parseContent, personalise, type MessageContent } from "@/lib/email/message";
import { postalAddress, replyToAddress } from "@/lib/email/settings";
import { unsubscribeQuery } from "@/lib/email/unsubscribe";
import { AUDIENCES, type Audience } from "@/lib/email/audiences";

/** Resend allows only a few requests a second. */
const GAP_MS = 600;
/** One call stays well inside a serverless function's time limit; the page calls again for the rest. */
const BATCH = 25;
/** A claim older than this belongs to a request that died part way. */
const STUCK_MS = 10 * 60 * 1000;

export const isAudience = (v: unknown): v is Audience => AUDIENCES.some((a) => a.key === v);

interface Person {
  email: string;
  name: string;
}

/** Everyone in an audience, once per address, including those who have unsubscribed. */
async function audiencePeople(audience: Audience): Promise<Person[]> {
  const people: Person[] = [];

  if (audience === "reps" || audience === "everyone") {
    const reps = await prisma.affiliate.findMany({
      where: { status: "approved" },
      select: { userEmail: true, displayName: true },
    });
    people.push(...reps.map((r) => ({ email: r.userEmail, name: r.displayName ?? "" })));
  }

  if (audience !== "reps") {
    const rows = await prisma.customerSignup.findMany({
      where:
        audience === "members"
          ? { status: "active" }
          : audience === "customers"
            ? { plan: { startsWith: "customer_" } }
            : {},
      select: { email: true, firstName: true, lastName: true },
      orderBy: { createdAt: "desc" },
    });
    people.push(...rows.map((c) => ({ email: c.email, name: `${c.firstName} ${c.lastName}`.trim() })));
  }

  const byEmail = new Map<string, Person>();
  for (const p of people) {
    const email = p.email.trim().toLowerCase();
    if (email.includes("@") && !byEmail.has(email)) byEmail.set(email, { email, name: p.name });
  }
  return [...byEmail.values()];
}

async function optedOutSet() {
  return new Set((await prisma.emailOptOut.findMany({ select: { email: true } })).map((o) => o.email));
}

/** The people who would actually get it. */
export async function recipientsFor(audience: Audience) {
  const out = await optedOutSet();
  return (await audiencePeople(audience)).filter((p) => !out.has(p.email));
}

export async function audienceCounts() {
  const counts = await Promise.all(AUDIENCES.map(async (a) => [a.key, (await recipientsFor(a.key)).length] as const));
  return Object.fromEntries(counts) as Record<Audience, number>;
}

export async function createBroadcast(input: unknown, by?: string) {
  const data = (input ?? {}) as Record<string, unknown>;
  const content = parseContent(data);
  const audience = data.audience;
  if (!isAudience(audience)) throw new EmailError("Choose who to send it to.");
  if (!(await postalAddress())) {
    throw new EmailError("Add your business mailing address first. Bulk email has to show one.");
  }
  const recent = await prisma.broadcast.findFirst({
    where: { subject: content.subject, body: content.body, html: content.html, audience, createdAt: { gte: new Date(Date.now() - 5 * 60 * 1000) } },
  });
  if (recent) throw new EmailError("That exact email was started a few minutes ago. Check History below.", 409);

  const people = await recipientsFor(audience);
  if (people.length === 0) throw new EmailError("There is nobody to send to in that group.");

  return prisma.broadcast.create({
    data: { ...content, audience, createdBy: by, recipients: { createMany: { data: people } } },
  });
}

/** Tells the team what went out, without carrying anyone's unsubscribe link. */
async function sendMonitorCopy(content: MessageContent, address: string) {
  await sendEmail(MONITOR_CC, `[Copy] ${content.subject}`, buildMessageEmail(content, { postalAddress: address }), {
    fromName: "LumeraMD",
  });
}

/** Sends the next batch. `remaining` is how many are still waiting. */
export async function sendBatch(id: string, { gapMs = GAP_MS, batch = BATCH } = {}) {
  const broadcast = await prisma.broadcast.findUnique({ where: { id } });
  if (!broadcast) throw new EmailError("That email no longer exists.", 404);
  if (broadcast.status !== "sending") return { sent: 0, failed: 0, remaining: 0 };

  // We can't know whether a stuck one went out, so it's counted as failed and left to the admin to retry.
  await prisma.broadcastRecipient.updateMany({
    where: { broadcastId: id, status: "sending", claimedAt: { lt: new Date(Date.now() - STUCK_MS) } },
    data: { status: "failed" },
  });

  const address = await postalAddress();
  const out = await optedOutSet();
  const base = process.env.APP_BASE_URL ?? "";
  const untouched = (await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: { not: "pending" } } })) === 0;
  const next = await prisma.broadcastRecipient.findMany({
    where: { broadcastId: id, status: "pending" },
    orderBy: { email: "asc" },
    take: batch,
  });

  let sent = 0;
  let failed = 0;
  for (const [i, r] of next.entries()) {
    // Re-read so Stop takes effect part way through a batch.
    const now = await prisma.broadcast.findUnique({ where: { id }, select: { status: true } });
    if (now?.status !== "sending") break;
    const claim = await prisma.broadcastRecipient.updateMany({
      where: { id: r.id, status: "pending" },
      data: { status: "sending", claimedAt: new Date() },
    });
    if (claim.count === 0) continue;
    if (out.has(r.email)) {
      await prisma.broadcastRecipient.update({ where: { id: r.id }, data: { status: "skipped" } });
      continue;
    }

    if (i > 0 && gapMs > 0) await new Promise((done) => setTimeout(done, gapMs));
    const query = unsubscribeQuery(r.email);
    const result = await sendEmail(
      r.email,
      personalise(broadcast.subject, r.name),
      buildMessageEmail(broadcast, { name: r.name, postalAddress: address, unsubscribeUrl: `${base}/unsubscribe?${query}` }),
      {
        monitorCopy: false,
        fromName: "LumeraMD",
        replyTo: replyToAddress(),
        // Lets mail apps show their own unsubscribe button (RFC 8058).
        headers: {
          "List-Unsubscribe": `<${base}/api/unsubscribe?${query}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      },
    );
    const status = result === "failed" ? "failed" : "sent";
    await prisma.broadcastRecipient.update({ where: { id: r.id }, data: { status } });
    if (status === "failed") failed += 1;
    else sent += 1;
  }

  if (untouched && sent > 0) await sendMonitorCopy(broadcast, address);

  const remaining = await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: "pending" } });
  const unfinished = remaining + (await prisma.broadcastRecipient.count({ where: { broadcastId: id, status: "sending" } }));
  if (unfinished === 0) {
    await prisma.broadcast.updateMany({ where: { id, status: "sending" }, data: { status: "done", finishedAt: new Date() } });
  }
  return { sent, failed, remaining };
}

/** Stops an email. Anyone who already has it keeps it. */
export async function cancelBroadcast(id: string) {
  const changed = await prisma.broadcast.updateMany({
    where: { id, status: "sending" },
    data: { status: "cancelled", finishedAt: new Date() },
  });
  if (changed.count === 0) throw new EmailError("That email has already finished.", 409);
}

/** Puts failed recipients back in the queue. */
export async function retryFailed(id: string) {
  const changed = await prisma.broadcastRecipient.updateMany({
    where: { broadcastId: id, status: "failed" },
    data: { status: "pending", claimedAt: null },
  });
  if (changed.count === 0) throw new EmailError("Nothing failed on that email.", 409);
  await prisma.broadcast.update({ where: { id }, data: { status: "sending", finishedAt: null } });
}

/** The numbers on the template library's cards. */
export async function emailTotals() {
  const [campaigns, recipients, unsubscribed] = await Promise.all([
    prisma.broadcast.count({ where: { recipients: { some: { status: "sent" } } } }),
    prisma.broadcastRecipient.count({ where: { status: "sent" } }),
    prisma.emailOptOut.count(),
  ]);
  return { campaigns, recipients, unsubscribed };
}

export async function broadcastHistory() {
  const rows = await prisma.broadcast.findMany({ orderBy: { createdAt: "desc" }, take: 30 });
  const counts = await prisma.broadcastRecipient.groupBy({
    by: ["broadcastId", "status"],
    where: { broadcastId: { in: rows.map((r) => r.id) } },
    _count: { _all: true },
  });
  return rows.map((r) => {
    const of = (status: string) => counts.find((c) => c.broadcastId === r.id && c.status === status)?._count._all ?? 0;
    return {
      id: r.id,
      subject: r.subject,
      audience: r.audience,
      total: counts.filter((c) => c.broadcastId === r.id).reduce((n, c) => n + c._count._all, 0),
      status: r.status,
      createdAt: r.createdAt,
      sent: of("sent"),
      failed: of("failed"),
      pending: of("pending") + of("sending"),
      skipped: of("skipped"),
    };
  });
}
