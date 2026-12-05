import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrResponse } from "@/lib/admin/requireAdmin";
import { cancelBroadcast, retryFailed, sendBatch } from "@/lib/email/broadcast";
import { emailFailure } from "@/lib/email/respond";

export const maxDuration = 60;

/** `send` sends the next batch, `retry` queues the failed ones again, `cancel` stops it. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminOrResponse();
  if (error) return error;
  const { id } = await params;
  const action = (await req.json().catch(() => null))?.action;
  try {
    if (action === "send") return NextResponse.json(await sendBatch(id));
    if (action === "retry") await retryFailed(id);
    else if (action === "cancel") await cancelBroadcast(id);
    else return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return emailFailure(err);
  }
}
