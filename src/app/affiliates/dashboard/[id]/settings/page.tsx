import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { currentAgreement } from "@/lib/agreements/service";
import W9Card from "@/components/W9Card";
import { w9Required, w9StatusFor } from "@/lib/w9/service";
import DashboardShell from "../DashboardShell";
import { hasMembership } from "@/lib/customers/crossLinks";
import SettingsForm from "./SettingsForm";
import { requireAffiliateAccess } from "@/lib/affiliates/access";
import { canSeeTeam } from "@/lib/affiliates/team";

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireAffiliateAccess(id);

  const affiliate = await prisma.affiliate.findUnique({ where: { id } });
  if (!affiliate) notFound();

  const agreement = await currentAgreement();
  const [w9, w9IsRequired] = await Promise.all([w9StatusFor(id), w9Required()]);
  const appBaseUrl = process.env.APP_BASE_URL ?? "";
  const referralLink = `${appBaseUrl}/ref/${affiliate.referralSlug}`;

  const destination =
    affiliate.payoutDetails &&
    typeof affiliate.payoutDetails === "object" &&
    "destination" in affiliate.payoutDetails
      ? String((affiliate.payoutDetails as { destination: unknown }).destination ?? "")
      : "";

  return (
    <DashboardShell
      affiliateId={affiliate.id}
      affiliateEmail={affiliate.userEmail}
      displayName={affiliate.displayName}
      referralLink={referralLink}
      discountCode={affiliate.shopifyDiscountCode}
      showTeam={await canSeeTeam(affiliate)}
      hasMembership={await hasMembership(affiliate.userEmail)}
    >
      <div className="px-4 sm:px-6 py-6 space-y-6 max-w-2xl">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-ink">
            Settings
          </h1>
          <p className="mt-1 text-sm text-ink/60">
            Manage your profile, payout details and notifications.
          </p>
        </div>

        <SettingsForm
          email={affiliate.userEmail}
          initial={{
            displayName: affiliate.displayName ?? "",
            payoutMethod: affiliate.payoutMethod ?? "",
            payoutDestination: destination,
            emailNotifications: affiliate.emailNotifications,
            referralSlug: affiliate.referralSlug,
            shopifyDiscountCode: affiliate.shopifyDiscountCode ?? "",
          }}
        />

        <W9Card
          state={w9.state}
          fileName={w9.form?.fileName ?? null}
          rejectReason={w9.form?.rejectReason ?? null}
          required={w9IsRequired}
        />

        {agreement && (
          <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
            <h2 className="font-heading text-base font-semibold text-ink">Agreement</h2>
            <p className="mt-1 text-sm text-ink/60">
              {agreement.title}, version {agreement.version}
            </p>
            <div className="mt-3 flex gap-4 text-sm font-semibold text-primary">
              <Link href="/affiliates/agreement" className="hover:underline">
                View
              </Link>
              <a href={`/api/agreements/${agreement.id}/file?download=1`} className="hover:underline">
                Download
              </a>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
