import Link from "next/link";
import { redirect } from "next/navigation";
import { formatHours } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import { HoursChart } from "@/components/chart";
import { Banner, Card, PageTitle, quietClass, StatusBadge } from "@/components/ui";
import { memberReports } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  const profile = viewer.profile;
  const dict = dictionary(viewer.locale);
  const params = await searchParams;
  const reports = await withViewer((query) => memberReports(query, profile.id));
  const chart = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const match = reports.find((report) => report.year === viewer.period.year && report.month === month);
    return { name: monthName(viewer.locale, month, true), hours: match?.hours ?? 0 };
  });
  return (
    <div className="space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.historyTitle} />
      <div className="flex flex-wrap gap-2">
        <Link className={quietClass} href={`/api/export?format=csv&scope=self&year=${viewer.period.year}`}>{dict.exportCsv}</Link>
        <Link className={quietClass} href={`/api/export?format=pdf&scope=self&year=${viewer.period.year}`}>{dict.exportPdf}</Link>
      </div>
      <Card>
        <h2 className="mb-3 text-xl font-semibold">{viewer.period.year}</h2>
        <HoursChart data={chart} label={dict.chartLabel} />
      </Card>
      {reports.length === 0 ? <p className="text-lg text-muted">{dict.noneYet}</p> : (
        <ul className="space-y-2">
          {reports.map((report) => (
            <li key={report.id} className="rounded-3xl bg-card px-4 py-4 ring-1 ring-black/5 dark:ring-white/10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold">{monthName(viewer.locale, report.month)} {report.year}</p>
                  {report.notes ? <p className="text-muted">{report.notes}</p> : null}
                </div>
                <p className="text-2xl font-semibold tabular-nums">{formatHours(report.hours, viewer.locale)}</p>
                <StatusBadge status={report.status} label={dict.status[report.status]} />
              </div>
              {report.status !== "approved" ? (
                <Link className={`${quietClass} mt-3`} href={`/submit?year=${report.year}&month=${report.month}`}>
                  {dict.saveChanges}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
