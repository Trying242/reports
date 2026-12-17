import type { ReactNode } from "react";
import type { Dictionary } from "@/lib/i18n";
import type { ReportStatus } from "@/lib/types";

export const buttonClass =
  "inline-flex min-h-12 items-center justify-center rounded-2xl bg-navy px-5 text-base font-semibold text-navy-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60";

export const quietClass =
  "inline-flex min-h-12 items-center justify-center rounded-2xl bg-card px-4 text-base font-semibold text-ink ring-1 ring-line hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy dark:hover:bg-white/10";

export const inputClass =
  "min-h-14 w-full rounded-2xl border border-line bg-card px-4 text-lg text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl bg-card p-5 ring-1 ring-black/5 dark:ring-white/10 ${className}`}>{children}</section>;
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
    </Card>
  );
}

const tones: Record<ReportStatus | "not_submitted", string> = {
  not_submitted: "bg-zinc-200 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-50",
  submitted: "bg-sky-100 text-sky-950 dark:bg-sky-900 dark:text-sky-50",
  approved: "bg-emerald-100 text-emerald-950 dark:bg-emerald-900 dark:text-emerald-50",
  correction_requested: "bg-amber-100 text-amber-950 dark:bg-amber-900 dark:text-amber-50",
};

export function StatusBadge({ status, label }: { status: ReportStatus | "not_submitted"; label: string }) {
  return <span className={`inline-flex min-h-8 items-center rounded-full px-3 text-sm font-semibold ${tones[status]}`}>{label}</span>;
}

export function Banner({ notice, error, dict }: { notice?: string; error?: string; dict: Dictionary }) {
  const success = notice && notice in dict.notices ? dict.notices[notice as keyof typeof dict.notices] : "";
  const failure = error && error in dict.errors ? dict.errors[error as keyof typeof dict.errors] : "";
  if (!success && !failure) return null;
  if (failure) {
    return (
      <div role="alert" className="rounded-3xl bg-red-50 px-5 py-4 text-base text-red-950 ring-1 ring-red-200 dark:bg-red-950 dark:text-red-50 dark:ring-red-900">
        {failure}
      </div>
    );
  }
  return (
    <div role="status" className="rounded-3xl bg-emerald-50 px-5 py-4 text-base text-emerald-950 ring-1 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-50 dark:ring-emerald-900">
      {success}
    </div>
  );
}

export function PageTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <header className="mb-6">
      <h1 className="text-3xl font-semibold tracking-tight text-pretty">{title}</h1>
      {detail ? <p className="mt-2 text-lg text-muted">{detail}</p> : null}
    </header>
  );
}
