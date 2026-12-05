import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { createBroadcast } from "@/lib/email/broadcast";
import { emailFailure } from "@/lib/email/respond";

/** Saves the email and its recipient list. Sending happens in batches on /broadcasts/[id]. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireAdminOrResponse();
  if (error) return error;
  try {
    const broadcast = await createBroadcast(await req.json().catch(() => null), session!.email);
    return NextResponse.json({ id: broadcast.id });
  } catch (err) {
    return emailFailure(err);
  }
}
