"use client";

import { useState } from "react";
import { FileUp, Upload } from "lucide-react";
import { CATEGORIES, type CategoryKey } from "@/lib/email/categories";
import { Dialog, call, input, label, primaryButton, quietButton, type EmailActions } from "./ui";

const ACCEPT = ".html,.htm,.txt,.md,.json";

export default function ImportDialog({ actions, onClose }: { actions: EmailActions; onClose: () => void }) {
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<CategoryKey>("announcements");
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState("");

  async function pick(file: File | undefined) {
    if (!file) return;
    setProblem("");
    if (!/\.(html?|txt|md|json)$/i.test(file.name)) return setProblem("That file type isn't supported. Use .html, .txt, .md or .json.");
    if (file.size > 400_000) return setProblem("That file is too large (400KB max).");
    setFileName(file.name);
    setContent(await file.text());
  }

  const submit = () => {
    setProblem("");
    actions.run(async () => {
      const r = await call("/api/lumera-ops/emails/templates/import", "POST", { content, fileName, name, category });
      onClose();
      const done = `${r.added} template${r.added === 1 ? "" : "s"} imported as ${r.added === 1 ? "a draft" : "drafts"}.`;
      return [done, ...r.warnings].join(" ");
    });
  };

  return (
    <Dialog title="Import templates" onClose={onClose} wide>
      <div className="space-y-4 overflow-y-auto p-5">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pick(e.dataTransfer.files[0]);
          }}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed p-6 text-center ${
            dragging ? "border-primary bg-primary/5" : "border-line"
          }`}
        >
          <FileUp className="h-7 w-7 text-indigo-400" aria-hidden />
          <span className="text-sm font-semibold text-ink">{fileName || "Drop a file here, or click to choose"}</span>
          <span className="text-xs text-ink/50">HTML, text, Markdown or JSON (.html .txt .md .json)</span>
          <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>

        <label className={label}>
          Or paste the code
          <textarea
            className={`${input} min-h-44 font-mono text-xs`}
            value={content}
            spellCheck={false}
            placeholder={"<!doctype html>\n<html>…\n\nor\n\nSubject: Your subject\n# Headline\nYour message"}
            onChange={(e) => {
              setContent(e.target.value);
              // Edited by hand, so what it is gets worked out from the text again.
              setFileName("");
            }}
          />
        </label>

        <div className="grid gap-4 md:grid-cols-2">
          <label className={label}>
            Template name (optional)
            <input className={input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className={label}>
            Category
            <select className={input} value={category} onChange={(e) => setCategory(e.target.value as CategoryKey)}>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <ul className="list-disc space-y-1 pl-5 text-xs text-ink/50">
          <li>HTML is sent as designed. Images need full https:// addresses; scripts and forms are refused.</li>
          <li>{"{first_name}"} and {"{full_name}"} are filled in for each person.</li>
          <li>The mailing address and unsubscribe link are added to the bottom automatically.</li>
        </ul>
        {problem && (
          <p role="alert" className="text-sm text-error">
            {problem}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-line p-4">
        <button type="button" className={quietButton} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primaryButton} disabled={actions.busy || !content.trim()} onClick={submit}>
          <Upload className="h-4 w-4" aria-hidden />
          Import
        </button>
      </div>
    </Dialog>
  );
}
