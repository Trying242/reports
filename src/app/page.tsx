import Link from "next/link";
import { redirect } from "next/navigation";
import { formatHours, nextMonth, previousMonth } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import { HoursChart } from "@/components/chart";
import { JoinForm } from "@/components/forms";
import { Roster } from "@/components/roster";
import { Banner, buttonClass, Card, PageTitle, quietClass, Stat, StatusBadge } from "@/components/ui";
import { groupHoursChart, groupRoster, groupTotals, memberReports, monthReport, orgTotals, outstandingGroups, yearHours } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";
import { bootstrapSamples, remindGroup } from "@/server/actions";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; year?: string; month?: string; q?: string }>;
}) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  const params = await searchParams;
  const dict = dictionary(viewer.locale);
  const profile = viewer.profile;
  const period = readPeriod(params, viewer.period);
  if (profile.role === "admin") {
    await bootstrapSamples().catch(() => undefined);
    return <AdminHome viewer={viewer} dict={dict} period={period} params={params} />;
  }
  if (profile.role === "group_leader") return <LeaderHome viewer={viewer} dict={dict} period={period} params={params} />;
  return <MemberHome viewer={viewer} dict={dict} params={params} />;
}

function readPeriod(
  params: { year?: string; month?: string },
  fallback: { year: number; month: number },
) {
  const year = Number(params.year);
  const month = Number(params.month);
  if (Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
    return { year, month };
  }
  return fallback;
}

async function MemberHome({
  viewer,
  dict,
  params,
}: {
  viewer: Extract<Awaited<ReturnType<typeof getViewer>>, { state: "ready" }>;
  dict: ReturnType<typeof dictionary>;
  params: { notice?: string; error?: string };
}) {
  const profile = viewer.profile!;
  const data = await withViewer(async (query) => {
    const reports = await memberReports(query, profile.id);
    const total = await yearHours(query, profile.id, viewer.period.year);
    return { reports, total };
  });
  const current = data.reports.find((report) => report.year === viewer.period.year && report.month === viewer.period.month);
  const dueMonth = viewer.period.month === 12 ? 1 : viewer.period.month + 1;
  const dueYear = viewer.period.month === 12 ? viewer.period.year + 1 : viewer.period.year;
  return (
    <div className="space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.welcome(profile.firstName)} detail={`${monthName(viewer.locale, viewer.period.month)} ${viewer.period.year}`} />
      {profile.disabled ? (
        <Card>
          <h2 className="text-2xl font-semibold">{dict.disabledTitle}</h2>
          <p className="mt-2 text-lg text-muted">{dict.disabledBody}</p>
        </Card>
      ) : null}
      {!profile.groupId ? (
        <Card>
          <h2 className="text-2xl font-semibold">{dict.noGroupTitle}</h2>
          <p className="mt-2 mb-4 text-lg text-muted">{dict.noGroupBody}</p>
          <JoinForm errors={dict.errors} labels={{ code: dict.invitationCode, join: dict.join }} />
        </Card>
      ) : (
        <Card className="space-y-4">
          <StatusBadge status={current?.status ?? "not_submitted"} label={dict.status[current?.status ?? "not_submitted"]} />
          <p className="text-lg text-muted">{dict.due(monthName(viewer.locale, dueMonth), viewer.settings.deadlineDay, dueYear)}</p>
          {profile.groupArchived ? <p>{dict.pausedGroup}</p> : null}
          {!profile.disabled && !profile.groupArchived ? (
            <Link href="/submit" className={`${buttonClass} w-full text-lg`}>
              {dict.submit}
            </Link>
          ) : null}
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat label={dict.thisMonth} value={current ? formatHours(current.hours, viewer.locale) : "—"} />
        <Stat label={dict.thisYear} value={formatHours(data.total, viewer.locale)} />
      </div>
      <Card>
        <h2 className="text-xl font-semibold">{dict.group}</h2>
        <p className="mt-2 text-2xl font-semibold">{profile.groupName ?? dict.notInGroup}</p>
        <p className="mt-3 text-base text-muted">{dict.groupLeader}</p>
        <p className="text-lg font-medium">{profile.leaderName ?? dict.noLeader}</p>
      </Card>
      <section>
        <h2 className="mb-3 text-xl font-semibold">{dict.previous}</h2>
        {data.reports.length === 0 ? <p className="text-muted">{dict.noneYet}</p> : (
          <ul className="space-y-2">
            {data.reports.slice(0, 6).map((report) => (
              <li key={report.id} className="flex items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 ring-1 ring-black/5 dark:ring-white/10">
                <span className="font-medium">{monthName(viewer.locale, report.month)} {report.year}</span>
                <span className="tabular-nums">{formatHours(report.hours, viewer.locale)}</span>
                <StatusBadge status={report.status} label={dict.status[report.status]} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

async function LeaderHome({
  viewer,
  dict,
  period,
  params,
}: {
  viewer: Extract<Awaited<ReturnType<typeof getViewer>>, { state: "ready" }>;
  dict: ReturnType<typeof dictionary>;
  period: { year: number; month: number };
  params: { notice?: string; error?: string; q?: string };
}) {
  const profile = viewer.profile!;
  if (!profile.groupId) {
    return (
      <div className="space-y-4">
        <PageTitle title={dict.welcome(profile.firstName)} />
        <p>{dict.notInGroup}</p>
      </div>
    );
  }
  const groupId = profile.groupId;
  const data = await withViewer(async (query) => ({
    totals: await groupTotals(query, groupId, period.year, period.month),
    rows: await groupRoster(query, groupId, period.year, period.month, params.q ?? ""),
  }));
  const prev = previousMonth(period);
  const next = nextMonth(period);
  return (
    <div className="space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={profile.groupName ?? dict.group} detail={`${monthName(viewer.locale, period.month)} ${period.year}`} />
      <PeriodLinks base="/" period={period} prev={prev} next={next} dict={dict} locale={viewer.locale} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label={dict.members} value={String(data.totals.members)} />
        <Stat label={dict.received} value={String(data.totals.received)} />
        <Stat label={dict.missing} value={String(data.totals.missing)} />
        <Stat label={dict.monthTotal} value={formatHours(data.totals.monthHours, viewer.locale)} />
        <Stat label={dict.yearTotal} value={formatHours(data.totals.yearHours, viewer.locale)} />
        <Stat label={dict.completion} value={data.totals.completion == null ? "—" : `${data.totals.completion}%`} />
      </div>
      <div className="flex flex-wrap gap-2">
        <form action={remindGroup}>
          <input type="hidden" name="year" value={period.year} />
          <input type="hidden" name="month" value={period.month} />
          <button className={buttonClass}>{dict.remindMissing}</button>
        </form>
        <Link className={quietClass} href={`/api/export?format=csv&scope=group&year=${period.year}&month=${period.month}`}>{dict.exportCsv}</Link>
        <Link className={quietClass} href={`/api/export?format=pdf&scope=group&year=${period.year}&month=${period.month}`}>{dict.exportPdf}</Link>
        <Link className={quietClass} href={`/api/export?format=csv&scope=group&year=${period.year}`}>{dict.yearlyTitle}</Link>
      </div>
      <form className="flex gap-2">
        <input type="hidden" name="year" value={period.year} />
        <input type="hidden" name="month" value={period.month} />
        <label className="sr-only" htmlFor="q">{dict.search}</label>
        <input id="q" name="q" defaultValue={params.q ?? ""} placeholder={dict.search} className="min-h-12 flex-1 rounded-2xl border border-line bg-card px-4" />
        <button className={quietClass}>{dict.show}</button>
      </form>
      <Roster rows={data.rows} dict={dict} locale={viewer.locale} timeZone={viewer.settings.timezone} year={period.year} month={period.month} />
    </div>
  );
}

async function AdminHome({
  viewer,
  dict,
  period,
  params,
}: {
  viewer: Extract<Awaited<ReturnType<typeof getViewer>>, { state: "ready" }>;
  dict: ReturnType<typeof dictionary>;
  period: { year: number; month: number };
  params: { notice?: string; error?: string };
}) {
  const data = await withViewer(async (query) => ({
    totals: await orgTotals(query, period.year, period.month),
    outstanding: await outstandingGroups(query, period.year, period.month),
    chart: await groupHoursChart(query, period.year, period.month),
    mineYear: viewer.profile?.groupId ? await yearHours(query, viewer.profile.id, period.year) : 0,
    mineMonth: viewer.profile?.groupId ? await monthReport(query, viewer.profile.id, period.year, period.month) : null,
  }));
  const prev = previousMonth(period);
  const next = nextMonth(period);
  return (
    <div className="space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.welcome(viewer.profile!.firstName)} detail={viewer.settings.orgName} />
      <PeriodLinks base="/" period={period} prev={prev} next={next} dict={dict} locale={viewer.locale} />
      <nav className="grid grid-cols-2 gap-2 md:hidden" aria-label={dict.appName}>
        {([
          ["/admin/users", dict.nav.users],
          ["/admin/groups", dict.nav.groups],
          ["/admin/reports", dict.nav.monthly],
          ["/admin/yearly", dict.nav.yearly],
          ["/admin/notifications", dict.nav.notifications],
          ["/admin/settings", dict.nav.settings],
          ["/admin/audit", dict.nav.audit],
        ] as const).map(([href, label]) => (
          <Link key={href} href={href} className={quietClass}>
            {label}
          </Link>
        ))}
      </nav>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label={dict.totalMembers} value={String(data.totals.members)} />
        <Stat label={dict.totalGroups} value={String(data.totals.groups)} />
        <Stat label={dict.totalLeaders} value={String(data.totals.leaders)} />
        <Stat label={dict.orgMonth} value={formatHours(data.totals.monthHours, viewer.locale)} />
        <Stat label={dict.orgYear} value={formatHours(data.totals.yearHours, viewer.locale)} />
        <Stat label={dict.completion} value={data.totals.completion == null ? "—" : `${data.totals.completion}%`} />
      </div>
      {viewer.profile?.groupId ? (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted">{dict.yourHours}</p>
            <p className="text-3xl font-semibold tabular-nums">{formatHours(data.mineMonth?.hours ?? 0, viewer.locale)}</p>
            <p className="mt-1 text-sm text-muted">{monthName(viewer.locale, period.month)} · {dict.thisYear}: {formatHours(data.mineYear, viewer.locale)}</p>
          </div>
          <Link href="/submit" className={buttonClass}>{dict.submit}</Link>
        </Card>
      ) : null}
      <Card>
        <h2 className="mb-4 text-xl font-semibold">{dict.groupChart}</h2>
        <HoursChart data={data.chart.map((item) => ({ name: item.name, hours: item.hours }))} label={dict.groupChart} />
      </Card>
      <section>
        <h2 className="mb-3 text-xl font-semibold">{dict.outstanding}</h2>
        {data.outstanding.length === 0 ? <p className="text-muted">{dict.noOutstanding}</p> : (
          <ul className="space-y-2">
            {data.outstanding.map((group) => (
              <li key={group.id}>
                <Link href={`/admin/groups/${group.id}?year=${period.year}&month=${period.month}`} className="flex items-center justify-between rounded-2xl bg-card px-4 py-4 ring-1 ring-black/5 dark:ring-white/10">
                  <span className="font-semibold">{group.name}</span>
                  <span className="text-muted">{group.received}/{group.expected}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PeriodLinks({
  base,
  period,
  prev,
  next,
  dict,
  locale,
}: {
  base: string;
  period: { year: number; month: number };
  prev: { year: number; month: number };
  next: { year: number; month: number };
  dict: ReturnType<typeof dictionary>;
  locale: "en" | "es";
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link className={quietClass} href={`${base}?year=${prev.year}&month=${prev.month}`}>{monthName(locale, prev.month, true)}</Link>
      <form className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="month">{dict.month}</label>
        <select id="month" name="month" defaultValue={period.month} className="min-h-12 rounded-2xl border border-line bg-card px-3">
          {dict.months.slice(1).map((name, index) => (
            <option key={name} value={index + 1}>{name}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="year">{dict.yearlyTitle}</label>
        <select id="year" name="year" defaultValue={period.year} className="min-h-12 rounded-2xl border border-line bg-card px-3">
          {[period.year - 1, period.year, period.year + 1].map((year) => (
            <option key={year} value={year}>{year}</option>
          ))}
        </select>
        <button className={quietClass}>{dict.show}</button>
      </form>
      <Link className={quietClass} href={`${base}?year=${next.year}&month=${next.month}`}>{monthName(locale, next.month, true)}</Link>
      <p className="text-lg font-semibold">{monthName(locale, period.month)} {period.year}</p>
    </div>
  );
}
