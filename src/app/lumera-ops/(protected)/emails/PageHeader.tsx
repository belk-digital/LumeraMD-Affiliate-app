import { Mail } from "lucide-react";

export default function PageHeader({ title, about, action }: { title: string; about: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-indigo-500 text-white">
        <Mail className="h-7 w-7" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 basis-64">
        <h1 className="font-heading text-3xl font-bold text-ink">{title}</h1>
        <p className="mt-1 text-sm font-medium text-ink/60">{about}</p>
      </div>
      {action}
    </div>
  );
}
