import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { deleteTemplate, duplicateTemplate, setTemplateStatus, updateTemplate } from "@/lib/email/library";
import { emailFailure } from "@/lib/email/respond";

type Context = { params: Promise<{ id: string }> };

/** Save the whole template. */
export async function PUT(req: NextRequest, { params }: Context) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    await updateTemplate((await params).id, await req.json().catch(() => null), session!.email);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return emailFailure(err);
  }
}

/** Publish, unpublish or archive. */
export async function PATCH(req: NextRequest, { params }: Context) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    const body = await req.json().catch(() => null);
    await setTemplateStatus((await params).id, body?.status, session!.email);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return emailFailure(err);
  }
}

/** Duplicate. */
export async function POST(_req: NextRequest, { params }: Context) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    await duplicateTemplate((await params).id, session!.email);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return emailFailure(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Context) {
  const { error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    await deleteTemplate((await params).id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return emailFailure(err);
  }
}
