export const CATEGORIES = [
  { key: "welcome", label: "Welcome Emails" },
  { key: "rep", label: "Affiliate / Sales Rep" },
  { key: "commission", label: "Commission Updates" },
  { key: "payment", label: "Payment Notifications" },
  { key: "promotions", label: "Promotions & Offers" },
  { key: "membership", label: "Membership Updates" },
  { key: "announcements", label: "Announcements" },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]["key"];

export type TemplateStatus = "draft" | "published" | "archived";

export const categoryLabel = (key: string) => CATEGORIES.find((c) => c.key === key)?.label ?? key;
