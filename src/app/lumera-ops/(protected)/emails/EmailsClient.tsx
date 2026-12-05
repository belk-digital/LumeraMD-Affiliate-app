"use client";

import { useState } from "react";
import { Plus, Upload } from "lucide-react";
import Toast from "@/components/Toast";
import type { MailingAddress } from "@/lib/email/address";
import EmailTabs from "./EmailTabs";
import ImportDialog from "./ImportDialog";
import PageHeader from "./PageHeader";
import SendTab from "./SendTab";
import TemplateEditor from "./TemplateEditor";
import TemplatesTab from "./TemplatesTab";
import WelcomeTab from "./WelcomeTab";
import { EMPTY, contentOf, type Counts, type Sent, type Tab, type Template, type Welcome, type WelcomeKey } from "./types";
import { Dialog, primaryButton, quietButton, useEmailActions } from "./ui";

const HEADINGS: Record<Tab, { title: string; about: string }> = {
  send: { title: "Bulk Emails", about: "Write to your sales reps, members and customers. Every send is listed in Email Logs." },
  templates: { title: "Email Templates", about: "Create, manage and reuse email templates for your sales reps, members and customers." },
  welcome: { title: "Welcome Emails", about: "The email new sales reps and customers get automatically." },
};

export default function EmailsClient({
  initialTab,
  counts,
  history,
  totals,
  address,
  welcome,
  templates,
  optOuts,
}: {
  initialTab: Tab;
  counts: Counts;
  history: Sent[];
  totals: { campaigns: number; recipients: number; unsubscribed: number };
  address: MailingAddress;
  welcome: Record<WelcomeKey, Welcome>;
  templates: Template[];
  optOuts: number;
}) {
  const [tab, setTab] = useState(initialTab);
  // Kept here so a half written email survives switching tabs.
  const [draft, setDraft] = useState(EMPTY);
  const [editing, setEditing] = useState<{ template: Template | null } | null>(null);
  const [importing, setImporting] = useState(false);
  const actions = useEmailActions();

  function select(next: Tab) {
    setTab(next);
    window.history.replaceState(null, "", `?tab=${next}`);
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6">
      <Toast notice={actions.notice} onClose={() => actions.setNotice(null)} />

      <PageHeader
        {...HEADINGS[tab]}
        action={
          tab === "templates" && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={quietButton} onClick={() => setImporting(true)}>
                <Upload className="h-4 w-4" aria-hidden />
                Import
              </button>
              <button type="button" className={primaryButton} onClick={() => setEditing({ template: null })}>
                <Plus className="h-4 w-4" aria-hidden />
                Create Template
              </button>
            </div>
          )
        }
      />
      <EmailTabs active={tab} onSelect={select} />

      {/* Hidden rather than removed, so what's typed stays while looking at another tab. */}
      <div hidden={tab !== "send"}>
        <SendTab
          counts={counts}
          history={history}
          address={address}
          welcome={welcome}
          templates={templates}
          optOuts={optOuts}
          draft={draft}
          setDraft={setDraft}
          actions={actions}
          onEditWelcome={() => select("welcome")}
        />
      </div>
      <div hidden={tab !== "welcome"}>
        <WelcomeTab welcome={welcome} templates={templates} actions={actions} />
      </div>
      {tab === "templates" && (
        <TemplatesTab
          templates={templates}
          totals={totals}
          actions={actions}
          onEdit={(template) => setEditing({ template })}
          onImport={() => setImporting(true)}
          onUse={(template) => {
            setDraft(contentOf(template));
            select("send");
            actions.setNotice({ text: `“${template.name}” copied into a new email. Choose who gets it.` });
          }}
        />
      )}

      {importing && <ImportDialog actions={actions} onClose={() => setImporting(false)} />}
      {editing && <TemplateEditor template={editing.template} actions={actions} onClose={() => setEditing(null)} />}

      {/* Last, so it opens above the template editor. */}
      {actions.preview && (
        <Dialog title="Preview, with a sample name" onClose={() => actions.setPreview(null)}>
          <iframe title="Email preview" sandbox="" srcDoc={actions.preview} className="h-[75vh] w-full" />
        </Dialog>
      )}
    </div>
  );
}
