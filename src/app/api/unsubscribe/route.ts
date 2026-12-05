import { NextRequest, NextResponse } from "next/server";
import { emailFromLink, optIn, optOut } from "@/lib/email/unsubscribe";

/**
 * Public. The signed link is the proof. Mail apps post here directly for one-click unsubscribe; the
 * page's buttons post a form and are sent back to the page. There is no GET: link scanners must not
 * unsubscribe anyone.
 */
export async function POST(req: NextRequest) {
  const e = req.nextUrl.searchParams.get("e") ?? "";
  const t = req.nextUrl.searchParams.get("t") ?? "";
  const email = emailFromLink(e, t);
  if (!email) return NextResponse.json({ error: "That link isn't valid." }, { status: 400 });

  const form = await req.formData().catch(() => null);
  const resubscribe = form?.get("action") === "resubscribe";
  if (resubscribe) await optIn(email);
  else await optOut(email);

  if (form?.get("from") !== "page") return NextResponse.json({ ok: true });
  const back = new URL("/unsubscribe", req.url);
  back.searchParams.set("e", e);
  back.searchParams.set("t", t);
  return NextResponse.redirect(back, 303);
}
