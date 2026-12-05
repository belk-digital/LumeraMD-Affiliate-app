import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { buildMessageEmail, parseContent } from "@/lib/email/message";
import { postalAddress } from "@/lib/email/settings";
import { emailFailure } from "@/lib/email/respond";

/** The email as it will look, with a sample name. `bulk` adds the unsubscribe line. */
export async function POST(req: NextRequest) {
  const { error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    const body = await req.json().catch(() => null);
    const html = buildMessageEmail(parseContent(body), {
      name: "Alex Morgan",
      postalAddress: await postalAddress(),
      unsubscribeUrl: body?.bulk ? "#" : undefined,
    });
    return NextResponse.json({ html });
  } catch (err) {
    return emailFailure(err);
  }
}
