"use client";

import { useState } from "react";

export default function AcceptForm({ agreementId, title }: { agreementId: string; title: string }) {
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/affiliates/agreement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agreementId, agree: agreed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        setSaving(false);
        return;
      }
      // A full load, so the dashboard is rendered fresh with the acceptance recorded.
      window.location.assign(data.next);
    } catch {
      setError("Couldn't reach the server. Please try again.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="flex items-start gap-2.5 text-sm text-ink/80">
        <input
          type="checkbox"
          required
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-line accent-primary"
        />
        <span>I have read and agree to the {title}.</span>
      </label>
      {error && <p className="rounded-lg bg-error/10 px-3 py-2 text-sm text-error">{error}</p>}
      <button
        type="submit"
        disabled={saving || !agreed}
        className="w-full rounded-xl bg-primary px-4 py-3 text-base font-medium text-white shadow-md transition hover:bg-primary-dark disabled:opacity-50"
      >
        {saving ? "Saving…" : "Accept and continue"}
      </button>
    </form>
  );
}
