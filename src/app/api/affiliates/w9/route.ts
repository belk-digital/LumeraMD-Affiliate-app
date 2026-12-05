import { NextRequest, NextResponse } from "next/server";
import { getAffiliateSession } from "@/lib/affiliates/session";
import { checkRateLimit } from "@/lib/rateLimit";
import { W9Error, uploadW9ForAffiliate } from "@/lib/w9/service";
import { MAX_W9_BYTES } from "@/lib/w9/rules";

/** The signed-in affiliate uploads their own signed W-9. */
export async function POST(req: NextRequest) {
  const session = await getAffiliateSession();
  if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const limit = await checkRateLimit("w9-upload", session.affiliateId, 10, "1 h");
  if (!limit.ok) return NextResponse.json({ error: "Too many uploads. Please try again later." }, { status: 429 });

  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose your signed W-9 first." }, { status: 400 });
  }
  if (file.size > MAX_W9_BYTES) return NextResponse.json({ error: "That W-9 file is too large (4MB max)." }, { status: 400 });

  try {
    await uploadW9ForAffiliate(session.affiliateId, { name: file.name, body: Buffer.from(await file.arrayBuffer()) });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof W9Error) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("W-9 upload failed", err);
    return NextResponse.json({ error: "Could not upload that file. Please try again." }, { status: 500 });
  }
}
