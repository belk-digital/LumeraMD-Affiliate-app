import { NextResponse } from "next/server";
import { EmailError } from "@/lib/email/message";

/** The error answer for the admin email APIs. */
export function emailFailure(err: unknown) {
  if (err instanceof EmailError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error("Email admin action failed", err);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
}
