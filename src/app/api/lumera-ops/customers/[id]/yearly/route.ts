import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { MembershipError, switchToYearlyBilling } from "@/lib/membership/lifecycle";

// Admin moves a sales rep from monthly to yearly billing: no charge or refund, the paid period is kept,
// the card is charged once a year from the day it ends, and the member is emailed.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminOrResponse();
  if (error) return error;

  const { id } = await params;
  try {
    const result = await switchToYearlyBilling(id);
    return NextResponse.json({ ok: true, warnings: result.warnings });
  } catch (err) {
    if (err instanceof MembershipError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("Switching a membership to yearly billing failed", err);
    return NextResponse.json({ error: "Could not switch this membership to yearly billing." }, { status: 500 });
  }
}
