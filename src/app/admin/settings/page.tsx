import { redirect } from "next/navigation";
import { timeZones } from "@/lib/domain";
import { dictionary } from "@/lib/i18n";
import { SettingsForm } from "@/components/forms";
import { Banner, PageTitle } from "@/components/ui";
import { getViewer } from "@/server/session";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role !== "admin") redirect("/");
  const params = await searchParams;
  const dict = dictionary(viewer.locale);
  const zones = [...timeZones()];
  if (!zones.includes(viewer.settings.timezone)) zones.unshift(viewer.settings.timezone);
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.settingsTitle} />
      <SettingsForm
        errors={dict.errors}
        values={viewer.settings}
        zones={zones}
        labels={{
          org: dict.orgName,
          deadline: dict.deadline,
          reminder: dict.reminder,
          timezone: dict.timezone,
          help: dict.deadlineHelp,
          save: dict.save,
        }}
      />
    </div>
  );
}
