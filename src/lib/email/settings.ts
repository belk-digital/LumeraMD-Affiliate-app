import { prisma } from "@/lib/prisma";
import { EmailError } from "@/lib/email/message";
import { EMPTY_ADDRESS, type MailingAddress } from "@/lib/email/address";

export async function postalAddress() {
  return (await prisma.emailSettings.findUnique({ where: { id: "global" } }))?.postalAddress ?? "";
}

export async function mailingAddress(): Promise<MailingAddress> {
  const row = await prisma.emailSettings.findUnique({ where: { id: "global" } });
  return { ...EMPTY_ADDRESS, ...((row?.address as Partial<MailingAddress> | null) ?? {}) };
}

/** Saves the address and the version printed under bulk emails. */
export async function setMailingAddress(input: unknown, by?: string) {
  const data = (input ?? {}) as Record<string, unknown>;
  const text = (key: keyof MailingAddress) =>
    typeof data[key] === "string" ? (data[key] as string).replace(/\s+/g, " ").trim().slice(0, 100) : "";
  const address: MailingAddress = {
    line1: text("line1"),
    line2: text("line2"),
    city: text("city"),
    state: text("state"),
    zip: text("zip"),
    country: text("country"),
  };
  if (!address.line1 || !address.city || !address.state || !address.zip || !address.country) {
    throw new EmailError("Fill in the street, city, state, ZIP code and country.");
  }
  const printed = formatAddress(address);
  await prisma.emailSettings.upsert({
    where: { id: "global" },
    update: { address: { ...address }, postalAddress: printed, updatedBy: by },
    create: { id: "global", address: { ...address }, postalAddress: printed, updatedBy: by },
  });
}

export function formatAddress(a: MailingAddress) {
  return [[a.line1, a.line2].filter(Boolean).join(", "), `${a.city}, ${a.state} ${a.zip}`, a.country].join("\n");
}

/** Where replies to welcome and bulk emails go. */
export const replyToAddress = () => process.env.AFFILIATE_OPS_EMAIL ?? "info@lumeramd.com";
