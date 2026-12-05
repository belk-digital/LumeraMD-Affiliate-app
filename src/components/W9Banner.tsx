import Link from "next/link";
import { w9Required, w9StatusFor } from "@/lib/w9/service";

/** A reminder on the dashboard, only while payouts are actually waiting on the W-9. */
export default async function W9Banner({ affiliateId }: { affiliateId: string }) {
  if (!(await w9Required())) return null;
  const { state } = await w9StatusFor(affiliateId);
  if (state === "verified") return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
      <p>
        {state === "pending"
          ? "We're reviewing your W-9. Payouts open once it's verified."
          : state === "rejected"
            ? "We couldn't accept your W-9. Please upload a new copy to receive payouts."
            : "Upload your signed W-9 to receive payouts."}
      </p>
      {state !== "pending" && (
        <Link href={`/affiliates/dashboard/${affiliateId}/settings#w9`} className="font-semibold underline">
          Upload W-9
        </Link>
      )}
    </div>
  );
}
