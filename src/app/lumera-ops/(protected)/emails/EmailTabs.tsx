import Link from "next/link";
import { LayoutTemplate, List, Mail, Send, type LucideIcon } from "lucide-react";
import type { Tab } from "./types";

const TABS: { key: Tab | "logs"; text: string; icon: LucideIcon }[] = [
  { key: "send", text: "Send an Email", icon: Send },
  { key: "templates", text: "Email Templates", icon: LayoutTemplate },
  { key: "welcome", text: "Welcome Emails", icon: Mail },
  { key: "logs", text: "Email Logs", icon: List },
];

/**
 * The tabs across the email pages. On the Emails page `onSelect` switches without reloading, so a
 * half written email isn't lost; Email Logs is its own page.
 */
export default function EmailTabs({ active, onSelect }: { active: Tab | "logs"; onSelect?: (tab: Tab) => void }) {
  return (
    <nav aria-label="Email sections" className="flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map(({ key, text, icon: Icon }) => {
        const classes = `flex shrink-0 items-center gap-2 border-b-[3px] px-4 py-2.5 text-sm font-semibold ${
          active === key ? "border-primary text-primary" : "border-transparent text-ink/55 hover:text-ink"
        }`;
        const current = active === key ? ("page" as const) : undefined;
        const inner = (
          <>
            <Icon className="h-4 w-4" aria-hidden />
            {text}
          </>
        );
        return onSelect && key !== "logs" ? (
          <button key={key} type="button" aria-current={current} className={classes} onClick={() => onSelect(key)}>
            {inner}
          </button>
        ) : (
          <Link
            key={key}
            href={key === "logs" ? "/lumera-ops/email-logs" : `/lumera-ops/emails?tab=${key}`}
            aria-current={current}
            className={classes}
          >
            {inner}
          </Link>
        );
      })}
    </nav>
  );
}
