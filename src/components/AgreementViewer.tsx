"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import Icon from "@/components/Icon";
import PdfPages, { type PdfState } from "@/components/PdfPages";

interface Props {
  id: string;
  title: string;
  version: string;
  /** Lets a form open the panel itself; leave out and the card looks after it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Given while signing up: the panel then offers "Agree and continue" instead of just closing. */
  onAgree?: () => void;
}

/** The agreement as a card: it is read in a panel over the page (so nothing typed is lost) or downloaded. */
export default function AgreementViewer({ id, title, version, open, onOpenChange, onAgree }: Props) {
  const [ownOpen, setOwnOpen] = useState(false);
  const isOpen = open ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const src = `/api/agreements/${id}/file`;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white px-4 py-3.5">
      <Icon name="document" className="h-5 w-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm font-medium text-ink">
        {title} <span className="font-normal text-ink/50">· version {version}</span>
      </p>
      <div className="flex gap-4 text-sm font-semibold text-primary">
        <button type="button" className="hover:underline" onClick={() => setOpen(true)}>
          Read
        </button>
        <a href={`${src}?download=1`} className="hover:underline">
          Download
        </a>
      </div>
      {isOpen && <AgreementPanel src={src} title={title} version={version} onClose={() => setOpen(false)} onAgree={onAgree} />}
    </div>
  );
}

function AgreementPanel({
  src,
  title,
  version,
  onClose,
  onAgree,
}: {
  src: string;
  title: string;
  version: string;
  onClose: () => void;
  onAgree?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<PdfState>("loading");

  useEffect(() => {
    // A modal dialog keeps the keyboard inside it and closes on Escape.
    const el = dialog.current!;
    if (!el.open) el.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto h-[92dvh] max-h-none w-[calc(100%-1.5rem)] max-w-3xl overflow-hidden rounded-2xl bg-white p-0 shadow-xl backdrop:bg-ink/50"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-heading text-base font-semibold text-ink">{title}</h2>
            <p className="text-xs text-ink/50">Version {version}</p>
          </div>
          <a href={`${src}?download=1`} className="text-sm font-semibold text-primary hover:underline">
            Download
          </a>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-md p-1 text-ink/50 hover:bg-page-bg hover:text-ink">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-page-bg p-3 sm:p-5" tabIndex={0}>
          {state === "loading" && <p className="py-10 text-center text-sm text-ink/50">Loading the document…</p>}
          {state === "failed" && (
            <p role="alert" className="py-10 text-center text-sm text-error">
              The document couldn&apos;t be shown here. Use Download and read it before you agree.
            </p>
          )}
          <PdfPages src={src} onState={setState} />
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-line px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-ink/80 transition hover:bg-page-bg"
          >
            {onAgree ? "Cancel" : "Close"}
          </button>
          {onAgree && (
            <button
              type="button"
              disabled={state === "loading"}
              onClick={() => {
                onAgree();
                onClose();
              }}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:opacity-50"
            >
              Agree and continue
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
