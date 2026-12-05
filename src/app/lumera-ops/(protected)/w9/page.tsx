import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/admin/requireAdmin";
import { w9Required, w9Statuses } from "@/lib/w9/service";
import W9Client from "./W9Client";

export const dynamic = "force-dynamic";

const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function W9Page() {
  await requireAdminPage();
  const [affiliates, required] = await Promise.all([
    prisma.affiliate.findMany({
      where: { status: "approved" },
      select: { id: true, userEmail: true, displayName: true },
      orderBy: { userEmail: "asc" },
    }),
    w9Required(),
  ]);
  const statuses = await w9Statuses(affiliates.map((a) => a.id));

  return (
    <W9Client
      required={required}
      rows={affiliates.map((a) => {
        const { state, form } = statuses.get(a.id)!;
        return {
          id: a.id,
          name: a.displayName ?? "",
          email: a.userEmail,
          state,
          formId: form?.id ?? null,
          uploaded: form ? fmt(form.uploadedAt) : null,
          rejectReason: form?.rejectReason ?? null,
        };
      })}
    />
  );
}
