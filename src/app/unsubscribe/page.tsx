import type { Metadata } from "next";
import { emailFromLink, isOptedOut } from "@/lib/email/unsubscribe";

export const metadata: Metadata = { title: "Email preferences", robots: { index: false } };

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = await searchParams;
  const e = typeof query.e === "string" ? query.e : "";
  const t = typeof query.t === "string" ? query.t : "";
  const email = emailFromLink(e, t);
  const out = email ? await isOptedOut(email) : false;

  return (
    <main className="flex min-h-screen items-center justify-center bg-page-bg p-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white p-7 text-center shadow-sm">
        {!email ? (
          <>
            <h1 className="font-heading text-xl font-bold text-ink">This link isn&apos;t valid</h1>
            <p className="mt-2 text-sm text-ink/60">Use the unsubscribe link at the bottom of the email, or reply to it and ask us.</p>
          </>
        ) : (
          <>
            <h1 className="font-heading text-xl font-bold text-ink">{out ? "You're unsubscribed" : "Unsubscribe?"}</h1>
            <p className="mt-2 break-words text-sm text-ink/60">
              {out
                ? `${email} won't get our announcement emails any more.`
                : `Stop announcement emails to ${email}.`}{" "}
              Emails about your account, such as sign in links and payments, still arrive.
            </p>
            <form method="post" action={`/api/unsubscribe?e=${encodeURIComponent(e)}&t=${encodeURIComponent(t)}`} className="mt-5">
              <input type="hidden" name="from" value="page" />
              <input type="hidden" name="action" value={out ? "resubscribe" : "unsubscribe"} />
              <button
                type="submit"
                className={
                  out
                    ? "rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink/80 transition hover:bg-page-bg"
                    : "rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark"
                }
              >
                {out ? "Subscribe again" : "Unsubscribe"}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
