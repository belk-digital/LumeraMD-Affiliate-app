import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { sendEmail } from "@/lib/email/send";
import { EmailError, buildMessageEmail, parseContent, personalise } from "@/lib/email/message";
import { postalAddress, replyToAddress } from "@/lib/email/settings";
import { emailFailure } from "@/lib/email/respond";

/** Sends it to the signed in admin only. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    const content = parseContent(await req.json().catch(() => null));
    const result = await sendEmail(
      session!.email,
      `[Test] ${personalise(content.subject, "Alex Morgan")}`,
      buildMessageEmail(content, { name: "Alex Morgan", postalAddress: await postalAddress() }),
      { monitorCopy: false, fromName: "LumeraMD", replyTo: replyToAddress() },
    );
    if (result === "failed") throw new EmailError("The test didn't send. See Email logs.", 502);
    return NextResponse.json({ to: session!.email, logged: result === "logged" });
  } catch (err) {
    return emailFailure(err);
  }
}
