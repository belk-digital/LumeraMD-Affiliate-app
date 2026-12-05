import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { AgreementError, MAX_AGREEMENT_BYTES, createDraft } from "@/lib/agreements/service";

/** Upload a new version as a draft (nobody sees it until it is published). */
export async function POST(req: NextRequest) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof File)) {
    return NextResponse.json({ error: "Choose a PDF to upload." }, { status: 400 });
  }
  if (file.size > MAX_AGREEMENT_BYTES) {
    return NextResponse.json({ error: "That PDF is too large (4MB max)." }, { status: 400 });
  }
  try {
    const agreement = await createDraft({
      version: String(form.get("version") ?? ""),
      title: String(form.get("title") ?? ""),
      fileName: file.name,
      body: Buffer.from(await file.arrayBuffer()),
      adminEmail: session!.email,
    });
    return NextResponse.json({ ok: true, id: agreement.id });
  } catch (err) {
    if (err instanceof AgreementError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("Uploading an agreement failed", err);
    return NextResponse.json({ error: "Could not upload the document." }, { status: 500 });
  }
}
