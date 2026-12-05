/**
 * The welcome email an admin writes, one for sales reps and one for customers. It is sent in addition
 * to the system emails (referral link, membership code) and only once per person.
 */
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email/send";
import { EmailError, buildMessageEmail, parseContent, personalise, type MessageContent } from "@/lib/email/message";
import { postalAddress, replyToAddress } from "@/lib/email/settings";

export const WELCOME_KEYS = ["welcome_rep", "welcome_customer"] as const;
export type WelcomeKey = (typeof WELCOME_KEYS)[number];
export type SendAt = "signup" | "approval";

export interface WelcomeTemplate extends MessageContent {
  enabled: boolean;
  sendAt: SendAt;
  updatedAt?: Date;
}

/** What the editor starts with, until an admin saves their own wording. */
const DEFAULTS: Record<WelcomeKey, WelcomeTemplate> = {
  welcome_rep: {
    enabled: false,
    sendAt: "approval",
    subject: "Welcome to the LumeraMD team",
    heading: "Welcome, {first_name}",
    body: "We're glad to have you with us.\n\nIf you have any questions as you get started, just reply to this email.\n\nThe LumeraMD team",
    buttonLabel: null,
    buttonUrl: null,
  },
  welcome_customer: {
    enabled: false,
    sendAt: "approval",
    subject: "Welcome to LumeraMD",
    heading: "Welcome, {first_name}",
    body: "Thank you for joining LumeraMD.\n\nIf you have any questions about your membership, just reply to this email.\n\nThe LumeraMD team",
    buttonLabel: null,
    buttonUrl: null,
  },
};

export const isWelcomeKey = (v: unknown): v is WelcomeKey => WELCOME_KEYS.includes(v as WelcomeKey);

export async function welcomeTemplate(key: WelcomeKey): Promise<WelcomeTemplate> {
  const row = await prisma.emailTemplate.findUnique({ where: { key } });
  if (!row) return DEFAULTS[key];
  const { enabled, subject, heading, body, buttonLabel, buttonUrl, theme, html, updatedAt } = row;
  const sendAt = row.sendAt === "signup" ? "signup" : "approval";
  return { enabled, sendAt, subject, heading, body, buttonLabel, buttonUrl, theme, html, updatedAt };
}

export async function saveWelcomeTemplate(key: WelcomeKey, input: unknown, by?: string) {
  const data = (input ?? {}) as Record<string, unknown>;
  if (data.sendAt !== "signup" && data.sendAt !== "approval") throw new EmailError("Choose when it is sent.");
  const values = { ...parseContent(data), enabled: data.enabled === true, sendAt: data.sendAt, updatedBy: by };
  await prisma.emailTemplate.upsert({ where: { key }, update: values, create: { key, ...values } });
}

/**
 * Called at both moments; sends only if the template is on and set to this one. Never throws: a
 * welcome email must not undo a signup, an approval or a payment.
 */
export async function sendWelcome(key: WelcomeKey, when: SendAt, to: { email: string; name: string }) {
  try {
    const template = await welcomeTemplate(key);
    if (!template.enabled || template.sendAt !== when) return;
    const id = { key, email: to.email.trim().toLowerCase() };
    // Claimed first, so two requests at once can't both send it.
    const claim = await prisma.welcomeSend.createMany({ data: [id], skipDuplicates: true });
    if (claim.count === 0) return;
    const result = await sendEmail(
      to.email,
      personalise(template.subject, to.name),
      buildMessageEmail(template, { name: to.name, postalAddress: await postalAddress() }),
      { fromName: "LumeraMD", replyTo: replyToAddress() },
    );
    if (result === "failed") await prisma.welcomeSend.deleteMany({ where: id });
  } catch (err) {
    console.error("Welcome email failed", err);
  }
}
