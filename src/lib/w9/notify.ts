import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email/send";
import { buildNotificationEmail } from "@/lib/email/templates/notification";
import { w9Statuses } from "@/lib/w9/service";

export const W9_REMINDER_SUBJECT = "Please upload your signed W-9";

const DAY = 24 * 60 * 60 * 1000;
/** Resend allows only a few requests a second. */
const GAP_MS = 600;
/** One call stays well inside a serverless function's time limit; the page calls again for the rest. */
const BATCH = 25;

/** Approved affiliates with no usable W-9: nothing uploaded, or the last one rejected. */
async function missingW9() {
  const affiliates = await prisma.affiliate.findMany({
    where: { status: "approved" },
    select: { id: true, userEmail: true },
    orderBy: { userEmail: "asc" },
  });
  const statuses = await w9Statuses(affiliates.map((a) => a.id));
  return affiliates.filter((a) => ["missing", "rejected"].includes(statuses.get(a.id)!.state));
}

/**
 * Emails one batch of them. Anyone already sent this in the last 24 hours is skipped (read from the
 * email log), so pressing the button twice, or calling again for the next batch, sends no duplicates.
 */
export async function emailMissingW9Batch({ gapMs = GAP_MS, batch = BATCH } = {}) {
  const logs = await prisma.emailLog.findMany({
    // Failed ones count too, so a bad address can't keep the loop going; they can be retried tomorrow.
    where: { subject: W9_REMINDER_SUBJECT, createdAt: { gte: new Date(Date.now() - DAY) } },
    select: { toEmail: true },
  });
  const emailed = new Set(logs.map((l) => l.toEmail.toLowerCase()));
  const todo = (await missingW9()).filter((a) => !emailed.has(a.userEmail.toLowerCase()));

  const base = process.env.APP_BASE_URL ?? "";
  let sent = 0;
  let failed = 0;
  for (const [i, a] of todo.slice(0, batch).entries()) {
    if (i > 0 && gapMs > 0) await new Promise((r) => setTimeout(r, gapMs));
    const result = await sendEmail(
      a.userEmail,
      W9_REMINDER_SUBJECT,
      buildNotificationEmail({
        variant: "membership-alert",
        headline: "Action needed",
        message:
          "We need a signed IRS Form W-9 from you to report your affiliate payouts for tax. Sign in, open Settings and upload it under Form W-9, where you'll also find the blank form.",
        ctaLabel: "Upload Your W-9",
        ctaUrl: `${base}/affiliates/dashboard/${a.id}/settings#w9`,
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
