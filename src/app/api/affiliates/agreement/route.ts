import { NextRequest, NextResponse } from "next/server";
import { getAffiliateSession } from "@/lib/affiliates/session";
import { getClientIp } from "@/lib/rateLimit";
import { AgreementError, acceptAsAffiliate } from "@/lib/agreements/service";

/** The signed-in affiliate accepts the version they were shown. An admin can't accept for someone. */
export async function POST(req: NextRequest) {
  const session = await getAffiliateSession();
  if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (body?.agree !== true || typeof body?.agreementId !== "string") {
    return NextResponse.json({ error: "Please tick the box to agree." }, { status: 400 });
  }
  try {
    await acceptAsAffiliate(session.affiliateId, body.agreementId, {
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json({ ok: true, next: `/affiliates/dashboard/${session.affiliateId}` });
  } catch (err) {
    if (err instanceof AgreementError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("Recording an agreement acceptance failed", err);
    return NextResponse.json({ error: "Could not save that. Please try again." }, { status: 500 });
  }
}
