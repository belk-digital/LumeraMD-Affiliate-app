/** Saved emails an admin starts from. A template never sends anything by itself. */
import { prisma } from "@/lib/prisma";
import { EmailError, parseContent } from "@/lib/email/message";
import { CATEGORIES, type TemplateStatus } from "@/lib/email/categories";

const STATUSES: TemplateStatus[] = ["draft", "published", "archived"];

export const listTemplates = () => prisma.messageTemplate.findMany({ orderBy: { updatedAt: "desc" } });

function parseTemplate(input: unknown) {
  const data = (input ?? {}) as Record<string, unknown>;
  const name = typeof data.name === "string" ? data.name.replace(/\s+/g, " ").trim() : "";
  if (!name) throw new EmailError("Give the template a name.");
  if (name.length > 80) throw new EmailError("The name is too long (80 characters max).");
  if (!CATEGORIES.some((c) => c.key === data.category)) throw new EmailError("Choose a category.");
  const status = data.status as TemplateStatus;
  if (!STATUSES.includes(status)) throw new EmailError("Choose a status.");
  return { ...parseContent(data), name, category: data.category as string, status };
}

async function existing(id: string) {
  const template = await prisma.messageTemplate.findUnique({ where: { id } });
  if (!template) throw new EmailError("That template no longer exists.", 404);
  return template;
}

export async function createTemplate(input: unknown, by?: string) {
  return prisma.messageTemplate.create({ data: { ...parseTemplate(input), updatedBy: by } });
}

export async function updateTemplate(id: string, input: unknown, by?: string) {
  await existing(id);
  return prisma.messageTemplate.update({ where: { id }, data: { ...parseTemplate(input), updatedBy: by } });
}

export async function setTemplateStatus(id: string, status: unknown, by?: string) {
  if (!STATUSES.includes(status as TemplateStatus)) throw new EmailError("Choose a status.");
  await existing(id);
  await prisma.messageTemplate.update({ where: { id }, data: { status: status as string, updatedBy: by } });
}

/** The copy starts as a draft. */
export async function duplicateTemplate(id: string, by?: string) {
  const { category, theme, subject, heading, body, buttonLabel, buttonUrl, html, name } = await existing(id);
  return prisma.messageTemplate.create({
    data: { name: `${name} (copy)`.slice(0, 80), category, theme, subject, heading, body, buttonLabel, buttonUrl, html, updatedBy: by },
  });
}

export async function deleteTemplate(id: string) {
  await existing(id);
  await prisma.messageTemplate.delete({ where: { id } });
}

/** Starting points for an empty library. All drafts, with wording meant to be rewritten. */
export async function addStarterTemplates(by?: string) {
  if ((await prisma.messageTemplate.count()) > 0) throw new EmailError("The library already has templates.", 409);
  const base = process.env.APP_BASE_URL ?? "";
  const button = (label: string, path: string) =>
    base.startsWith("http") ? { buttonLabel: label, buttonUrl: `${base}${path}` } : { buttonLabel: null, buttonUrl: null };
  const rows = [
    ["Affiliate Welcome", "welcome", "cream", "Welcome to LumeraMD", "Your partnership starts here", "Hi {first_name},\n\nWe're glad to have you with us.", button("Access Dashboard", "/affiliates/login")],
    ["Product Announcement", "announcements", "navy", "New products now available", "New products now available", "Hi {first_name},\n\nTake a look at our latest additions.", { buttonLabel: "View Products", buttonUrl: "https://www.lumeramd.com" }],
    ["Commission Update", "commission", "cream", "An update about your commissions", "Your commissions", "Hi {first_name},\n\n[Say what changed here.]", button("View Earnings", "/affiliates/login")],
    ["Payment Notification", "payment", "sky", "An update about payouts", "About your payouts", "Hi {first_name},\n\n[Say what is happening with payouts here.]", button("View Payouts", "/affiliates/login")],
    ["Promotional Offer", "promotions", "cream", "An offer for you", "An offer for you", "Hi {first_name},\n\n[Describe the offer, who it is for and when it ends.]", { buttonLabel: "Shop Now", buttonUrl: "https://www.lumeramd.com" }],
    ["Membership Update", "membership", "navy", "An update about your membership", "Membership update", "Hi {first_name},\n\n[Say what is changing here.]", button("View Account", "/account/login")],
  ] as const;
  await prisma.messageTemplate.createMany({
    data: rows.map(([name, category, theme, subject, heading, body, link]) => ({
      name,
      category,
      theme,
      subject,
      heading,
      body,
      ...link,
      updatedBy: by,
    })),
  });
}
