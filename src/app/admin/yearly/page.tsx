import Link from "next/link";
import { redirect } from "next/navigation";
import { formatHours } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import { HoursChart } from "@/components/chart";
import { PageTitle, quietClass } from "@/components/ui";
import { getViewer, withViewer } from "@/server/session";
import { asNumber } from "@/lib/domain";

export default async function YearlyPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role !== "admin") redirect("/");
  const params = await searchParams;
  const year = Number(params.year) || viewer.period.year;
  const dict = dictionary(viewer.locale);
  const rows = await withViewer(async (query) =>
    query<{ name: string; month: number | null; hours: unknown }>(
      `select g.name, r.month, coalesce(sum(r.hours), 0) as hours
       from groups g
       left join reports r on r.group_id = g.id and r.year = $1
       where g.archived = false
       group by g.id, g.name, r.month
       order by g.name`,
      [year],
    ),
  );
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const months = groups.get(row.name) ?? Array(12).fill(0);
    if (row.month) months[asNumber(row.month) - 1] = asNumber(row.hours);
    groups.set(row.name, months);
  }
  const chart = [...groups.entries()].map(([name, months]) => ({
    name,
    hours: months.reduce((sum, hours) => sum + hours, 0),
  }));
  return (
    <div className="space-y-6">
      <PageTitle title={dict.yearlyTitle} detail={String(year)} />
      <div className="flex flex-wrap gap-2">
        <Link className={quietClass} href={`/admin/yearly?year=${year - 1}`}>{year - 1}</Link>
        <Link className={quietClass} href={`/admin/yearly?year=${year + 1}`}>{year + 1}</Link>
        <Link className={quietClass} href={`/api/export?format=csv&scope=org&year=${year}`}>{dict.exportCsv}</Link>
        <Link className={quietClass} href={`/api/export?format=pdf&scope=org&year=${year}`}>{dict.exportPdf}</Link>
      </div>
      <HoursChart data={chart} label={dict.groupChart} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[64rem] text-left text-sm">
          <thead>
            <tr className="text-muted">
              <th className="px-2 py-2">{dict.group}</th>
              {dict.monthsShort.slice(1).map((name) => <th key={name} className="px-2 py-2 font-medium">{name}</th>)}
              <th className="px-2 py-2">{dict.total}</th>
            </tr>
          </thead>
          <tbody>
            {[...groups.entries()].map(([name, months]) => (
              <tr key={name} className="border-t border-line">
                <th className="px-2 py-3 text-left font-semibold">{name}</th>
                {months.map((hours, index) => <td key={monthName(viewer.locale, index + 1)} className="px-2 py-3 tabular-nums">{formatHours(hours, viewer.locale)}</td>)}
                <td className="px-2 py-3 font-semibold tabular-nums">{formatHours(months.reduce((sum, hours) => sum + hours, 0), viewer.locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
