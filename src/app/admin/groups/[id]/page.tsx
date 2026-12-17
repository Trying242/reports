import Link from "next/link";
import { redirect } from "next/navigation";
import { nextMonth, previousMonth } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import { CopyButton } from "@/components/copy-button";
import { Roster } from "@/components/roster";
import { Banner, buttonClass, Card, PageTitle, quietClass } from "@/components/ui";
import { regenerateCode, remindGroup, updateGroup } from "@/server/actions";
import { groupRoster, leaderChoices, oneGroup } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function GroupDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ year?: string; month?: string; notice?: string; error?: string; q?: string }>;
}) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role !== "admin") redirect("/");
  const { id } = await params;
  const query = await searchParams;
  const dict = dictionary(viewer.locale);
  const year = Number(query.year) || viewer.period.year;
  const month = Number(query.month) || viewer.period.month;
  const data = await withViewer(async (db) => ({
    group: await oneGroup(db, id),
    leaders: await leaderChoices(db),
    rows: await groupRoster(db, id, year, month, query.q ?? ""),
  }));
  if (!data.group) redirect("/admin/groups");
  const group = data.group;
  const prev = previousMonth({ year, month });
  const next = nextMonth({ year, month });
  return (
    <div className="space-y-6">
      <Banner notice={query.notice} error={query.error} dict={dict} />
      <Link href="/admin/groups" className="text-sm font-semibold text-navy">{dict.back}</Link>
      <PageTitle title={group.name} detail={group.description} />
      <Card className="space-y-4">
        <p className="text-sm font-medium text-muted">{dict.code}</p>
        <p className="font-mono text-3xl tracking-[0.25em]">{group.code}</p>
        <div className="flex flex-wrap gap-2">
          <CopyButton value={group.code} label={dict.copy} done={dict.copied} />
          <form action={regenerateCode}>
            <input type="hidden" name="id" value={group.id} />
            <button className={quietClass}>{dict.regenerate}</button>
          </form>
        </div>
        <form action={updateGroup} className="grid gap-3">
          <input type="hidden" name="id" value={group.id} />
          <label className="font-semibold">
            {dict.groupName}
            <input name="name" required maxLength={80} defaultValue={group.name} className="mt-2 min-h-12 w-full rounded-2xl border border-line bg-card px-4" />
          </label>
          <label className="font-semibold">
            {dict.description}
            <textarea name="description" maxLength={280} defaultValue={group.description} rows={2} className="mt-2 w-full rounded-2xl border border-line bg-card px-4 py-3" />
          </label>
          <label className="font-semibold">
            {dict.leader}
            <select name="leader" defaultValue={group.leaderId ?? ""} className="mt-2 min-h-12 w-full rounded-2xl border border-line bg-card px-3">
              <option value="">{dict.none}</option>
              {data.leaders.map((leader) => (
                <option key={leader.id} value={leader.id}>{leader.name}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" name="archived" defaultChecked={group.archived} />
            {dict.archive}
          </label>
          <button className={buttonClass}>{dict.save}</button>
        </form>
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        <Link className={quietClass} href={`/admin/groups/${id}?year=${prev.year}&month=${prev.month}`}>{monthName(viewer.locale, prev.month, true)}</Link>
        <p className="font-semibold">{monthName(viewer.locale, month)} {year}</p>
        <Link className={quietClass} href={`/admin/groups/${id}?year=${next.year}&month=${next.month}`}>{monthName(viewer.locale, next.month, true)}</Link>
        <form action={remindGroup}>
          <input type="hidden" name="group" value={id} />
          <input type="hidden" name="year" value={year} />
          <input type="hidden" name="month" value={month} />
          <button className={buttonClass}>{dict.remindMissing}</button>
        </form>
        <Link className={quietClass} href={`/enter?group=${id}&year=${year}&month=${month}`}>{dict.enterHours}</Link>
        <Link className={quietClass} href={`/api/export?format=csv&scope=group&group=${id}&year=${year}&month=${month}`}>{dict.exportCsv}</Link>
        <Link className={quietClass} href={`/api/export?format=pdf&scope=group&group=${id}&year=${year}&month=${month}`}>{dict.exportPdf}</Link>
      </div>
      <Roster rows={data.rows} dict={dict} locale={viewer.locale} timeZone={viewer.settings.timezone} year={year} month={month} />
    </div>
  );
}
