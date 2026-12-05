import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { createTemplate } from "@/lib/email/library";
import { emailFailure } from "@/lib/email/respond";

export async function POST(req: NextRequest) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    const template = await createTemplate(await req.json().catch(() => null), session!.email);
    return NextResponse.json({ id: template.id });
  } catch (err) {
    return emailFailure(err);
  }
}
