import { redirect } from "next/navigation";
import { dictionary, monthName } from "@/lib/i18n";
import { Banner, buttonClass, Card, PageTitle } from "@/components/ui";
import { remindAll } from "@/server/actions";
import { getViewer } from "@/server/session";

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; year?: string; month?: string }>;
}) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role !== "admin") redirect("/");
  const params = await searchParams;
  const dict = dictionary(viewer.locale);
  const year = Number(params.year) || viewer.period.year;
  const month = Number(params.month) || viewer.period.month;
  const dueMonth = month === 12 ? 1 : month + 1;
  const dueYear = month === 12 ? year + 1 : year;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.notificationsTitle} />
      <Card className="space-y-4">
        <p className="text-lg">{dict.adminRemindHelp}</p>
        <p>
          {dict.deadlineHelp}
        </p>
        <p className="font-semibold">
          {monthName(viewer.locale, month)} {year}. {dict.due(monthName(viewer.locale, dueMonth), viewer.settings.deadlineDay, dueYear)}
        </p>
        <form action={remindAll}>
          <input type="hidden" name="year" value={year} />
          <input type="hidden" name="month" value={month} />
          <button className={buttonClass}>{dict.sendReminders}</button>
        </form>
      </Card>
    </div>
  );
}
