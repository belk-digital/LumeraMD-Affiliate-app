import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";

// Quoted, and with a leading apostrophe on anything a spreadsheet would run as a formula.
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

/** Every acceptance of every version, as CSV. */
export async function GET() {
  const { error } = await requireAdminOrResponse();
  if (error) return error;

  const rows = await prisma.agreementAcceptance.findMany({
    include: { agreement: { select: { title: true, version: true, sha256: true } } },
    orderBy: { acceptedAt: "desc" },
  });
  const lines = [
    ["Accepted at (UTC)", "Name", "Email", "Document", "Version", "Where", "IP address", "Browser", "File SHA-256"],
    ...rows.map((r) => [
      r.acceptedAt.toISOString(),
      r.fullName ?? "",
      r.email,
      r.agreement.title,
      r.agreement.version,
      r.source === "signup" ? "Signup form" : "Dashboard",
      r.ipAddress,
      r.userAgent ?? "",
      r.agreement.sha256,
    ]),
  ].map((l) => l.map(cell).join(","));

  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="agreement-acceptances.csv"`,
    },
  });
}
