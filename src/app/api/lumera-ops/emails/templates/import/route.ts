import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { importTemplates } from "@/lib/email/import";
import { emailFailure } from "@/lib/email/respond";

export async function POST(req: NextRequest) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    return NextResponse.json(await importTemplates(await req.json().catch(() => null), session!.email));
  } catch (err) {
    return emailFailure(err);
  }
}
