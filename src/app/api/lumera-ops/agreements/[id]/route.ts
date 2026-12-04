import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { AgreementError, deleteDraft, publishAgreement } from "@/lib/agreements/service";

function refuse(err: unknown) {
  if (err instanceof AgreementError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error("Agreement change failed", err);
  return NextResponse.json({ error: "Could not save that change." }, { status: 500 });
}

/** Publish a draft. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    await publishAgreement((await params).id, session!.email);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return refuse(err);
  }
}

/** Delete a draft. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    await deleteDraft((await params).id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return refuse(err);
  }
}
