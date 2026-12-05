import { NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { emailMissingW9Batch } from "@/lib/w9/notify";

export const maxDuration = 60;

/** Emails the next batch of affiliates who have no usable W-9. */
export async function POST() {
  const { error } = await requireAdminOrResponse();
  if (error) return error;
  return NextResponse.json(await emailMissingW9Batch());
}
