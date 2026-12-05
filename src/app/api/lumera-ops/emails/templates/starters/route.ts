import { NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { addStarterTemplates } from "@/lib/email/library";
import { emailFailure } from "@/lib/email/respond";

export async function POST() {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    await addStarterTemplates(session!.email);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return emailFailure(err);
  }
}
