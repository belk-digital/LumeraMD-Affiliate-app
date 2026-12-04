import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { downloadFile } from "@/lib/storage";
import { getAdminSession } from "@/lib/admin/session";

/**
 * The agreement PDF. Published versions are open to anyone (people read them before they have an
 * account); drafts only to a signed-in admin. `?download=1` saves instead of showing it.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const agreement = await prisma.agreement.findUnique({ where: { id } });
  if (!agreement || (!agreement.publishedAt && !(await getAdminSession()))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const file = await downloadFile(agreement.fileKey);
  if (!file) return NextResponse.json({ error: "Couldn't retrieve the document." }, { status: 502 });

  const name = `${agreement.title} v${agreement.version}.pdf`.replace(/[^\w .()-]+/g, "_");
  const mode = req.nextUrl.searchParams.get("download") ? "attachment" : "inline";
  return new NextResponse(new Uint8Array(file.body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${mode}; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
