import type { Audience } from "@/lib/email/audiences";
import type { CategoryKey, TemplateStatus } from "@/lib/email/categories";

export interface Content {
  subject: string;
  heading: string;
  body: string;
  buttonLabel?: string | null;
  buttonUrl?: string | null;
  theme?: string;
  /** Imported HTML; replaces the heading, message and button. */
  html?: string | null;
}

export interface Welcome extends Content {
  enabled: boolean;
  sendAt: "signup" | "approval";
  /** Already formatted; missing until it has been saved once. */
  updated?: string;
}

export interface Template extends Content {
  id: string;
  name: string;
  category: CategoryKey;
  status: TemplateStatus;
  updated: string;
}

export interface Sent {
  id: string;
  subject: string;
  audience: string;
  status: string;
  createdAt: string;
  total: number;
  sent: number;
  failed: number;
  pending: number;
  skipped: number;
}

export type WelcomeKey = "welcome_rep" | "welcome_customer";
export type Tab = "send" | "templates" | "welcome";
export type Counts = Record<Audience, number>;

export const EMPTY: Content = { subject: "", heading: "", body: "", buttonLabel: "", buttonUrl: "", theme: "indigo", html: null };

/** Just the parts that make up an email, e.g. to start a new one from a template. */
export const contentOf = ({ subject, heading, body, buttonLabel, buttonUrl, theme, html }: Content): Content => ({
  subject,
  heading,
  body,
  buttonLabel: buttonLabel ?? "",
  buttonUrl: buttonUrl ?? "",
  theme: theme ?? "indigo",
  html: html ?? null,
});
