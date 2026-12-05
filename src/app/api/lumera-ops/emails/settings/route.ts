import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { setMailingAddress } from "@/lib/email/settings";
import { emailFailure } from "@/lib/email/respond";

export async function PUT(req: NextRequest) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    const body = await req.json().catch(() => null);
    await setMailingAddress(body, session!.email);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return emailFailure(err);
  }
}
