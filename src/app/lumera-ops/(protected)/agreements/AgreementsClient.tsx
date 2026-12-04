"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ChartColumn,
  CircleCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Info,
  Layers,
  Mail,
  Search,
  Send,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import Avatar from "@/components/Avatar";

interface Version {
  id: string;
  version: string;
  title: string;
  published: string | null;
  uploaded: string;
  acceptances: number;
}
interface Person {
  id: string;
  email: string;
  name: string;
  when?: string;
}

const MAX_BYTES = 4 * 1024 * 1024;

const input =
  "mt-1.5 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:opacity-50";
const quietButton =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm font-medium text-ink/80 transition hover:bg-page-bg disabled:opacity-50";
const card = "rounded-2xl border border-line bg-white p-5 shadow-sm";
const heading = "flex items-center gap-2.5 font-heading text-lg font-semibold text-ink";

function Stat({ icon: IconFor, tone, label, value, bar }: { icon: LucideIcon; tone: string; label: string; value: string; bar?: number }) {
  return (
    <div className={`${card} flex items-center gap-4`}>
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <IconFor className="h-6 w-6" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-ink/60">{label}</p>
        <div className="flex items-center gap-3">
          <p className="font-heading text-2xl font-bold text-ink">{value}</p>
          {bar !== undefined && (
            <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-page-bg">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${bar}%` }} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AgreementsClient({
  currentId,
  emailed,
  versions,
  pending,
  accepted,
}: {
  currentId: string | null;
  /** Affiliates already emailed about the current version. */
  emailed: number;
  versions: Version[];
  pending: Person[];
  accepted: Person[];
}) {
  const router = useRouter();
  const current = versions.find((v) => v.id === currentId) ?? null;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ bad?: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState<{ id: string; action: "publish" | "delete" } | null>(null);
  const [emailAfter, setEmailAfter] = useState(true);
  const [title, setTitle] = useState(current?.title ?? "");
  const [version, setVersion] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [asDraft, setAsDraft] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState<"pending" | "accepted">("pending");
  const [query, setQuery] = useState("");

  const total = pending.length + accepted.length;
  const rate = total === 0 ? 0 : Math.round((accepted.length / total) * 100);
  const needle = query.trim().toLowerCase();
  const list = (tab === "pending" ? pending : accepted).filter(
    (p) => !needle || p.name.toLowerCase().includes(needle) || p.email.toLowerCase().includes(needle),
  );

  async function call(url: string, init: RequestInit) {
    const res = await fetch(url, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Something went wrong");
    return data;
  }

  /** Runs one admin action, showing what happened. */
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setNotice(null);
    setConfirming(null);
    try {
      setNotice({ text: await action() });
    } catch (err) {
      setNotice({ bad: true, text: err instanceof Error ? err.message : "Something went wrong" });
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  /** Sends batch after batch until nobody is left to email. */
  async function emailPending() {
    let sent = 0;
    let failed = 0;
    for (;;) {
      const r = await call("/api/lumera-ops/agreements/notify", { method: "POST" });
      sent += r.sent;
      failed += r.failed;
      setNotice({ text: `Emailing… ${sent} sent so far.` });
      if (r.remaining === 0 || r.sent + r.failed === 0) break;
    }
    if (failed) return `${sent} emailed, ${failed} failed. See Email logs.`;
    return sent === 0
      ? "Nobody to email: everyone pending was already emailed in the last 24 hours."
      : `${sent} affiliate${sent === 1 ? "" : "s"} emailed.`;
  }

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".pdf")) return setNotice({ bad: true, text: "The document must be a PDF." });
    if (f.size > MAX_BYTES) return setNotice({ bad: true, text: "That PDF is too large (4MB max)." });
    setNotice(null);
    setFile(f);
  }

  /**
   * The upload always arrives as a draft. Unless "Upload as draft" is ticked we then ask to publish,
   * because publishing can't be undone and holds every affiliate until they accept.
   */
  function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setNotice({ bad: true, text: "Choose a PDF to upload." });
    const body = new FormData();
    body.append("title", title);
    body.append("version", version);
    body.append("file", file);
    run(async () => {
      const { id } = await call("/api/lumera-ops/agreements", { method: "POST", body });
      setVersion("");
      setFile(null);
      if (asDraft) return "Saved as a draft. Publish it when you're ready.";
      setConfirming({ id, action: "publish" });
      return "Uploaded. Confirm under Versions to publish it.";
    });
  }

  function publish(id: string) {
    run(async () => {
      await call(`/api/lumera-ops/agreements/${id}`, { method: "POST" });
      return emailAfter ? `Published. ${await emailPending()}` : "Published. No emails were sent.";
    });
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="font-heading text-3xl font-bold text-ink">Agreement Management</h1>
          <p className="mt-1.5 text-sm font-medium text-ink/60">
            The document sales reps accept when they sign up. Publishing a new version asks every affiliate to accept it again before they
            can open their dashboard. Commissions already earned are not affected.
          </p>
        </div>
        {emailed > 0 && (
          <span className="inline-flex items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink/80">
            <Mail className="h-4 w-4" aria-hidden />
            {emailed} affiliate{emailed === 1 ? "" : "s"} emailed
          </span>
        )}
      </div>

      {notice && (
        <p
          role="status"
          className={`rounded-lg px-4 py-3 text-sm ${notice.bad ? "bg-error/10 text-error" : "bg-primary-light text-primary"}`}
        >
          {notice.text}
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat icon={FileText} tone="bg-primary-light text-primary" label="Total Affiliates" value={current ? String(total) : "–"} />
        <Stat icon={CircleCheck} tone="bg-emerald-50 text-emerald-600" label="Accepted" value={current ? String(accepted.length) : "–"} />
        <Stat icon={Clock} tone="bg-amber-50 text-amber-600" label="Pending" value={current ? String(pending.length) : "–"} />
        <Stat icon={ChartColumn} tone="bg-violet-50 text-violet-600" label="Acceptance Rate" value={current ? `${rate}%` : "–"} bar={rate} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <form onSubmit={upload} className={`${card} space-y-4`}>
          <h2 className={heading}>
            <Upload className="h-5 w-5" aria-hidden /> Upload a New Version
          </h2>
          <div className="grid gap-4 sm:grid-cols-[3fr_2fr]">
            <label className="text-sm font-medium text-ink">
              Title
              <input required maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="LumeraMD Compensation Program" className={input} />
            </label>
            <label className="text-sm font-medium text-ink">
              Version
              <input required maxLength={30} value={version} onChange={(e) => setVersion(e.target.value)} placeholder="2.1" className={input} />
            </label>
          </div>
          <div>
            <p className="text-sm font-medium text-ink">
              PDF File <span className="font-normal text-ink/50">(4MB max)</span>
            </p>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pickFile(e.dataTransfer.files[0]);
              }}
              className={`mt-1.5 flex cursor-pointer items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-5 text-center transition focus-within:ring-2 focus-within:ring-primary/30 ${
                dragging ? "border-primary bg-primary-light" : "border-primary/30 bg-page-bg hover:bg-primary-light/60"
              }`}
            >
              <FileText className="h-6 w-6 shrink-0 text-primary/70" aria-hidden />
              <span className="min-w-0">
                <span className="block break-words text-sm text-ink/80">
                  {file ? file.name : <>Drag and drop your PDF here, or <span className="font-semibold text-primary">click to browse</span></>}
                </span>
                <span className="block text-xs text-ink/50">
                  {file ? "Click or drop another file to replace it" : "PDF only · Max size: 4 MB"}
                </span>
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(e) => {
                  pickFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-ink/80">
              <input type="checkbox" checked={asDraft} onChange={(e) => setAsDraft(e.target.checked)} className="h-4 w-4 accent-primary" />
              Upload as draft
              <span title="A draft is only visible to admins until you publish it.">
                <Info className="h-4 w-4 text-ink/40" aria-label="A draft is only visible to admins until you publish it." />
              </span>
            </label>
            <button type="submit" disabled={busy} className={primaryButton}>
              <Upload className="h-4 w-4" aria-hidden /> {busy ? "Working…" : "Upload Version"}
            </button>
          </div>
        </form>

        <div className="space-y-4">
          <div className={card}>
            <h2 className={heading}>
              <Layers className="h-5 w-5" aria-hidden /> Versions
            </h2>
            {versions.length === 0 && (
              <p className="mt-3 text-sm text-ink/60">Nothing uploaded yet. Signup and sign-in work as before until you publish one.</p>
            )}
            <ul className="mt-3 max-h-80 space-y-3 overflow-y-auto">
              {versions.map((v) => (
                <li key={v.id} className="rounded-xl border border-line p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-rose-50 text-rose-600" aria-hidden>
                      <FileText className="h-4 w-4" />
                      <span className="text-[9px] font-bold">PDF</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">
                        {v.title} · version {v.version}
                        {v.id === currentId && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">Current</span>}
                        {!v.published && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">Draft</span>}
                      </p>
                      <p className="mt-0.5 text-xs text-ink/50">
                        {v.published
                          ? `Published ${v.published} · ${v.acceptances} acceptance${v.acceptances === 1 ? "" : "s"}`
                          : `Uploaded ${v.uploaded}`}
                      </p>
                    </div>
                    <a href={`/api/agreements/${v.id}/file`} target="_blank" rel="noopener noreferrer" className={quietButton}>
                      <ExternalLink className="h-4 w-4" aria-hidden /> View
                    </a>
                  </div>
                  {!v.published && confirming?.id !== v.id && (
                    <div className="mt-3 flex justify-end gap-2">
                      <button type="button" disabled={busy} className={quietButton} onClick={() => setConfirming({ id: v.id, action: "delete" })}>
                        Delete
                      </button>
                      <button type="button" disabled={busy} className={primaryButton} onClick={() => setConfirming({ id: v.id, action: "publish" })}>
                        Publish
                      </button>
                    </div>
                  )}
                  {confirming?.id === v.id && (
                    <div className="mt-3 space-y-3 rounded-xl bg-page-bg p-4 text-sm text-ink/80">
                      {confirming.action === "publish" ? (
                        <>
                          <p>
                            Publish version {v.version}? New signups will see it, and every affiliate must accept it before using their
                            dashboard again. A published version can&apos;t be edited or deleted.
                          </p>
                          <label className="flex items-center gap-2">
                            <input type="checkbox" checked={emailAfter} onChange={(e) => setEmailAfter(e.target.checked)} className="h-4 w-4 accent-primary" />
                            Email affiliates now to let them know
                          </label>
                        </>
                      ) : (
                        <p>Delete this draft?</p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          className={primaryButton}
                          onClick={() =>
                            confirming.action === "publish"
                              ? publish(v.id)
                              : run(async () => {
                                  await call(`/api/lumera-ops/agreements/${v.id}`, { method: "DELETE" });
                                  return "Draft deleted.";
                                })
                          }
                        >
                          {confirming.action === "publish" ? "Yes, publish" : "Yes, delete"}
                        </button>
                        <button type="button" disabled={busy} className={quietButton} onClick={() => setConfirming(null)}>
                          {confirming.action === "publish" ? "Not yet" : "Cancel"}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <p className="flex items-start gap-3 rounded-2xl bg-primary-light px-5 py-4 text-sm text-ink/80">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
            Publishing a new version will require all affiliates to accept it again before they can open their dashboard.
          </p>
        </div>
      </div>

      {current && (
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={heading}>
              <Users className="h-5 w-5" aria-hidden /> Who has accepted version {current.version}
            </h2>
            <div className="flex flex-wrap gap-2">
              <a href="/api/lumera-ops/agreements/export" download className={quietButton}>
                <Download className="h-4 w-4" aria-hidden /> Export all records (CSV)
              </a>
              <button type="button" disabled={busy || pending.length === 0} className={primaryButton} onClick={() => run(emailPending)}>
                <Send className="h-4 w-4" aria-hidden /> Email those pending
              </button>
            </div>
          </div>

          <div className="mt-4 flex gap-6 border-b border-line" role="tablist">
            {(
              [
                ["pending", `Pending (${pending.length})`],
                ["accepted", `Accepted (${accepted.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`-mb-px border-b-2 px-1 pb-2.5 text-sm font-semibold transition ${
                  tab === key ? "border-primary text-ink" : "border-transparent text-ink/50 hover:text-ink"
                }`}
              >
                {label}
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

          <div className="mt-4 max-h-[28rem] overflow-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="sticky top-0 bg-page-bg text-xs font-medium text-ink/60">
                <tr>
                  <th className="px-4 py-2.5">Affiliate</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {list.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-ink/50">
                      {needle ? "No affiliates match that search." : "No one here."}
                    </td>
                  </tr>
                )}
                {list.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-3 font-medium text-ink">
                        <Avatar name={p.name || p.email} size="sm" />
                        {p.name || p.email.split("@")[0]}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-ink/70">{p.email}</td>
                    <td className="px-4 py-2.5">
                      {p.when ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                            <CircleCheck className="h-3.5 w-3.5" aria-hidden /> Accepted
                          </span>
                          <span className="mt-0.5 block text-xs text-ink/50">{p.when}</span>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                          <Clock className="h-3.5 w-3.5" aria-hidden /> Pending
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <Link href={`/lumera-ops/affiliates/${p.id}`} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                        View Profile <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
