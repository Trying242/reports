import { redirect } from "next/navigation";
import { formatStamp } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import { Banner, buttonClass, Card, PageTitle, quietClass } from "@/components/ui";
import { markAllRead, markRead } from "@/server/actions";
import { notifications } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  const profile = viewer.profile;
  const dict = dictionary(viewer.locale);
  const params = await searchParams;
  const items = await withViewer((query) => notifications(query, profile.id));
  return (
    <div className="space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle title={dict.notificationsTitle} />
        <form action={markAllRead}>
          <button className={quietClass}>{dict.markAll}</button>
        </form>
      </div>
      {items.length === 0 ? <p className="text-lg text-muted">{dict.noNotifications}</p> : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card className={item.readAt ? "opacity-70" : ""}>
                <p className="text-lg">{dict.notification(item.kind, item.month ? monthName(viewer.locale, item.month) : "", item.year ?? viewer.period.year)}</p>
                <p className="mt-1 text-sm text-muted">{item.createdAt ? formatStamp(item.createdAt, viewer.settings.timezone, viewer.locale) : ""}</p>
                {!item.readAt ? (
                  <form action={markRead} className="mt-3">
                    <input type="hidden" name="id" value={item.id} />
                    <button className={buttonClass}>{dict.markRead}</button>
                  </form>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
