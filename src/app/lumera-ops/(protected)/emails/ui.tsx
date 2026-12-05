"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bold, Italic, Link2, List, ListOrdered, Quote, Underline, X, type LucideIcon } from "lucide-react";
import type { ToastMessage } from "@/components/Toast";
import { THEMES } from "@/lib/email/themes";
import type { Content } from "./types";

export const input =
  "mt-1.5 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-normal text-ink outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";
export const select = "rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-primary";
export const label = "block text-sm font-semibold text-ink/80";
export const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:opacity-50";
export const quietButton =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm font-medium text-ink/80 transition hover:bg-page-bg disabled:opacity-50";
export const card = "rounded-2xl border border-line bg-white p-5 shadow-sm";
export const heading = "flex items-center gap-2.5 font-heading text-lg font-semibold text-ink";

export const Required = () => (
  <span className="text-error" aria-hidden>
    {" "}
    *
  </span>
);

export function Stat({ icon: Icon, tone, label: text, value }: { icon: LucideIcon; tone: string; label: string; value: number }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4 shadow-sm">
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink/60">{text}</p>
        <p className="font-heading text-2xl font-bold text-ink">{value}</p>
      </div>
    </div>
  );
}

export async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong");
  return data;
}

/** The busy state, toast message and preview that every tab shares. */
export function useEmailActions() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<ToastMessage | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  /** Runs one admin action, showing what happened. Resolves to whether it worked. */
  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setNotice(null);
    try {
      const text = await action();
      if (text) setNotice({ text });
      return true;
    } catch (err) {
      setNotice({ bad: true, text: err instanceof Error ? err.message : "Something went wrong" });
      return false;
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  const showPreview = (content: Content, bulk: boolean) =>
    run(async () => {
      setPreview((await call("/api/lumera-ops/emails/preview", "POST", { ...content, bulk })).html);
      return null;
    });

  const sendTest = (content: Content) =>
    run(async () => {
      const r = await call("/api/lumera-ops/emails/test", "POST", content);
      return r.logged ? `No email provider is set up here, so the test to ${r.to} was only logged.` : `Test sent to ${r.to}.`;
    });

  return { busy, notice, setNotice, preview, setPreview, run, showPreview, sendTest, refresh: () => router.refresh() };
}

export type EmailActions = ReturnType<typeof useEmailActions>;

export function Dialog({
  title,
  onClose,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus(), []);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-40 flex items-center justify-center bg-ink/40 p-4"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-xl ${wide ? "max-w-3xl" : "max-w-2xl"}`}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <p className="font-heading text-base font-semibold text-ink">{title}</p>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            className="rounded-md p-1 text-ink/50 hover:bg-page-bg hover:text-ink"
            onClick={onClose}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const TOOLS = [
  { name: "Bold", icon: Bold },
  { name: "Italic", icon: Italic },
  { name: "Underline", icon: Underline },
  { name: "Link", icon: Link2 },
  { name: "Bulleted list", icon: List },
  { name: "Numbered list", icon: ListOrdered },
  { name: "Quote", icon: Quote },
] as const;

type Tool = (typeof TOOLS)[number]["name"];

/** A message box whose toolbar types the simple marks the email understands. */
function MessageBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);

  /** Replaces part of the text and selects what the admin should type over next. */
  function replace(start: number, end: number, text: string, from: number, to: number) {
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(start + from, start + to);
    });
  }

  const selection = () => ({ start: box.current!.selectionStart, end: box.current!.selectionEnd });

  function wrap(before: string, after: string, placeholder: string) {
    const { start, end } = selection();
    const chosen = value.slice(start, end) || placeholder;
    replace(start, end, before + chosen + after, before.length, before.length + chosen.length);
  }

  /** Puts a mark at the start of every selected line. */
  function lines(mark: (i: number) => string) {
    const picked = selection();
    const start = value.slice(0, picked.start).lastIndexOf("\n") + 1;
    const next = value.indexOf("\n", picked.end);
    const end = next === -1 ? value.length : next;
    const text = value
      .slice(start, end)
      .split("\n")
      .map((line, i) => mark(i) + line)
      .join("\n");
    replace(start, end, text, text.length, text.length);
  }

  function link() {
    const { start, end } = selection();
    const words = value.slice(start, end) || "link text";
    const text = `[${words}](https://)`;
    replace(start, end, text, words.length + 3, text.length - 1);
  }

  function insert(text: string) {
    const { start, end } = selection();
    replace(start, end, text, text.length, text.length);
  }

  function apply(tool: Tool) {
    if (tool === "Bold") wrap("**", "**", "bold text");
    else if (tool === "Italic") wrap("*", "*", "italic text");
    else if (tool === "Underline") wrap("__", "__", "underlined text");
    else if (tool === "Link") link();
    else if (tool === "Bulleted list") lines(() => "- ");
    else if (tool === "Numbered list") lines((i) => `${i + 1}. `);
    else lines(() => "> ");
  }

  return (
    <div className="mt-1.5 overflow-hidden rounded-lg border border-line transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-line bg-page-bg/60 px-2 py-1.5">
        {TOOLS.map(({ name, icon: Icon }) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            onClick={() => apply(name)}
            className="rounded-md p-1.5 text-ink/70 transition hover:bg-white hover:text-ink"
          >
            <Icon className="h-4 w-4" aria-hidden />
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        {["{first_name}", "{full_name}"].map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => insert(v)}
            className="rounded-md border border-line bg-white px-2 py-1 font-mono text-xs text-ink/70 hover:text-ink"
          >
            {v}
          </button>
        ))}
      </div>
      <textarea
        ref={box}
        aria-label="Message"
        className="block min-h-44 w-full resize-y bg-white px-3.5 py-2.5 text-sm text-ink outline-none"
        value={value}
        maxLength={5000}
        placeholder={"Write your message here…\n\nLeave a blank line between paragraphs."}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** An imported design: its subject and its code. */
function HtmlFields({ value, onChange }: { value: Content; onChange: (patch: Partial<Content>) => void }) {
  return (
    <>
      <label className={label}>
        Subject
        <Required />
        <input className={input} value={value.subject} maxLength={150} onChange={(e) => onChange({ subject: e.target.value })} />
      </label>
      <label className={label}>
        HTML code
        <Required />
        <textarea
          className={`${input} min-h-64 font-mono text-xs`}
          value={value.html ?? ""}
          spellCheck={false}
          onChange={(e) => onChange({ html: e.target.value })}
        />
        <span className="mt-1 block text-xs font-normal text-ink/50">
          Sent as designed. {"{first_name}"} and {"{full_name}"} are filled in, and the footer the law asks for is added. Use Preview to
          check it.
        </span>
      </label>
      <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => onChange({ html: null })}>
        Discard this design and write a simple message instead
      </button>
    </>
  );
}

/** The fields shared by bulk emails, welcome emails and templates. */
export function Fields({ value, onChange }: { value: Content; onChange: (patch: Partial<Content>) => void }) {
  if (value.html != null) return <HtmlFields value={value} onChange={onChange} />;
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <label className={label}>
          Subject
          <Required />
          <input
            className={input}
            value={value.subject}
            maxLength={150}
            placeholder="Enter email subject…"
            onChange={(e) => onChange({ subject: e.target.value })}
          />
        </label>
        <label className={label}>
          Headline
          <input
            className={input}
            value={value.heading}
            maxLength={120}
            placeholder="Optional. The subject is used if empty"
            onChange={(e) => onChange({ heading: e.target.value })}
          />
        </label>
      </div>

      <div>
        <p className={label}>
          Message
          <Required />
        </p>
        <MessageBox value={value.body} onChange={(body) => onChange({ body })} />
        <p className="mt-1 text-xs text-ink/50">
          {"{first_name}"} and {"{full_name}"} are filled in for each person.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className={label}>
          Button text (optional)
          <input
            className={input}
            value={value.buttonLabel ?? ""}
            maxLength={40}
            placeholder="e.g. View Agreement"
            onChange={(e) => onChange({ buttonLabel: e.target.value })}
          />
        </label>
        <label className={label}>
          Button link
          <input
            className={input}
            value={value.buttonUrl ?? ""}
            placeholder="https://…"
            onChange={(e) => onChange({ buttonUrl: e.target.value })}
          />
        </label>
      </div>

      <fieldset>
        <legend className={label}>Banner colour</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {THEMES.map((t) => {
            const chosen = (value.theme ?? "indigo") === t.key;
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={chosen}
                onClick={() => onChange({ theme: t.key })}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                  chosen ? "border-primary font-semibold text-ink ring-2 ring-primary/15" : "border-line text-ink/70"
                }`}
              >
                <span className="h-4 w-4 rounded-full border border-ink/15" style={{ background: t.background }} aria-hidden />
                {t.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}
