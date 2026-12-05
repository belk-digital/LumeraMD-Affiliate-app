import { requireAdminPage } from "@/lib/admin/requireAdmin";
import { prisma } from "@/lib/prisma";
import { audienceCounts, broadcastHistory, emailTotals } from "@/lib/email/broadcast";
import type { CategoryKey, TemplateStatus } from "@/lib/email/categories";
import { listTemplates } from "@/lib/email/library";
import { mailingAddress } from "@/lib/email/settings";
import { welcomeTemplate, type WelcomeKey } from "@/lib/email/welcome";
import EmailsClient from "./EmailsClient";
import type { Welcome } from "./types";

export const dynamic = "force-dynamic";

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

async function welcomeFor(key: WelcomeKey): Promise<Welcome> {
  const { updatedAt, ...rest } = await welcomeTemplate(key);
  return { ...rest, updated: updatedAt && day(updatedAt) };
}

export default async function EmailsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireAdminPage();
  const { tab } = await searchParams;
  const [counts, history, totals, address, rep, customer, templates, optOuts] = await Promise.all([
    audienceCounts(),
    broadcastHistory(),
    emailTotals(),
    mailingAddress(),
    welcomeFor("welcome_rep"),
    welcomeFor("welcome_customer"),
    listTemplates(),
    prisma.emailOptOut.count(),
  ]);

  return (
    <EmailsClient
      initialTab={tab === "templates" || tab === "welcome" ? tab : "send"}
      counts={counts}
      history={history.map((h) => ({
        ...h,
        createdAt: h.createdAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
      }))}
      totals={totals}
      address={address}
      welcome={{ welcome_rep: rep, welcome_customer: customer }}
      templates={templates.map((t) => ({
        id: t.id,
        name: t.name,
        category: t.category as CategoryKey,
        status: t.status as TemplateStatus,
        theme: t.theme,
        html: t.html,
        subject: t.subject,
        heading: t.heading,
        body: t.body,
        buttonLabel: t.buttonLabel,
        buttonUrl: t.buttonUrl,
        updated: day(t.updatedAt),
      }))}
      optOuts={optOuts}
    />
  );
}
