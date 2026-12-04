import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/admin/requireAdmin";
import { acceptanceStatus, currentAgreement } from "@/lib/agreements/service";
import { emailedCount } from "@/lib/agreements/notify";
import AgreementsClient from "./AgreementsClient";

export const dynamic = "force-dynamic";

const fmt = (d: Date) =>
  d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" }) + " UTC";

export default async function AgreementsPage() {
  await requireAdminPage();
  const [rows, current] = await Promise.all([
    prisma.agreement.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { acceptances: true } } } }),
    currentAgreement(),
  ]);
  const status = current ? await acceptanceStatus(current.id) : null;
  const emailed = current ? await emailedCount(current) : 0;
  const person = (a: { id: string; userEmail: string; displayName: string | null }) => ({
    id: a.id,
    email: a.userEmail,
    name: a.displayName ?? "",
  });

  return (
    <AgreementsClient
      currentId={current?.id ?? null}
      emailed={emailed}
      versions={rows.map((a) => ({
        id: a.id,
        version: a.version,
        title: a.title,
        published: a.publishedAt ? fmt(a.publishedAt) : null,
        uploaded: fmt(a.createdAt),
        acceptances: a._count.acceptances,
      }))}
      pending={status?.pending.map(person) ?? []}
      accepted={status?.accepted.map((a) => ({ ...person(a), when: fmt(a.acceptedAt) })) ?? []}
    />
  );
}
