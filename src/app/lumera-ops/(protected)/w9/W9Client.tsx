"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CircleCheck, Clock, ExternalLink, FileWarning, Search, Send, Users, type LucideIcon } from "lucide-react";
import Avatar from "@/components/Avatar";
import Toast, { type ToastMessage } from "@/components/Toast";
import type { W9State } from "@/lib/w9/rules";

interface Row {
  id: string;
  name: string;
  email: string;
  state: W9State;
  formId: string | null;
  uploaded: string | null;
  rejectReason: string | null;
}

const card = "rounded-2xl border border-line bg-white p-5 shadow-sm";
const primaryButton =
  "rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:opacity-50";
const quietButton =
  "inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-ink/80 transition hover:bg-page-bg disabled:opacity-50";

const STATE: Record<W9State, { label: string; tone: string }> = {
  pending: { label: "To review", tone: "bg-sky-50 text-sky-700" },
  missing: { label: "Not uploaded", tone: "bg-amber-50 text-amber-700" },
  rejected: { label: "Rejected", tone: "bg-rose-50 text-rose-700" },
  verified: { label: "Verified", tone: "bg-emerald-50 text-emerald-700" },
};
const TABS: W9State[] = ["pending", "missing", "rejected", "verified"];

function Stat({ icon: IconFor, tone, label, value }: { icon: LucideIcon; tone: string; label: string; value: number }) {
  return (
    <div className={`${card} flex items-center gap-4`}>
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <IconFor className="h-6 w-6" aria-hidden />
      </span>
      <div>
        <p className="text-xs font-medium text-ink/60">{label}</p>
        <p className="font-heading text-2xl font-bold text-ink">{value}</p>
      </div>
    </div>
  );
}

export default function W9Client({ required, rows }: { required: boolean; rows: Row[] }) {
  const router = useRouter();
  const count = (s: W9State) => rows.filter((r) => r.state === s).length;
  const [tab, setTab] = useState<W9State>(count("pending") > 0 ? "pending" : "missing");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<ToastMessage | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [switching, setSwitching] = useState(false);
  const [emailing, setEmailing] = useState(false);

  const needle = query.trim().toLowerCase();
  const list = rows.filter(
    (r) => r.state === tab && (!needle || r.name.toLowerCase().includes(needle) || r.email.toLowerCase().includes(needle)),
  );
  const notVerified = rows.length - count("verified");
  const toEmail = count("missing") + count("rejected");

  /** Sends batch after batch until nobody is left to email. */
  async function emailMissing() {
    setEmailing(false);
    setBusy(true);
    setNotice({ text: "Emailing…" });
    let sent = 0;
    let failed = 0;
    try {
      for (;;) {
        const res = await fetch("/api/lumera-ops/w9/notify", { method: "POST" });
        const r = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(r.error ?? "Something went wrong");
        sent += r.sent;
        failed += r.failed;
        setNotice({ text: `Emailing… ${sent} sent so far.` });
        if (r.remaining === 0 || r.sent + r.failed === 0) break;
      }
      setNotice(
        failed
          ? { bad: true, text: `${sent} emailed, ${failed} failed. See Email logs.` }
          : {
              text: sent === 0
                ? "Nobody to email: everyone missing a W-9 was already emailed in the last 24 hours."
                : `${sent} affiliate${sent === 1 ? "" : "s"} emailed.`,
            },
      );
    } catch (err) {
      setNotice({ bad: true, text: `Stopped after ${sent} emails. ${err instanceof Error ? err.message : ""}` });
    } finally {
      setBusy(false);
    }
  }

  async function send(url: string, method: string, body: object, done: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setNotice({ bad: true, text: data.error ?? "Something went wrong" });
      setNotice({ text: done });
      setRejecting(null);
      setReason("");
      setSwitching(false);
      router.refresh();
    } catch {
      setNotice({ bad: true, text: "Couldn't reach the server. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
      <Toast notice={notice} onClose={() => setNotice(null)} />

      <div>
        <h1 className="font-heading text-3xl font-bold text-ink">W-9 forms</h1>
        <p className="mt-1.5 max-w-2xl text-sm font-medium text-ink/60">
          Signed W-9s from approved affiliates. Reps can upload one on signup or under Settings in their dashboard. A signup that isn&apos;t
          approved yet appears here once you approve it.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat icon={Users} tone="bg-primary-light text-primary" label="Affiliates" value={rows.length} />
        <Stat icon={CircleCheck} tone="bg-emerald-50 text-emerald-600" label="Verified" value={count("verified")} />
        <Stat icon={Clock} tone="bg-sky-50 text-sky-600" label="To review" value={count("pending")} />
        <Stat icon={FileWarning} tone="bg-amber-50 text-amber-600" label="Missing or rejected" value={count("missing") + count("rejected")} />
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="font-heading text-lg font-semibold text-ink">
              Require a verified W-9 before payouts: <span className={required ? "text-emerald-700" : "text-ink/50"}>{required ? "On" : "Off"}</span>
            </h2>
            <p className="mt-1 text-sm text-ink/60">
              When on, affiliates without a verified W-9 can&apos;t request a payout and see a reminder on their dashboard. Commissions
              keep adding up. Payouts you record or approve yourself are not blocked.
            </p>
          </div>
          {!switching && (
            <button type="button" disabled={busy} className={required ? quietButton : primaryButton} onClick={() => setSwitching(true)}>
              {required ? "Turn off" : "Turn on"}
            </button>
          )}
        </div>
        {switching && (
          <div className="mt-3 rounded-xl bg-page-bg p-4 text-sm text-ink/80">
            <p>
              {required
                ? "Turn it off? Affiliates will be able to request payouts without a W-9."
                : `Turn it on? ${notVerified} affiliate${notVerified === 1 ? "" : "s"} without a verified W-9 won't be able to request a payout.`}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy}
                className={primaryButton}
                onClick={() => send("/api/lumera-ops/w9", "PATCH", { required: !required }, required ? "Requirement turned off." : "Requirement turned on.")}
              >
                Yes, turn {required ? "off" : "on"}
              </button>
              <button type="button" disabled={busy} className={quietButton} onClick={() => setSwitching(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <div className={card}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-semibold text-ink">Affiliates</h2>
          <button
            type="button"
            disabled={busy || toEmail === 0}
            className={`${primaryButton} inline-flex items-center gap-2`}
            onClick={() => setEmailing(true)}
          >
            <Send className="h-4 w-4" aria-hidden /> Email those missing a W-9
          </button>
        </div>
        {emailing && (
          <div className="mb-4 rounded-xl bg-page-bg p-4 text-sm text-ink/80">
            <p>
              Email {toEmail} affiliate{toEmail === 1 ? "" : "s"} with no W-9, or a rejected one, asking them to upload it? Anyone sent
              this in the last 24 hours is skipped.
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} className={primaryButton} onClick={emailMissing}>
                Yes, send
              </button>
              <button type="button" disabled={busy} className={quietButton} onClick={() => setEmailing(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-6 border-b border-line" role="tablist">
          {TABS.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={tab === s}
              onClick={() => setTab(s)}
              className={`-mb-px border-b-2 px-1 pb-2.5 text-sm font-semibold transition ${
                tab === s ? "border-primary text-ink" : "border-transparent text-ink/50 hover:text-ink"
              }`}
            >
              {STATE[s].label} ({count(s)})
            </button>
          ))}
        </div>

        <div className="relative mt-4 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search affiliates by name or email…"
            aria-label="Search affiliates by name or email"
            className="w-full rounded-lg border border-line bg-white py-2.5 pl-9 pr-3 text-sm text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
        </div>

        <ul className="mt-3 divide-y divide-line/60">
          {list.length === 0 && (
            <li className="py-8 text-center text-sm text-ink/50">{needle ? "No affiliates match that search." : "No one here."}</li>
          )}
          {list.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-center gap-3">
                <Avatar name={r.name || r.email} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link href={`/lumera-ops/affiliates/${r.id}`} className="text-sm font-medium text-ink hover:text-primary hover:underline">
                    {r.name || r.email.split("@")[0]}
                  </Link>
                  <p className="break-words text-xs text-ink/50">
                    {r.email}
                    {r.uploaded ? ` · uploaded ${r.uploaded}` : r.state === "verified" ? " · verified on their application" : ""}
                  </p>
                  {r.state === "rejected" && r.rejectReason && <p className="text-xs text-rose-600">{r.rejectReason}</p>}
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATE[r.state].tone}`}>{STATE[r.state].label}</span>
                {r.formId && (
                  <div className="flex flex-wrap gap-2">
                    <a href={`/api/lumera-ops/w9/${r.formId}`} target="_blank" rel="noopener noreferrer" className={quietButton}>
                      <ExternalLink className="h-4 w-4" aria-hidden /> View
                    </a>
                    {r.state !== "rejected" && (
                      <button
                        type="button"
                        disabled={busy}
                        className={quietButton}
                        onClick={() => {
                          setRejecting(r.formId);
                          setReason("");
                        }}
                      >
                        Reject
                      </button>
                    )}
                    {r.state !== "verified" && (
                      <button
                        type="button"
                        disabled={busy}
                        className={primaryButton}
                        onClick={() => send(`/api/lumera-ops/w9/${r.formId}`, "POST", { decision: "verified" }, `W-9 verified for ${r.email}.`)}
                      >
                        Verify
                      </button>
                    )}
                  </div>
                )}
              </div>
              {r.formId && rejecting === r.formId && (
                <form
                  className="mt-3 flex flex-wrap gap-2 rounded-xl bg-page-bg p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(`/api/lumera-ops/w9/${r.formId}`, "POST", { decision: "rejected", reason }, `Rejected. ${r.email} has been told why.`);
                  }}
                >
                  <input
                    required
                    autoFocus
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Why? The rep will see this, e.g. the form isn't signed"
                    aria-label="Reason for rejecting"
                    className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-primary"
                  />
                  <button type="submit" disabled={busy} className={primaryButton}>
                    Reject and email
                  </button>
                  <button type="button" disabled={busy} className={quietButton} onClick={() => setRejecting(null)}>
                    Cancel
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
