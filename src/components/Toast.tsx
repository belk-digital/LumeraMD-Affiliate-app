import { CircleAlert, Info, X } from "lucide-react";

export interface ToastMessage {
  text: string;
  bad?: boolean;
}

/** A message popping up bottom right that stays until closed. The live region is always there so it's announced. */
export default function Toast({ notice, onClose }: { notice: ToastMessage | null; onClose: () => void }) {
  return (
    <div role="status" className="pointer-events-none fixed bottom-4 right-4 z-50 w-[calc(100%-2rem)] max-w-sm">
      {notice && (
        <div
          className={`animate-fade-up pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-4 shadow-lg ${
            notice.bad ? "border-error/30" : "border-line"
          }`}
        >
          {notice.bad ? (
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden />
          ) : (
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          )}
          <p className={`min-w-0 flex-1 text-sm ${notice.bad ? "text-error" : "text-ink"}`}>{notice.text}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message"
            className="-m-1 shrink-0 rounded-md p-1 text-ink/40 transition hover:bg-page-bg hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
