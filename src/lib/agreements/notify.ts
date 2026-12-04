import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email/send";
import { buildNotificationEmail } from "@/lib/email/templates/notification";
import { acceptanceStatus, currentAgreement } from "@/lib/agreements/service";

const DAY = 24 * 60 * 60 * 1000;
/** Resend allows only a few requests a second. */
const GAP_MS = 600;
/** One call stays well inside a serverless function's time limit; the page calls again for the rest. */
const BATCH = 25;

const subjectFor = (a: { title: string; version: string }) => `Please review and accept: ${a.title} (version ${a.version})`;

/** How many different addresses have been emailed about this version. */
export async function emailedCount(agreement: { title: string; version: string }) {
  const rows = await prisma.emailLog.findMany({
    where: { subject: subjectFor(agreement), status: { in: ["sent", "logged"] } },
    distinct: ["toEmail"],
    select: { toEmail: true },
  });
  return rows.length;
}

/**
 * Emails one batch of approved affiliates who haven't accepted the current version. Anyone already
 * emailed about this version in the last 24 hours is skipped (read from the email log), so pressing
 * the button twice, or calling again for the next batch, doesn't send duplicates.
 */
export async function emailPendingBatch({ gapMs = GAP_MS, batch = BATCH } = {}) {
  const agreement = await currentAgreement();
  if (!agreement) return { sent: 0, failed: 0, remaining: 0 };

  const subject = subjectFor(agreement);
  const { pending } = await acceptanceStatus(agreement.id);
  const since = new Date(Math.max(Date.now() - DAY, agreement.publishedAt!.getTime()));
  const logs = await prisma.emailLog.findMany({
    // Failed ones count too, so a bad address can't keep the loop going; they can be retried tomorrow.
    where: { subject, createdAt: { gte: since } },
    select: { toEmail: true },
  });
  const emailed = new Set(logs.map((l) => l.toEmail.toLowerCase()));
  const todo = pending.filter((a) => !emailed.has(a.userEmail.toLowerCase()));

  const base = process.env.APP_BASE_URL ?? "";
  let sent = 0;
  let failed = 0;
  for (const [i, a] of todo.slice(0, batch).entries()) {
    if (i > 0 && gapMs > 0) await new Promise((r) => setTimeout(r, gapMs));
    const result = await sendEmail(
      a.userEmail,
      subject,
      buildNotificationEmail({
        variant: "membership-alert",
        headline: "Action needed",
        message: `Please read and accept ${agreement.title}, version ${agreement.version}. Sign in to your affiliate dashboard and you'll be asked to accept it. You can also download a copy there.`,
        ctaLabel: "Review and Accept",
        ctaUrl: `${base}/affiliates/agreement`,
        logoWhiteUrl: `${base}/lumera-logo-white.png`,
      }),
      // The monitor inbox gets one copy per run, not one per affiliate.
      { monitorCopy: i === 0 },
    );
    if (result === "failed") failed += 1;
    else sent += 1;
  }
  return { sent, failed, remaining: Math.max(todo.length - batch, 0) };
}
