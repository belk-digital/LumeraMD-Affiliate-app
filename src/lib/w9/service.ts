// W-9 collection. A rep uploads the signed form on signup or in their dashboard; an admin verifies or
// rejects it. With "require W-9 before payout" switched on, only verified reps can request payouts.
// W-9s verified on the old application form still count.
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { uploadFile } from "@/lib/storage";
import { createNotification } from "@/lib/notifications/create";
import { sendEmail } from "@/lib/email/send";
import { buildNotificationEmail } from "@/lib/email/templates/notification";
import { MAX_W9_BYTES, type W9State } from "@/lib/w9/rules";
import type { W9Form } from "@/generated/prisma/client";

export class W9Error extends Error {
  constructor(
    message: string,
    public status: 400 | 404 | 409,
  ) {
    super(message);
  }
}

/** The type is read from the file's first bytes, not trusted from the browser. */
function sniff(body: Buffer): { type: string; ext: string } | null {
  if (body.subarray(0, 5).toString() === "%PDF-") return { type: "application/pdf", ext: "pdf" };
  if (body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { type: "image/png", ext: "png" };
  }
  if (body.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { type: "image/jpeg", ext: "jpg" };
  return null;
}

/** Checks and stores the file. The caller records the row, so it can join its own transaction. */
export async function storeW9File(file: { name: string; body: Buffer }) {
  const kind = sniff(file.body);
  if (!kind) throw new W9Error("Please upload your signed W-9 as a PDF, PNG or JPG.", 400);
  if (file.body.length > MAX_W9_BYTES) throw new W9Error("That W-9 file is too large (4MB max).", 400);
  const fileKey = `w9-forms/${randomUUID()}.${kind.ext}`;
  await uploadFile(fileKey, file.body, kind.type);
  return { fileKey, fileName: file.name.slice(0, 200) || `w9.${kind.ext}`, fileType: kind.type };
}

export async function uploadW9ForAffiliate(affiliateId: string, file: { name: string; body: Buffer }) {
  const stored = await storeW9File(file);
  return prisma.w9Form.create({ data: { ...stored, affiliateId, source: "dashboard" } });
}

export interface W9Status {
  state: W9State;
  /** The upload the state comes from; null when missing, or verified on the old application form. */
  form: W9Form | null;
}

/** Any verified upload wins; otherwise the newest upload says where they stand. */
function stateOf(forms: W9Form[], verifiedOnApplication: boolean): W9Status {
  const verified = forms.find((f) => f.status === "verified");
  if (verified) return { state: "verified", form: verified };
  if (verifiedOnApplication) return { state: "verified", form: null };
  const latest = forms[0];
  if (!latest) return { state: "missing", form: null };
  return { state: latest.status === "rejected" ? "rejected" : "pending", form: latest };
}

/** Status for several affiliates at once. */
export async function w9Statuses(affiliateIds: string[]) {
  const signups = await prisma.salesRepSignup.findMany({
    where: { linkedAffiliateId: { in: affiliateIds } },
    select: { id: true, linkedAffiliateId: true },
  });
  const ownerOfSignup = new Map(signups.map((s) => [s.id, s.linkedAffiliateId!]));
  const [forms, applications] = await Promise.all([
    prisma.w9Form.findMany({
      where: { OR: [{ affiliateId: { in: affiliateIds } }, { salesRepSignupId: { in: signups.map((s) => s.id) } }] },
      orderBy: { uploadedAt: "desc" },
    }),
    prisma.affiliateApplication.findMany({
      where: { linkedAffiliateId: { in: affiliateIds }, w9VerifiedAt: { not: null } },
      select: { linkedAffiliateId: true },
    }),
  ]);
  const onApplication = new Set(applications.map((a) => a.linkedAffiliateId));
  const mine = new Map<string, W9Form[]>();
  for (const f of forms) {
    const owner = f.affiliateId ?? ownerOfSignup.get(f.salesRepSignupId ?? "");
    if (owner) mine.set(owner, [...(mine.get(owner) ?? []), f]);
  }
  return new Map(affiliateIds.map((id) => [id, stateOf(mine.get(id) ?? [], onApplication.has(id))]));
}

export async function w9StatusFor(affiliateId: string): Promise<W9Status> {
  return (await w9Statuses([affiliateId])).get(affiliateId)!;
}

export async function w9Required() {
  const settings = await prisma.affiliateSettings.findUnique({ where: { id: "global" }, select: { w9Required: true } });
  return settings?.w9Required ?? false;
}

export async function setW9Required(required: boolean) {
  await prisma.affiliateSettings.upsert({
    where: { id: "global" },
    update: { w9Required: required },
    create: { id: "global", w9Required: required },
  });
}

/** Why this affiliate can't request a payout yet, or null if the W-9 doesn't stop them. */
export async function w9BlocksPayout(affiliateId: string): Promise<string | null> {
  if (!(await w9Required())) return null;
  const { state } = await w9StatusFor(affiliateId);
  if (state === "verified") return null;
  if (state === "pending") return "We're still reviewing your W-9. You can request a payout once it's verified.";
  return "Upload your signed W-9 under Settings. You can request a payout once it's verified.";
}

/** An admin accepts or rejects an upload, and the rep is told. Repeating the same decision does nothing. */
export async function reviewW9(id: string, decision: "verified" | "rejected", adminEmail: string, reason?: string) {
  const why = reason?.trim().slice(0, 500) || null;
  if (decision === "rejected" && !why) throw new W9Error("Say why, so the rep knows what to fix.", 400);

  const done = await prisma.w9Form.updateMany({
    where: { id, status: { not: decision } },
    data: { status: decision, rejectReason: decision === "rejected" ? why : null, reviewedBy: adminEmail, reviewedAt: new Date() },
  });
  const form = await prisma.w9Form.findUnique({ where: { id } });
  if (!form) throw new W9Error("W-9 not found.", 404);
  if (done.count === 0) return form;

  const affiliateId =
    form.affiliateId ??
    (form.salesRepSignupId
      ? (await prisma.salesRepSignup.findUnique({ where: { id: form.salesRepSignupId } }))?.linkedAffiliateId
      : null);
  const affiliate = affiliateId ? await prisma.affiliate.findUnique({ where: { id: affiliateId } }) : null;
  // A signup that hasn't been approved has no account to notify yet.
  if (!affiliate) return form;

  const title = decision === "verified" ? "Your W-9 is verified" : "Please upload your W-9 again";
  const message =
    decision === "verified"
      ? "Thanks. Your W-9 has been checked and accepted."
      : `We couldn't accept the W-9 you sent: ${why}. Please upload a corrected copy in your dashboard settings.`;
  await createNotification(affiliate.id, { type: decision === "verified" ? "w9_verified" : "w9_rejected", title, body: message });

  const base = process.env.APP_BASE_URL ?? "";
  await sendEmail(
    affiliate.userEmail,
    title,
    buildNotificationEmail({
      variant: decision === "verified" ? "membership-active" : "membership-alert",
      headline: decision === "verified" ? "W-9 Verified" : "Action needed",
      message,
      ctaLabel: "Open Settings",
      ctaUrl: `${base}/affiliates/dashboard/${affiliate.id}/settings`,
      logoWhiteUrl: `${base}/lumera-logo-white.png`,
    }),
  ).catch((err) => console.error("W-9 email failed", err));
  return form;
}
