import { redirect } from "next/navigation";
import { monthChoices } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import { EnterForm } from "@/components/forms";
import { PageTitle } from "@/components/ui";
import { groupRoster } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function EnterPage({
  searchParams,
}: {
  searchParams: Promise<{ member?: string; year?: string; month?: string; group?: string }>;
}) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role === "member") redirect("/");
  const params = await searchParams;
  const dict = dictionary(viewer.locale);
  const year = Number(params.year) || viewer.period.year;
  const month = Number(params.month) || viewer.period.month;
  const groupId = viewer.profile.role === "admin" ? params.group || viewer.profile.groupId : viewer.profile.groupId;
  if (!groupId) redirect("/admin/groups");
  const rows = await withViewer((query) => groupRoster(query, groupId, year, month));
  const choices = monthChoices(viewer.period).map((item) => ({
    value: `${item.year}-${String(item.month).padStart(2, "0")}`,
    label: `${monthName(viewer.locale, item.month)} ${item.year}`,
  }));
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageTitle title={dict.enterHours} />
      <EnterForm
        errors={dict.errors}
        labels={{ member: dict.member, month: dict.month, hours: dict.hours, notes: dict.notes, optional: dict.optional, save: dict.save, help: dict.manualHelp }}
        members={rows.map((row) => ({ id: row.id, name: `${row.firstName} ${row.lastName}` }))}
        choices={choices}
        period={`${year}-${String(month).padStart(2, "0")}`}
        member={params.member && rows.some((row) => row.id === params.member) ? params.member : rows[0]?.id ?? ""}
      />
    </div>
  );
}
