import { NextRequest } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { exportTemplate } from "@/lib/email/import";
import { emailFailure } from "@/lib/email/respond";

/** Downloads the template as a JSON file. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    const { fileName, json } = await exportTemplate((await params).id);
    return new Response(json, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return emailFailure(err);
  }
}
