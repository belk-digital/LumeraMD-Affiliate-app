"use client";

import { useState } from "react";
import {
  CircleCheck,
  CircleDashed,
  Eye,
  FlaskConical,
  Info,
  Layers,
  Mail,
  MapPin,
  Pencil,
  Save,
  Send,
  ShoppingCart,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { AUDIENCES, type Audience } from "@/lib/email/audiences";
import { US_STATES, type MailingAddress } from "@/lib/email/address";
import { EMPTY, contentOf, type Content, type Counts, type Sent, type Template, type Welcome, type WelcomeKey } from "./types";
import { Fields, Required, Stat, call, card, heading, input, label, primaryButton, quietButton, select, type EmailActions } from "./ui";

const AUDIENCE_LOOK: Record<Audience, { icon: LucideIcon; tone: string }> = {
  reps: { icon: Users, tone: "bg-indigo-50 text-indigo-600" },
  members: { icon: UserCheck, tone: "bg-emerald-50 text-emerald-600" },
  customers: { icon: ShoppingCart, tone: "bg-amber-50 text-amber-600" },
  everyone: { icon: Users, tone: "bg-violet-50 text-violet-600" },
};

const audienceLabel = (key: string) => AUDIENCES.find((a) => a.key === key)?.label ?? key;

function statusOf(h: Sent) {
  if (h.status === "cancelled") return { text: "Stopped", tone: "bg-page-bg text-ink/60" };
  if (h.status === "sending") return { text: "Not finished", tone: "bg-amber-50 text-amber-700" };
  if (h.failed > 0) return { text: "Some failed", tone: "bg-rose-50 text-rose-700" };
  return { text: "Sent", tone: "bg-emerald-50 text-emerald-700" };
}

function AddressCard({ saved, actions }: { saved: MailingAddress; actions: EmailActions }) {
  const [address, setAddress] = useState(saved);
  const changed = (Object.keys(saved) as (keyof MailingAddress)[]).some((k) => address[k].trim() !== saved[k]);
  const set = (key: keyof MailingAddress, value: string) => setAddress((a) => ({ ...a, [key]: value }));
  const field = (key: keyof MailingAddress, text: string, required = true) => (
    <label className={label}>
      {text}
      {required && <Required />}
      <input className={input} value={address[key]} maxLength={100} onChange={(e) => set(key, e.target.value)} />
    </label>
  );

  return (
    <section className={`${card} space-y-3`}>
      <h2 className={heading}>
        <MapPin className="h-5 w-5" aria-hidden />
        Business Mailing Address
      </h2>
      <p className="text-sm text-ink/60">
        Printed at the bottom of bulk emails. US email law (CAN-SPAM) requires it, so nothing can be sent without one.
      </p>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          actions.run(async () => {
            await call("/api/lumera-ops/emails/settings", "PUT", address);
            return "Address saved.";
          });
        }}
      >
        {field("line1", "Address Line 1")}
        {field("line2", "Address Line 2", false)}
        {field("city", "City")}
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            State
            <Required />
            <select className={input} value={address.state} onChange={(e) => set("state", e.target.value)}>
              <option value="">Choose</option>
              {US_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {field("zip", "ZIP Code")}
        </div>
        {field("country", "Country")}
        <button type="submit" className={`${primaryButton} w-full`} disabled={actions.busy || !changed}>
          <Save className="h-4 w-4" aria-hidden />
          Save Address
        </button>
      </form>
    </section>
  );
}

function WelcomeCard({ welcome, onEdit }: { welcome: Record<WelcomeKey, Welcome>; onEdit: () => void }) {
  const rows = [
    { key: "welcome_rep", who: "Sales reps" },
    { key: "welcome_customer", who: "Customers" },
  ] as const;
  return (
    <section className={`${card} space-y-3`}>
      <h2 className={heading}>
        <Mail className="h-5 w-5" aria-hidden />
        Welcome Emails
      </h2>
      <p className="text-sm text-ink/60">The email new signups get automatically.</p>
      {rows.map(({ key, who }) => {
        const w = welcome[key];
        const Icon = w.enabled ? CircleCheck : CircleDashed;
        return (
          <div key={key} className={`flex items-center gap-3 rounded-xl border border-line p-3 ${w.enabled ? "bg-indigo-50/60" : ""}`}>
            <Icon className={`h-5 w-5 shrink-0 ${w.enabled ? "text-indigo-600" : "text-ink/30"}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">
                {who}: {w.enabled ? "on" : "off"}
              </p>
              <p className="text-xs text-ink/50">{w.updated ? `Updated ${w.updated}` : "Not written yet"}</p>
            </div>
            <button type="button" className={quietButton} onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" aria-hidden />
              Edit
            </button>
          </div>
        );
      })}
    </section>
  );
}

export default function SendTab({
  counts,
  history,
  address,
  welcome,
  templates,
  optOuts,
  draft,
  setDraft,
  actions,
  onEditWelcome,
}: {
  counts: Counts;
  history: Sent[];
  address: MailingAddress;
  welcome: Record<WelcomeKey, Welcome>;
  templates: Template[];
  optOuts: number;
  draft: Content;
  setDraft: (next: Content) => void;
  actions: EmailActions;
  onEditWelcome: () => void;
}) {
  const [audience, setAudience] = useState<Audience | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [filter, setFilter] = useState("");
  const { busy, run, setNotice, refresh } = actions;
  const published = templates.filter((t) => t.status === "published");
  const chosen = AUDIENCES.find((a) => a.key === audience);
  const ready = !!(audience && draft.subject.trim() && (draft.body.trim() || draft.html?.trim()));
  const rows = history.filter((h) => !filter || h.audience === filter);

  /** Sends batch after batch until nobody is waiting. */
  async function sendAll(id: string) {
    let sent = 0;
    let failed = 0;
    for (;;) {
      const r = await call(`/api/lumera-ops/emails/broadcasts/${id}`, "POST", { action: "send" });
      sent += r.sent;
      failed += r.failed;
      setNotice({ text: `Sending… ${sent} sent so far. Keep this page open.` });
      refresh();
      if (r.remaining === 0 || r.sent + r.failed === 0) break;
    }
    return failed ? `${sent} sent, ${failed} failed. See Email History to retry.` : `Done: ${sent} sent.`;
  }

  const sendBulk = () => {
    setConfirming(false);
    run(async () => {
      const { id } = await call("/api/lumera-ops/emails/broadcasts", "POST", { ...draft, audience });
      setDraft(EMPTY);
      setAudience(null);
      return sendAll(id);
    });
  };

  const stop = (id: string) =>
    // Not through run(): it must work while a send is in progress.
    call(`/api/lumera-ops/emails/broadcasts/${id}`, "POST", { action: "cancel" })
      .then(refresh)
      .catch((err: Error) => setNotice({ bad: true, text: err.message }));

  const retry = (id: string) =>
    run(async () => {
      await call(`/api/lumera-ops/emails/broadcasts/${id}`, "POST", { action: "retry" });
      return sendAll(id);
    });

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {AUDIENCES.map((a) => (
              <Stat key={a.key} {...AUDIENCE_LOOK[a.key]} label={a.label} value={counts[a.key]} />
            ))}
          </div>

          <section className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={heading}>
                <Send className="h-5 w-5" aria-hidden />
                New Email
              </h2>
              {published.length > 0 && (
                <select
                  aria-label="Start from a template"
                  className={select}
                  value=""
                  onChange={(e) => {
                    const template = published.find((t) => t.id === e.target.value);
                    if (template) setDraft(contentOf(template));
                    setConfirming(false);
                  }}
                >
                  <option value="">Start from a template…</option>
                  {published.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <fieldset>
              <legend className={label}>
                Who gets it
                <Required />
              </legend>
              <div className="mt-1.5 grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                {AUDIENCES.map((a) => (
                  <label
                    key={a.key}
                    className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 ${
                      audience === a.key ? "border-primary bg-indigo-50/60 ring-1 ring-primary" : "border-line"
                    }`}
                  >
                    <input
                      type="radio"
                      name="audience"
                      className="mt-1 accent-primary"
                      checked={audience === a.key}
                      onChange={() => {
                        setAudience(a.key);
                        setConfirming(false);
                      }}
                    />
                    <span>
                      <span className="block text-sm font-semibold text-ink">
                        {a.label} · {counts[a.key]}
                      </span>
                      <span className="mt-0.5 block text-xs text-ink/50">{a.about}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-ink/50">
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
                Each address gets it once. {optOuts === 0 ? "Nobody has unsubscribed." : `${optOuts} unsubscribed and left out.`}
              </p>
            </fieldset>

            <Fields
              value={draft}
              onChange={(patch) => {
                setDraft({ ...draft, ...patch });
                setConfirming(false);
              }}
            />

            <div className="flex flex-wrap gap-2">
              <button type="button" className={quietButton} disabled={busy} onClick={() => actions.showPreview(draft, true)}>
                <Eye className="h-4 w-4" aria-hidden />
                Preview
              </button>
              <button type="button" className={quietButton} disabled={busy} onClick={() => actions.sendTest(draft)}>
                <FlaskConical className="h-4 w-4" aria-hidden />
                Send me a test
              </button>
              <button type="button" className={`${primaryButton} ml-auto`} disabled={busy || !ready} onClick={() => setConfirming(true)}>
                <Send className="h-4 w-4" aria-hidden />
                Send Email
              </button>
            </div>

            {confirming && chosen && (
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
                <p className="text-sm font-medium text-ink">
                  Send “{draft.subject}” to {counts[chosen.key]} {counts[chosen.key] === 1 ? "person" : "people"} ({chosen.label})? Sent
                  emails can&apos;t be taken back.
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" className={primaryButton} disabled={busy} onClick={sendBulk}>
                    Yes, send it
                  </button>
                  <button type="button" className={quietButton} onClick={() => setConfirming(false)}>
                    Not yet
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-1">
          <AddressCard saved={address} actions={actions} />
          <WelcomeCard welcome={welcome} onEdit={onEditWelcome} />
        </div>
      </div>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={heading}>
            <Layers className="h-5 w-5" aria-hidden />
            Email History
          </h2>
          <select aria-label="Filter by audience" className={select} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All Audiences</option>
            {AUDIENCES.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-page-bg text-xs font-semibold text-ink/70">
              <tr>
                {["Date & Time", "Subject", "Audience", "Recipients", "Status"].map((h) => (
                  <th key={h} className="px-4 py-3 first:rounded-l-lg last:rounded-r-lg">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((h) => {
                const state = statusOf(h);
                const detail = [
                  h.pending > 0 && `${h.pending} waiting`,
                  h.failed > 0 && `${h.failed} failed`,
                  h.skipped > 0 && `${h.skipped} unsubscribed`,
                ]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <tr key={h.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-ink/70">{h.createdAt}</td>
                    <td className="px-4 py-3 font-medium text-ink">{h.subject}</td>
                    <td className="px-4 py-3 text-ink/70">{audienceLabel(h.audience)}</td>
                    <td className="px-4 py-3 text-ink/70">
                      {h.sent} of {h.total} sent
                      {detail && <span className="block text-xs text-ink/50">{detail}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${state.tone}`}>{state.text}</span>
                        {h.status === "sending" && (
                          <>
                            <button type="button" className={quietButton} disabled={busy} onClick={() => run(() => sendAll(h.id))}>
                              Continue
                            </button>
                            <button type="button" className={quietButton} onClick={() => stop(h.id)}>
                              Stop
                            </button>
                          </>
                        )}
                        {h.failed > 0 && h.status === "done" && (
                          <button type="button" className={quietButton} disabled={busy} onClick={() => retry(h.id)}>
                            Retry failed
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && (
          <div className="py-8 text-center">
            <Mail className="mx-auto h-10 w-10 text-indigo-300" aria-hidden />
            <p className="mt-2 font-heading font-semibold text-ink">
              {history.length === 0 ? "Nothing sent yet." : "Nothing for that audience."}
            </p>
            <p className="text-sm text-ink/50">Sent emails appear here with their status and recipient counts.</p>
          </div>
        )}
      </section>
    </div>
  );
}
