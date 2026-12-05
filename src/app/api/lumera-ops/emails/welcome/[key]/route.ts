import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { isWelcomeKey, saveWelcomeTemplate } from "@/lib/email/welcome";
import { emailFailure } from "@/lib/email/respond";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  const { key } = await params;
  if (!isWelcomeKey(key)) return NextResponse.json({ error: "Unknown template." }, { status: 404 });
  try {
    await saveWelcomeTemplate(key, await req.json().catch(() => null), session!.email);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return emailFailure(err);
  }
}
