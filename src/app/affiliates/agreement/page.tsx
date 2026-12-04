import Link from "next/link";
import { redirect } from "next/navigation";
import AgreementViewer from "@/components/AgreementViewer";
import { getAffiliateSession, getInactiveAffiliate } from "@/lib/affiliates/session";
import { acceptanceFor, currentAgreement } from "@/lib/agreements/service";
import AcceptForm from "./AcceptForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agreement · LumeraMD" };

/** Where a signed-in affiliate reads, downloads and accepts the current agreement. */
export default async function AgreementPage() {
  const session = await getAffiliateSession();
  if (!session) redirect((await getInactiveAffiliate()) ? "/affiliates/suspended" : "/login");

  const dashboard = `/affiliates/dashboard/${session.affiliateId}`;
  const agreement = await currentAgreement();
  if (!agreement) redirect(dashboard);
  const accepted = await acceptanceFor(agreement.id, session.affiliateId);

  return (
    <main className="min-h-screen bg-page-bg px-4 py-8 md:py-12">
      <div className="mx-auto w-full max-w-3xl space-y-5">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-ink">
            {accepted ? "Your agreement" : "Please review and accept"}
          </h1>
          <p className="mt-1 text-sm text-ink/60">
            {accepted
              ? `You accepted this version on ${accepted.acceptedAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}.`
              : "Open and read the document. You'll be able to open your dashboard once you've accepted it."}
          </p>
        </div>

        <AgreementViewer id={agreement.id} title={agreement.title} version={agreement.version} />

        {accepted ? (
          <Link href={dashboard} className="inline-block text-sm font-semibold text-primary hover:underline">
            Back to dashboard
          </Link>
        ) : (
          <AcceptForm agreementId={agreement.id} title={agreement.title} />
        )}
      </div>
    </main>
  );
}
