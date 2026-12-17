import Link from "next/link";
import { redirect } from "next/navigation";
import { formatHours, nextMonth, previousMonth } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import { Banner, PageTitle, quietClass, Stat } from "@/components/ui";
import { groupRoster, groups, orgTotals } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function MonthlyReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; group?: string; notice?: string; error?: string }>;
}) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role !== "admin") redirect("/");
  const params = await searchParams;
  const dict = dictionary(viewer.locale);
  const year = Number(params.year) || viewer.period.year;
  const month = Number(params.month) || viewer.period.month;
  const data = await withViewer(async (query) => {
    const list = await groups(query);
    const selected = params.group && list.some((group) => group.id === params.group) ? params.group : list[0]?.id;
    return {
      list,
      totals: await orgTotals(query, year, month),
      rows: selected ? await groupRoster(query, selected, year, month) : [],
      selected,
    };
  });
  const prev = previousMonth({ year, month });
  const next = nextMonth({ year, month });
  const selectedGroup = data.list.find((group) => group.id === data.selected);
  return (
    <div className="space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.monthlyTitle} detail={`${monthName(viewer.locale, month)} ${year}`} />
      <div className="flex flex-wrap gap-2">
        <Link className={quietClass} href={`/admin/reports?year=${prev.year}&month=${prev.month}&group=${data.selected ?? ""}`}>{monthName(viewer.locale, prev.month, true)}</Link>
        <Link className={quietClass} href={`/admin/reports?year=${next.year}&month=${next.month}&group=${data.selected ?? ""}`}>{monthName(viewer.locale, next.month, true)}</Link>
        <Link className={quietClass} href={`/api/export?format=csv&scope=org&year=${year}&month=${month}`}>{dict.exportCsv}</Link>
        <Link className={quietClass} href={`/api/export?format=pdf&scope=org&year=${year}&month=${month}`}>{dict.exportPdf}</Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={dict.received} value={String(data.totals.received)} />
        <Stat label={dict.missing} value={String(Math.max(0, data.totals.expected - data.totals.received))} />
        <Stat label={dict.monthTotal} value={formatHours(data.totals.monthHours, viewer.locale)} />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-2">
        {data.list.filter((group) => !group.archived).map((group) => (
          <Link key={group.id} href={`/admin/reports?year=${year}&month=${month}&group=${group.id}`} className={`min-h-12 shrink-0 rounded-full px-4 py-3 font-semibold ${group.id === data.selected ? "bg-navy text-navy-ink" : "bg-card ring-1 ring-line"}`}>
            {group.name}
          </Link>
        ))}
      </div>
      {selectedGroup ? (
        <ul className="space-y-2">
          {data.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 ring-1 ring-black/5 dark:ring-white/10">
              <span className="font-semibold">{row.firstName} {row.lastName}</span>
              <span className="tabular-nums">{row.hours == null ? "—" : formatHours(row.hours, viewer.locale)}</span>
              <span>{dict.status[row.status ?? "not_submitted"]}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">{dict.noneYet}</p>}
    </div>
  );
}
