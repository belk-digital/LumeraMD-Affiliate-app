"use client";

import { useState } from "react";
import { Eye, FlaskConical, Mail, Save } from "lucide-react";
import { contentOf, type Template, type Welcome, type WelcomeKey } from "./types";
import { Fields, call, card, heading, input, label, primaryButton, quietButton, select, type EmailActions } from "./ui";

const WELCOMES: { key: WelcomeKey; title: string; signup: string; approval: string; also: string }[] = [
  {
    key: "welcome_rep",
    title: "Sales reps",
    signup: "When they send the signup form",
    approval: "When you approve them",
    also: "Approved reps already get the system email with their referral link and discount code. This one is sent as well.",
  },
  {
    key: "welcome_customer",
    title: "Customers",
    signup: "When they send the signup form (before paying)",
    approval: "When their membership first becomes active",
    also: "Customers already get the system email about their request and their active membership. This one is sent as well.",
  },
];

export default function WelcomeTab({
  welcome,
  templates,
  actions,
}: {
  welcome: Record<WelcomeKey, Welcome>;
  templates: Template[];
  actions: EmailActions;
}) {
  const [forms, setForms] = useState(welcome);
  const { busy, run } = actions;
  const published = templates.filter((t) => t.status === "published");
  const patch = (key: WelcomeKey, change: Partial<Welcome>) => setForms((f) => ({ ...f, [key]: { ...f[key], ...change } }));

  const save = (key: WelcomeKey) =>
    run(async () => {
      await call(`/api/lumera-ops/emails/welcome/${key}`, "PUT", forms[key]);
      return forms[key].enabled ? "Saved. This welcome email is on." : "Saved. This welcome email is off.";
    });

  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      {WELCOMES.map((w) => {
        const form = forms[w.key];
        return (
          <section key={w.key} className={`${card} space-y-4`}>
            <div>
              <h2 className={heading}>
                <Mail className="h-5 w-5" aria-hidden />
                {w.title}
              </h2>
              <p className="mt-1 text-sm text-ink/60">{w.also} Each person gets it once.</p>
            </div>
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={form.enabled}
                onChange={(e) => patch(w.key, { enabled: e.target.checked })}
              />
              Send this welcome email to new signups
            </label>
            <label className={label}>
              When
              <select
                className={input}
                value={form.sendAt}
                onChange={(e) => patch(w.key, { sendAt: e.target.value === "signup" ? "signup" : "approval" })}
              >
                <option value="approval">{w.approval}</option>
                <option value="signup">{w.signup}</option>
              </select>
            </label>
            {published.length > 0 && (
              <select
                aria-label={`Copy a template into the ${w.title} welcome email`}
                className={`${select} w-full`}
                value=""
                onChange={(e) => {
                  const template = published.find((t) => t.id === e.target.value);
                  if (template) patch(w.key, contentOf(template));
                }}
              >
                <option value="">Copy from a template…</option>
                {published.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            <Fields value={form} onChange={(change) => patch(w.key, change)} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={quietButton} disabled={busy} onClick={() => actions.showPreview(form, false)}>
                <Eye className="h-4 w-4" aria-hidden />
                Preview
              </button>
              <button type="button" className={quietButton} disabled={busy} onClick={() => actions.sendTest(form)}>
                <FlaskConical className="h-4 w-4" aria-hidden />
                Send me a test
              </button>
              <button type="button" className={`${primaryButton} ml-auto`} disabled={busy} onClick={() => save(w.key)}>
                <Save className="h-4 w-4" aria-hidden />
                Save
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
