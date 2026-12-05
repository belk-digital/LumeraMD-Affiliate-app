"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BLANK_W9_URL, MAX_W9_BYTES, W9_ACCEPT, type W9State } from "@/lib/w9/rules";

const BADGE: Record<W9State, { label: string; tone: string }> = {
  missing: { label: "Not uploaded", tone: "bg-amber-50 text-amber-700" },
  pending: { label: "Waiting for review", tone: "bg-sky-50 text-sky-700" },
  verified: { label: "Verified", tone: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Needs a new copy", tone: "bg-rose-50 text-rose-700" },
};

/** The affiliate's W-9 on their settings page: where it stands, the blank form and the upload. */
export default function W9Card({
  state,
  fileName,
  rejectReason,
  required,
}: {
  state: W9State;
  fileName: string | null;
  rejectReason: string | null;
  /** True when payouts wait for a verified W-9. */
  required: boolean;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!file) return setError("Choose your signed W-9 first.");
    if (file.size > MAX_W9_BYTES) return setError("That W-9 file is too large (4MB max).");
    setError(null);
    setSaving(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/affiliates/w9", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Something went wrong");
      form.reset();
      setFile(null);
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="w9" className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-base font-semibold text-ink">Form W-9</h2>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${BADGE[state].tone}`}>{BADGE[state].label}</span>
      </div>
      <p className="mt-1 text-sm text-ink/60">
        We need a signed W-9 to report your payouts for tax.
        {required && state !== "verified" ? " Payouts open once it's verified." : ""}
      </p>
      {state === "rejected" && rejectReason && (
        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{rejectReason}</p>
      )}
      {fileName && <p className="mt-2 break-words text-xs text-ink/50">Last upload: {fileName}</p>}
      {state !== "verified" && (
        <form onSubmit={upload} className="mt-3 space-y-3">
          <a href={BLANK_W9_URL} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary hover:underline">
            Get the blank W-9 (IRS)
          </a>
          <input
            type="file"
            accept={W9_ACCEPT}
            aria-label="Signed W-9 file"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-ink/70 file:mr-3 file:rounded-lg file:border file:border-line file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium"
          />
          <p className="text-xs text-ink/50">PDF, PNG or JPG, up to 4MB.</p>
          {error && <p className="rounded-lg bg-error/10 px-3 py-2 text-sm text-error">{error}</p>}
          <button
            type="submit"
            disabled={saving || !file}
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:opacity-50"
          >
            {saving ? "Uploading…" : "Upload W-9"}
          </button>
        </form>
      )}
    </section>
  );
}
