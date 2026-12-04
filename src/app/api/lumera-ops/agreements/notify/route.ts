import { NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { emailPendingBatch } from "@/lib/agreements/notify";

export const maxDuration = 60;

/** Emails the next batch of affiliates who haven't accepted the current version. */
export async function POST() {
  const { error } = await requireAdminOrResponse();
  if (error) return error;
  return NextResponse.json(await emailPendingBatch());
}
