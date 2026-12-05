import Icon from "@/components/Icon";

/** The agreement as a card: it opens in a new tab (so a half-filled form isn't lost) or downloads. */
export default function AgreementViewer({ id, title, version }: { id: string; title: string; version: string }) {
  const src = `/api/agreements/${id}/file`;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white px-4 py-3.5">
      <Icon name="document" className="h-5 w-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm font-medium text-ink">
        {title} <span className="font-normal text-ink/50">· version {version}</span>
      </p>
      <div className="flex gap-4 text-sm font-semibold text-primary">
        <a href={src} target="_blank" rel="noopener noreferrer" className="hover:underline">
          Open
        </a>
        <a href={`${src}?download=1`} className="hover:underline">
          Download
        </a>
      </div>
    </div>
  );
}
