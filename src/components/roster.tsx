import Link from "next/link";
import { approveReport, correctHours, remindOne, requestCorrection } from "@/server/actions";
import { formatHours, formatStamp } from "@/lib/domain";
import { monthName, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/types";
import type { MemberRow } from "@/server/queries";
import { buttonClass, quietClass, StatusBadge } from "@/components/ui";

export function Roster({
  rows,
  dict,
  locale,
  timeZone,
  year,
  month,
}: {
  rows: MemberRow[];
  dict: Dictionary;
  locale: Locale;
  timeZone: string;
  year: number;
  month: number;
}) {
  if (rows.length === 0) return <p className="text-lg text-muted">{dict.emptyMembers}</p>;
  return (
    <>
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="rounded-3xl bg-card p-4 ring-1 ring-black/5 dark:ring-white/10">
            <Person row={row} dict={dict} locale={locale} timeZone={timeZone} year={year} month={month} />
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[48rem] border-separate border-spacing-y-2 text-left">
          <thead className="text-sm text-muted">
            <tr>
              <th className="px-3 font-medium">{dict.member}</th>
              <th className="px-3 font-medium">{dict.month}</th>
              <th className="px-3 font-medium">{dict.hours}</th>
              <th className="px-3 font-medium">{dict.submittedOn}</th>
              <th className="px-3 font-medium">{dict.statusLabel}</th>
              <th className="px-3 font-medium">{dict.actions}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="bg-card align-top">
                <td className="rounded-l-2xl px-3 py-4 font-semibold">
                  {row.firstName} {row.lastName}
                </td>
                <td className="px-3 py-4">{monthName(locale, month)} {year}</td>
                <td className="px-3 py-4 tabular-nums">{row.hours == null ? "—" : formatHours(row.hours, locale)}</td>
                <td className="px-3 py-4">{row.submittedAt ? formatStamp(row.submittedAt, timeZone, locale) : "—"}</td>
                <td className="px-3 py-4">
                  <StatusBadge status={row.status ?? "not_submitted"} label={dict.status[row.status ?? "not_submitted"]} />
                </td>
                <td className="rounded-r-2xl px-3 py-4">
                  <Actions row={row} dict={dict} year={year} month={month} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Person({
  row,
  dict,
  locale,
  timeZone,
  year,
  month,
}: {
  row: MemberRow;
  dict: Dictionary;
  locale: Locale;
  timeZone: string;
  year: number;
  month: number;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold">
            {row.firstName} {row.lastName}
          </p>
          <p className="text-sm text-muted">
            {monthName(locale, month)} {year}
            {row.submittedAt ? ` · ${formatStamp(row.submittedAt, timeZone, locale)}` : ""}
          </p>
        </div>
        <p className="text-2xl font-semibold tabular-nums">{row.hours == null ? "—" : formatHours(row.hours, locale)}</p>
      </div>
      <StatusBadge status={row.status ?? "not_submitted"} label={dict.status[row.status ?? "not_submitted"]} />
      <Actions row={row} dict={dict} year={year} month={month} />
    </div>
  );
}

function Actions({ row, dict, year, month }: { row: MemberRow; dict: Dictionary; year: number; month: number }) {
  if (!row.reportId) {
    return (
      <div className="flex flex-wrap gap-2">
        <Link className={buttonClass} href={`/enter?member=${row.id}&year=${year}&month=${month}`}>
          {dict.enterHours}
        </Link>
        <form action={remindOne}>
          <input type="hidden" name="member" value={row.id} />
          <input type="hidden" name="year" value={year} />
          <input type="hidden" name="month" value={month} />
          <button className={quietClass}>{dict.remind}</button>
        </form>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {row.status !== "approved" ? (
        <form action={approveReport}>
          <input type="hidden" name="id" value={row.reportId} />
          <button className={buttonClass}>{dict.approve}</button>
        </form>
      ) : null}
      <details className="rounded-2xl bg-canvas px-3 py-2">
        <summary className="cursor-pointer font-semibold">{dict.requestCorrection}</summary>
        <form action={requestCorrection} className="mt-3 space-y-2">
          <input type="hidden" name="id" value={row.reportId} />
          <label className="block text-sm font-medium" htmlFor={`note-${row.id}`}>
            {dict.correctionNote}
            <textarea id={`note-${row.id}`} name="note" required minLength={3} maxLength={500} rows={2} className="mt-1 w-full rounded-xl border border-line bg-card px-3 py-2" />
          </label>
          <button className={quietClass}>{dict.requestCorrection}</button>
        </form>
      </details>
      <details className="rounded-2xl bg-canvas px-3 py-2">
        <summary className="cursor-pointer font-semibold">{dict.editHours}</summary>
        <form action={correctHours} className="mt-3 flex gap-2">
          <input type="hidden" name="id" value={row.reportId} />
          <label className="sr-only" htmlFor={`hours-${row.id}`}>
            {dict.hours}
          </label>
          <input id={`hours-${row.id}`} name="hours" required inputMode="decimal" defaultValue={row.hours ?? ""} className="min-h-12 w-28 rounded-xl border border-line bg-card px-3" />
          <button className={quietClass}>{dict.save}</button>
        </form>
      </details>
    </div>
  );
}
