import { redirect } from "next/navigation";
import { monthChoices } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import { HoursForm } from "@/components/forms";
import { PageTitle } from "@/components/ui";
import { monthReport } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function SubmitPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; error?: string }>;
}) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  const profile = viewer.profile;
  const dict = dictionary(viewer.locale);
  const params = await searchParams;
  const year = Number(params.year) || viewer.period.year;
  const month = Number(params.month) || viewer.period.month;
  if (!profile.groupId) redirect("/");
  const existing = await withViewer((query) => monthReport(query, profile.id, year, month));
  const choices = monthChoices(viewer.period).map((item) => ({
    value: `${item.year}-${String(item.month).padStart(2, "0")}`,
    label: `${monthName(viewer.locale, item.month)} ${item.year}`,
  }));
  const locked = existing?.status === "approved" || profile.disabled || profile.groupArchived;
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageTitle title={dict.submitTitle} detail={dict.hoursHint} />
      <HoursForm
        errors={dict.errors}
        labels={{
          name: dict.yourName,
          group: dict.yourGroup,
          month: dict.month,
          hours: dict.hours,
          hint: dict.hoursHint,
          notes: dict.notes,
          optional: dict.optional,
          submit: dict.submit,
          save: dict.saveChanges,
          locked: dict.approvedLock,
          correction: dict.correctionFrom,
        }}
        name={`${profile.firstName} ${profile.lastName}`}
        group={profile.groupName ?? ""}
        choices={choices}
        period={`${year}-${String(month).padStart(2, "0")}`}
        hours={existing ? String(existing.hours) : ""}
        notes={existing?.notes ?? ""}
        locked={locked}
        correction={existing?.status === "correction_requested" ? existing.correctionNote : ""}
      />
      {params.error && params.error in dict.errors ? <p role="alert">{dict.errors[params.error as keyof typeof dict.errors]}</p> : null}
    </div>
  );
}
