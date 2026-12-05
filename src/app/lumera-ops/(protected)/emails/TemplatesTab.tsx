"use client";

import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Crown,
  Download,
  Eye,
  Gift,
  HandCoins,
  Handshake,
  Layers,
  LayoutGrid,
  List,
  Mail,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Search,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  UserMinus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { CATEGORIES, categoryLabel, type CategoryKey } from "@/lib/email/categories";
import { themeFor } from "@/lib/email/themes";
import type { Template } from "./types";
import { Stat, call, card, heading, primaryButton, quietButton, select, type EmailActions } from "./ui";

const ART: Record<CategoryKey, LucideIcon> = {
  welcome: Sparkles,
  rep: Handshake,
  commission: TrendingUp,
  payment: HandCoins,
  promotions: Gift,
  membership: Crown,
  announcements: Megaphone,
};

const STATUS_TONE = {
  published: "bg-emerald-50 text-emerald-700",
  draft: "bg-amber-50 text-amber-700",
  archived: "bg-page-bg text-ink/60",
};

/** Saves a file the server sends, without leaving the page. */
function download(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  link.click();
}

/** The first line worth showing: not the greeting, and without formatting marks. */
const teaser = (body: string) =>
  (body.split("\n").find((line) => line.trim() && !/^(hi|hello|dear)\b/i.test(line)) ?? "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|^(- |\d+\. |> )|\*/g, "");

/** A small picture of the email's banner, drawn from the template itself. */
function Banner({ template, small }: { template: Template; small?: boolean }) {
  const theme = themeFor(template.theme);
  const Art = ART[template.category] ?? Mail;
  const colours = { background: theme.background, color: theme.text };
  if (template.html && !small) {
    // The real design, shrunk. The sandbox stops anything in it from running.
    return (
      <div className="relative h-44 overflow-hidden rounded-xl border border-line bg-white" aria-hidden>
        <iframe
          title=""
          tabIndex={-1}
          sandbox=""
          loading="lazy"
          scrolling="no"
          srcDoc={template.html}
          className="pointer-events-none h-[400%] w-[250%] origin-top-left scale-[0.4] border-0"
        />
      </div>
    );
  }
  if (small) {
    return (
      <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg" style={colours}>
        <Art className="h-5 w-5" aria-hidden />
      </span>
    );
  }
  return (
    <div className="relative h-44 overflow-hidden rounded-xl p-4" style={colours} aria-hidden>
      <Art className="absolute -bottom-3 -right-3 h-28 w-28 opacity-15" strokeWidth={1.25} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/lumera-logo-${theme.darkLogo ? "navy" : "white"}.png`} alt="" className="-ml-2 -mt-2 h-12 w-auto" />
      <p className="mt-2 line-clamp-2 max-w-[80%] font-heading text-base font-bold leading-tight">
        {template.heading || template.subject}
      </p>
      <p className="mt-1 line-clamp-1 max-w-[75%] text-[11px] opacity-75">{teaser(template.body)}</p>
      {template.buttonLabel && (
        <span
          className="mt-2 inline-block rounded-md px-3 py-1 text-[11px] font-semibold"
          style={{ background: theme.text, color: theme.background }}
        >
          {template.buttonLabel}
        </span>
      )}
    </div>
  );
}

export default function TemplatesTab({
  templates,
  totals,
  actions,
  onEdit,
  onUse,
  onImport,
}: {
  templates: Template[];
  totals: { campaigns: number; recipients: number; unsubscribed: number };
  actions: EmailActions;
  /** Null starts a new template. */
  onEdit: (template: Template | null) => void;
  onUse: (template: Template) => void;
  onImport: () => void;
}) {
  const [category, setCategory] = useState<CategoryKey | "archived" | "">("");
  const [statusFilter, setStatusFilter] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [menu, setMenu] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { busy, run } = actions;

  // Archived templates only show under Archived.
  const live = templates.filter((t) => t.status !== "archived");
  const needle = query.trim().toLowerCase();
  const shown = (category === "archived" ? templates.filter((t) => t.status === "archived") : live).filter(
    (t) =>
      (category === "" || category === "archived" || t.category === category) &&
      (!statusFilter || t.status === statusFilter) &&
      (!needle || `${t.name} ${t.subject}`.toLowerCase().includes(needle)),
  );

  const change = (path: string, method: string, body: unknown, done: string) => {
    setMenu(null);
    setDeleting(null);
    run(async () => {
      await call(`/api/lumera-ops/emails/templates${path}`, method, body);
      return done;
    });
  };

  const categoryRow = (key: typeof category, text: string, count: number) => (
    <button
      key={key}
      type="button"
      aria-pressed={category === key}
      onClick={() => setCategory(key)}
      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm ${
        category === key ? "bg-indigo-50 font-semibold text-indigo-700" : "text-ink/80 hover:bg-page-bg"
      }`}
    >
      {text}
      <span className="rounded-full bg-page-bg px-2 text-xs font-semibold text-ink/60">{count}</span>
    </button>
  );

  const iconButton = (text: string, Icon: LucideIcon, onClick: () => void) => (
    <button
      type="button"
      title={text}
      aria-label={text}
      disabled={busy}
      onClick={onClick}
      className="rounded-md p-1.5 text-ink/60 transition hover:bg-page-bg hover:text-ink disabled:opacity-50"
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );

  const buttons = (t: Template) => (
    <div className="flex items-center">
      {iconButton(`Preview ${t.name}`, Eye, () => actions.showPreview(t, true))}
      {iconButton(`Edit ${t.name}`, Pencil, () => onEdit(t))}
      {iconButton(`Duplicate ${t.name}`, Copy, () => change(`/${t.id}`, "POST", undefined, "Copied as a draft."))}
      {iconButton(`Delete ${t.name}`, Trash2, () => setDeleting(t.id))}
    </div>
  );

  const moreMenu = (t: Template) => {
    const setStatus = (status: string, done: string) => () => change(`/${t.id}`, "PATCH", { status }, done);
    const items = [
      { text: "Use in a new email", icon: Send, onClick: () => onUse(t) },
      {
        text: "Export as a file",
        icon: Download,
        onClick: () => download(`/api/lumera-ops/emails/templates/${t.id}/export`),
      },
      t.status === "published"
        ? { text: "Move to drafts", icon: Pencil, onClick: setStatus("draft", "Moved to drafts.") }
        : { text: "Publish", icon: Sparkles, onClick: setStatus("published", "Published.") },
      t.status === "archived"
        ? { text: "Restore", icon: ArchiveRestore, onClick: setStatus("draft", "Restored as a draft.") }
        : { text: "Archive", icon: Archive, onClick: setStatus("archived", "Archived.") },
    ];
    return (
      <div className="relative">
        <button
          type="button"
          aria-label={`More for ${t.name}`}
          aria-expanded={menu === t.id}
          onClick={() => setMenu(menu === t.id ? null : t.id)}
          className="rounded-lg border border-line bg-white p-1.5 text-ink/70 shadow-sm hover:text-ink"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </button>
        {menu === t.id && (
          <>
            <button type="button" aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(null)} />
            <div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-line bg-white p-1 shadow-lg">
              {items.map(({ text, icon: Icon, onClick }) => (
                <button
                  key={text}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMenu(null);
                    onClick();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-page-bg"
                >
                  <Icon className="h-4 w-4 text-ink/50" aria-hidden />
                  {text}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  const confirmDelete = (t: Template) =>
    deleting === t.id && (
      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-error/30 p-2 text-sm">
        <span className="flex-1 text-ink">Delete this template?</span>
        <button type="button" className={quietButton} disabled={busy} onClick={() => change(`/${t.id}`, "DELETE", undefined, "Deleted.")}>
          Delete
        </button>
        <button type="button" className={quietButton} onClick={() => setDeleting(null)}>
          Keep
        </button>
      </div>
    );

  const tags = (t: Template) => (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">{categoryLabel(t.category)}</span>
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_TONE[t.status]}`}>{t.status}</span>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Layers} tone="bg-indigo-50 text-indigo-600" label="Total Templates" value={live.length} />
        <Stat icon={Send} tone="bg-emerald-50 text-emerald-600" label="Campaigns Sent" value={totals.campaigns} />
        <Stat icon={Users} tone="bg-violet-50 text-violet-600" label="Total Recipients" value={totals.recipients} />
        <Stat icon={UserMinus} tone="bg-amber-50 text-amber-600" label="Unsubscribed" value={totals.unsubscribed} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
        <section className={card}>
          <h2 className={heading}>Template Categories</h2>
          <div className="mt-3 space-y-0.5 border-t border-line pt-3">
            {categoryRow("", "All Templates", live.length)}
            {CATEGORIES.map((c) => categoryRow(c.key, c.label, live.filter((t) => t.category === c.key).length))}
            {categoryRow("archived", "Archived", templates.length - live.length)}
          </div>
        </section>

        <section className={card}>
          <h2 className={heading}>Template Library</h2>
          <div className="mt-3 flex flex-wrap gap-3 border-t border-line pt-4">
            <label className="relative min-w-0 flex-1 basis-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" aria-hidden />
              <input
                aria-label="Search templates"
                className={`${select} w-full pl-9`}
                placeholder="Search templates…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select aria-label="Category" className={select} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
              <option value="archived">Archived</option>
            </select>
            <select aria-label="Status" className={select} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Status</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </select>
            <div className="flex overflow-hidden rounded-lg border border-line">
              {(["grid", "list"] as const).map((key) => {
                const Icon = key === "grid" ? LayoutGrid : List;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={`${key === "grid" ? "Grid" : "List"} view`}
                    aria-pressed={view === key}
                    onClick={() => setView(key)}
                    className={`px-3 py-2 ${view === key ? "bg-primary text-white" : "bg-white text-ink/60"}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                  </button>
                );
              })}
            </div>
          </div>

          {templates.length === 0 ? (
            <div className="py-10 text-center">
              <Mail className="mx-auto h-10 w-10 text-indigo-300" aria-hidden />
              <p className="mt-2 font-heading font-semibold text-ink">No templates yet</p>
              <p className="text-sm text-ink/50">Create your own, import one, or add six drafts to edit.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button type="button" className={primaryButton} onClick={() => onEdit(null)}>
                  Create Template
                </button>
                <button type="button" className={quietButton} onClick={onImport}>
                  Import
                </button>
                <button
                  type="button"
                  className={quietButton}
                  disabled={busy}
                  onClick={() => change("/starters", "POST", undefined, "Six drafts added.")}
                >
                  Add starter templates
                </button>
              </div>
            </div>
          ) : shown.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink/50">No templates match.</p>
          ) : view === "grid" ? (
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {shown.map((t) => (
                <li key={t.id} className="rounded-2xl border border-line p-1.5">
                  <div className="relative">
                    <Banner template={t} />
                    <div className="absolute right-2 top-2">{moreMenu(t)}</div>
                  </div>
                  <div className="space-y-2 px-2 pb-1 pt-2.5">
                    <p className="truncate text-sm font-semibold text-ink">{t.name}</p>
                    {tags(t)}
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-xs text-ink/50">Updated {t.updated}</span>
                      {buttons(t)}
                    </div>
                    {confirmDelete(t)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {shown.map((t) => (
                <li key={t.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Banner template={t} small />
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="truncate text-sm font-semibold text-ink">{t.name}</p>
                      <p className="text-xs text-ink/50">Updated {t.updated}</p>
                    </div>
                    {tags(t)}
                    {buttons(t)}
                    {moreMenu(t)}
                  </div>
                  {confirmDelete(t)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
