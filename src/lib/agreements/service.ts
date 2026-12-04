// The agreement reps must accept. An admin uploads a PDF as a new version and publishes it; the most
// recently published version is the current one. People accept it on the signup form, or in the
// dashboard (existing reps, admin-added reps, and everyone again after a new version).
// With nothing published, none of this changes how signup or sign-in behave.
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { uploadFile } from "@/lib/storage";

/** Vercel rejects request bodies over 4.5MB, so stay under it. */
export const MAX_AGREEMENT_BYTES = 4 * 1024 * 1024;

export class AgreementError extends Error {
  constructor(
    message: string,
    public status: 400 | 404 | 409,
  ) {
    super(message);
  }
}

export function currentAgreement() {
  return prisma.agreement.findFirst({
    where: { publishedAt: { not: null } },
    orderBy: { publishedAt: "desc" },
  });
}

export async function createDraft(input: {
  version: string;
  title: string;
  fileName: string;
  body: Buffer;
  adminEmail: string;
}) {
  const version = input.version.trim();
  const title = input.title.trim();
  if (!version || version.length > 30) throw new AgreementError("Enter a version, up to 30 characters.", 400);
  if (!title || title.length > 150) throw new AgreementError("Enter a title, up to 150 characters.", 400);
  if (input.body.length === 0 || input.body.subarray(0, 5).toString() !== "%PDF-") {
    throw new AgreementError("The document must be a PDF.", 400);
  }
  if (input.body.length > MAX_AGREEMENT_BYTES) throw new AgreementError("That PDF is too large (4MB max).", 400);
  if (await prisma.agreement.findUnique({ where: { version } })) {
    throw new AgreementError(`Version ${version} already exists. Use a new version number.`, 409);
  }

  const fileKey = `agreements/${randomUUID()}.pdf`;
  await uploadFile(fileKey, input.body, "application/pdf");
  return prisma.agreement.create({
    data: {
      version,
      title,
      fileKey,
      fileName: input.fileName.slice(0, 200) || "agreement.pdf",
      fileSize: input.body.length,
      sha256: createHash("sha256").update(input.body).digest("hex"),
      uploadedBy: input.adminEmail,
    },
  });
}

/** Publishing makes this the current version: everyone who hasn't accepted it is asked to. */
export async function publishAgreement(id: string, adminEmail: string) {
  // Conditional update, so a double click publishes once and keeps the first date.
  const done = await prisma.agreement.updateMany({
    where: { id, publishedAt: null },
    data: { publishedAt: new Date(), publishedBy: adminEmail },
  });
  const agreement = await prisma.agreement.findUnique({ where: { id } });
  if (!agreement) throw new AgreementError("Version not found.", 404);
  if (done.count === 0) throw new AgreementError("This version is already published.", 409);
  return agreement;
}

/** Only drafts can be removed; published versions are part of the record. */
export async function deleteDraft(id: string) {
  const done = await prisma.agreement.deleteMany({ where: { id, publishedAt: null } });
  if (done.count === 0) throw new AgreementError("Only a draft can be deleted.", 409);
}

/** Signups an admin approved into this affiliate; an acceptance made on one of them counts. */
async function signupIdsFor(affiliateId: string) {
  const rows = await prisma.salesRepSignup.findMany({
    where: { linkedAffiliateId: affiliateId },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export async function acceptanceFor(agreementId: string, affiliateId: string) {
  return prisma.agreementAcceptance.findFirst({
    where: {
      agreementId,
      OR: [{ affiliateId }, { salesRepSignupId: { in: await signupIdsFor(affiliateId) } }],
    },
    orderBy: { acceptedAt: "asc" },
  });
}

/** The version this affiliate still has to accept, or null when there is nothing to do. */
export async function pendingAgreementFor(affiliateId: string) {
  const agreement = await currentAgreement();
  if (!agreement) return null;
  return (await acceptanceFor(agreement.id, affiliateId)) ? null : agreement;
}

interface Proof {
  ipAddress: string;
  userAgent: string | null;
}

/** An affiliate accepting in the dashboard. `agreementId` is the version they were shown. */
export async function acceptAsAffiliate(affiliateId: string, agreementId: string, proof: Proof) {
  const agreement = await currentAgreement();
  if (!agreement || agreement.id !== agreementId) {
    throw new AgreementError("This document was just updated. Please reload the page and read the new version.", 409);
  }
  const affiliate = await prisma.affiliate.findUnique({ where: { id: affiliateId } });
  if (!affiliate) throw new AgreementError("Account not found.", 404);

  const existing = await acceptanceFor(agreement.id, affiliateId);
  if (existing) return existing;

  // Upsert so two clicks at once leave one record with the first time.
  return prisma.agreementAcceptance.upsert({
    where: { agreementId_affiliateId: { agreementId: agreement.id, affiliateId } },
    update: {},
    create: {
      agreementId: agreement.id,
      affiliateId,
      email: affiliate.userEmail.toLowerCase(),
      fullName: affiliate.displayName,
      ipAddress: proof.ipAddress.slice(0, 100),
      userAgent: proof.userAgent?.slice(0, 500),
      source: "dashboard",
    },
  });
}

/** Approved affiliates split by whether they have accepted this version. */
export async function acceptanceStatus(agreementId: string) {
  const [affiliates, acceptances, signups] = await Promise.all([
    prisma.affiliate.findMany({
      where: { status: "approved" },
      select: { id: true, userEmail: true, displayName: true },
      orderBy: { userEmail: "asc" },
    }),
    prisma.agreementAcceptance.findMany({
      where: { agreementId },
      select: { affiliateId: true, salesRepSignupId: true, acceptedAt: true },
    }),
    prisma.salesRepSignup.findMany({
      where: { linkedAffiliateId: { not: null } },
      select: { id: true, linkedAffiliateId: true },
    }),
  ]);
  const linked = new Map(signups.map((s) => [s.id, s.linkedAffiliateId!]));
  const acceptedAt = new Map<string, Date>();
  for (const a of acceptances) {
    const who = a.affiliateId ?? (a.salesRepSignupId ? linked.get(a.salesRepSignupId) : undefined);
    if (who) acceptedAt.set(who, a.acceptedAt);
  }
  return {
    accepted: affiliates.filter((a) => acceptedAt.has(a.id)).map((a) => ({ ...a, acceptedAt: acceptedAt.get(a.id)! })),
    pending: affiliates.filter((a) => !acceptedAt.has(a.id)),
  };
}
