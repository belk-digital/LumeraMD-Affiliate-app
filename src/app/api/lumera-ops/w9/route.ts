import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { setW9Required } from "@/lib/w9/service";

/** Turns "a verified W-9 is needed before a payout" on or off. */
export async function PATCH(req: NextRequest) {
  const { error } = await requireAdminOrResponse();
  if (error) return error;
  const body = await req.json().catch(() => null);
  if (typeof body?.required !== "boolean") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  await setW9Required(body.required);
  return NextResponse.json({ ok: true });
}
