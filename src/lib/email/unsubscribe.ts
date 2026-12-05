/** Signed unsubscribe links: only someone holding the email sent to an address can opt that address out. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

const clean = (email: string) => email.trim().toLowerCase();

function sign(email: string) {
  const secret = process.env.AFFILIATE_SESSION_SECRET;
  if (!secret) throw new Error("AFFILIATE_SESSION_SECRET is not set");
  return createHmac("sha256", secret).update(`unsubscribe:${clean(email)}`).digest("base64url");
}

export function unsubscribeQuery(email: string) {
  return `e=${Buffer.from(clean(email)).toString("base64url")}&t=${sign(email)}`;
}

/** The address a link belongs to, or null if the link was altered. */
export function emailFromLink(e: string, t: string): string | null {
  const email = Buffer.from(e, "base64url").toString("utf8");
  if (!email.includes("@")) return null;
  const expected = Buffer.from(sign(email));
  const given = Buffer.from(t);
  return expected.length === given.length && timingSafeEqual(expected, given) ? clean(email) : null;
}

export async function optOut(email: string) {
  await prisma.emailOptOut.upsert({ where: { email: clean(email) }, update: {}, create: { email: clean(email) } });
}

export async function optIn(email: string) {
  await prisma.emailOptOut.deleteMany({ where: { email: clean(email) } });
}

export async function isOptedOut(email: string) {
  return !!(await prisma.emailOptOut.findUnique({ where: { email: clean(email) } }));
}
