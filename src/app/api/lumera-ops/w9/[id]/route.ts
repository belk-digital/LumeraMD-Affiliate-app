import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { downloadFile } from "@/lib/storage";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { W9Error, reviewW9 } from "@/lib/w9/service";

/** The uploaded W-9. It holds a tax ID, so only a signed-in admin can open it. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminOrResponse();
  if (error) return error;

  const form = await prisma.w9Form.findUnique({ where: { id: (await params).id } });
  if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const file = await downloadFile(form.fileKey);
  if (!file) return NextResponse.json({ error: "Couldn't retrieve the file." }, { status: 502 });

  return new NextResponse(new Uint8Array(file.body), {
    headers: {
      "Content-Type": form.fileType,
      "Content-Disposition": `inline; filename="${form.fileName.replace(/[^\w .()-]+/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Verify or reject. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;

  const body = await req.json().catch(() => null);
  if (body?.decision !== "verified" && body?.decision !== "rejected") {
    return NextResponse.json({ error: "Choose verify or reject." }, { status: 400 });
  }
  try {
    await reviewW9((await params).id, body.decision, session!.email, typeof body.reason === "string" ? body.reason : undefined);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof W9Error) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("W-9 review failed", err);
    return NextResponse.json({ error: "Could not save that." }, { status: 500 });
  }
}
