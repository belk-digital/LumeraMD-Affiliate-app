"use client";

import { useState } from "react";
import { Eye, Save } from "lucide-react";
import { CATEGORIES } from "@/lib/email/categories";
import { EMPTY, type Template } from "./types";
import { Dialog, Fields, Required, call, input, label, primaryButton, quietButton, type EmailActions } from "./ui";

type Form = Omit<Template, "id" | "updated">;

export default function TemplateEditor({
  template,
  actions,
  onClose,
}: {
  /** Null creates a new one. */
  template: Template | null;
  actions: EmailActions;
  onClose: () => void;
}) {
  const [form, setForm] = useState<Form>(template ?? { ...EMPTY, name: "", category: "announcements", status: "draft" });
  const patch = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));

  const save = async () => {
    const saved = await actions.run(async () => {
      if (template) await call(`/api/lumera-ops/emails/templates/${template.id}`, "PUT", form);
      else await call("/api/lumera-ops/emails/templates", "POST", form);
      return "Template saved.";
    });
    if (saved) onClose();
  };

  return (
    <Dialog title={template ? "Edit template" : "Create template"} onClose={onClose} wide>
      <div className="space-y-4 overflow-y-auto p-5">
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <label className={label}>
            Template name
            <Required />
            <input className={input} value={form.name} maxLength={80} onChange={(e) => patch({ name: e.target.value })} />
          </label>
          <label className={label}>
            Category
            <select className={input} value={form.category} onChange={(e) => patch({ category: e.target.value as Form["category"] })}>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Status
            <select className={input} value={form.status} onChange={(e) => patch({ status: e.target.value as Form["status"] })}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </div>
        <p className="text-xs text-ink/50">
          Published templates can be picked when you write an email. A template never sends by itself and doesn&apos;t change the system
          emails.
        </p>
        <Fields value={form} onChange={patch} />
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line p-4">
        <button type="button" className={quietButton} disabled={actions.busy} onClick={() => actions.showPreview(form, true)}>
          <Eye className="h-4 w-4" aria-hidden />
          Preview
        </button>
        <button type="button" className={`${quietButton} ml-auto`} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primaryButton} disabled={actions.busy} onClick={save}>
          <Save className="h-4 w-4" aria-hidden />
          Save template
        </button>
      </div>
    </Dialog>
  );
}
