"use client";

import { useActionState } from "react";
import { createGroup, createProfile, enterHours, joinGroup, saveProfile, saveSettings, submitHours, type ActionState } from "@/server/actions";
import { buttonClass, inputClass } from "@/components/ui";

function ErrorLine({ code, errors }: { code: ActionState; errors: Record<string, string> }) {
  if (!code?.error) return null;
  return (
    <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-950 dark:bg-red-950 dark:text-red-50">
      {errors[code.error] ?? errors.generic}
    </p>
  );
}

export function WelcomeForm({
  firstName,
  lastName,
  email,
  locale,
  errors,
  labels,
}: {
  firstName: string;
  lastName: string;
  email: string;
  locale: "en" | "es";
  errors: Record<string, string>;
  labels: { first: string; last: string; email: string; continue: string };
}) {
  const [state, action, pending] = useActionState(createProfile, null);
  return (
    <form action={action} className="space-y-4">
      <ErrorLine code={state} errors={errors} />
      <input type="hidden" name="locale" value={locale} />
      <label className="block text-base font-semibold" htmlFor="firstName">
        {labels.first}
        <input id="firstName" name="firstName" required maxLength={80} defaultValue={firstName} autoComplete="given-name" className={`${inputClass} mt-2`} />
      </label>
      <label className="block text-base font-semibold" htmlFor="lastName">
        {labels.last}
        <input id="lastName" name="lastName" required maxLength={80} defaultValue={lastName} autoComplete="family-name" className={`${inputClass} mt-2`} />
      </label>
      <p className="text-base text-muted">
        {labels.email}: {email || "—"}
      </p>
      <button className={`${buttonClass} w-full text-lg`} disabled={pending}>
        {labels.continue}
      </button>
    </form>
  );
}

export function JoinForm({ errors, labels }: { errors: Record<string, string>; labels: { code: string; join: string } }) {
  const [state, action, pending] = useActionState(joinGroup, null);
  return (
    <form action={action} className="space-y-4">
      <ErrorLine code={state} errors={errors} />
      <label className="block text-base font-semibold" htmlFor="code">
        {labels.code}
        <input id="code" name="code" required minLength={8} maxLength={8} autoCapitalize="characters" autoComplete="off" className={`${inputClass} mt-2 uppercase tracking-[0.3em]`} />
      </label>
      <button className={`${buttonClass} w-full text-lg`} disabled={pending}>
        {labels.join}
      </button>
    </form>
  );
}

export function HoursForm({
  errors,
  labels,
  name,
  group,
  choices,
  period,
  hours,
  notes,
  locked,
  correction,
}: {
  errors: Record<string, string>;
  labels: {
    name: string;
    group: string;
    month: string;
    hours: string;
    hint: string;
    notes: string;
    optional: string;
    submit: string;
    save: string;
    locked: string;
    correction: string;
  };
  name: string;
  group: string;
  choices: Array<{ value: string; label: string }>;
  period: string;
  hours: string;
  notes: string;
  locked: boolean;
  correction: string;
}) {
  const [state, action, pending] = useActionState(submitHours, null);
  return (
    <form action={action} className="space-y-5">
      <ErrorLine code={state} errors={errors} />
      {correction ? (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-amber-950 dark:bg-amber-950 dark:text-amber-50">
          {labels.correction} {correction}
        </p>
      ) : null}
      <div>
        <p className="text-sm font-medium text-muted">{labels.name}</p>
        <p className="mt-1 text-2xl font-semibold">{name}</p>
      </div>
      <div>
        <p className="text-sm font-medium text-muted">{labels.group}</p>
        <p className="mt-1 text-2xl font-semibold">{group}</p>
      </div>
      <label className="block text-base font-semibold" htmlFor="period">
        {labels.month}
        <select id="period" name="period" defaultValue={period} disabled={locked} className={`${inputClass} mt-2`}>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-base font-semibold" htmlFor="hours">
        {labels.hours}
        <input
          id="hours"
          name="hours"
          required
          inputMode="decimal"
          defaultValue={hours}
          disabled={locked}
          placeholder="0"
          className={`${inputClass} mt-2 text-center text-4xl font-semibold tabular-nums`}
        />
      </label>
      <p className="text-base text-muted">{labels.hint}</p>
      <label className="block text-base font-semibold" htmlFor="notes">
        {labels.notes} <span className="font-normal text-muted">({labels.optional})</span>
        <textarea id="notes" name="notes" maxLength={500} rows={3} defaultValue={notes} disabled={locked} className={`${inputClass} mt-2 min-h-28 py-3`} />
      </label>
      {locked ? <p className="text-base">{labels.locked}</p> : <button className={`${buttonClass} w-full text-lg`} disabled={pending}>{hours ? labels.save : labels.submit}</button>}
    </form>
  );
}

export function EnterForm({
  errors,
  labels,
  members,
  choices,
  period,
  member,
}: {
  errors: Record<string, string>;
  labels: { member: string; month: string; hours: string; notes: string; optional: string; save: string; help: string };
  members: Array<{ id: string; name: string }>;
  choices: Array<{ value: string; label: string }>;
  period: string;
  member: string;
}) {
  const [state, action, pending] = useActionState(enterHours, null);
  return (
    <form action={action} className="space-y-4">
      <ErrorLine code={state} errors={errors} />
      <p className="text-base text-muted">{labels.help}</p>
      <label className="block font-semibold" htmlFor="member">
        {labels.member}
        <select id="member" name="member" defaultValue={member} className={`${inputClass} mt-2`}>
          {members.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block font-semibold" htmlFor="enter-period">
        {labels.month}
        <select id="enter-period" name="period" defaultValue={period} className={`${inputClass} mt-2`}>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block font-semibold" htmlFor="enter-hours">
        {labels.hours}
        <input id="enter-hours" name="hours" required inputMode="decimal" placeholder="0" className={`${inputClass} mt-2 text-center text-3xl font-semibold`} />
      </label>
      <label className="block font-semibold" htmlFor="enter-notes">
        {labels.notes} <span className="font-normal text-muted">({labels.optional})</span>
        <textarea id="enter-notes" name="notes" maxLength={500} rows={3} className={`${inputClass} mt-2 min-h-24 py-3`} />
      </label>
      <button className={`${buttonClass} w-full`} disabled={pending}>
        {labels.save}
      </button>
    </form>
  );
}

export function ProfileForm({
  errors,
  firstName,
  lastName,
  labels,
}: {
  errors: Record<string, string>;
  firstName: string;
  lastName: string;
  labels: { first: string; last: string; save: string };
}) {
  const [state, action, pending] = useActionState(saveProfile, null);
  return (
    <form action={action} className="space-y-4">
      <ErrorLine code={state} errors={errors} />
      <label className="block font-semibold" htmlFor="profile-first">
        {labels.first}
        <input id="profile-first" name="firstName" required maxLength={80} defaultValue={firstName} className={`${inputClass} mt-2`} />
      </label>
      <label className="block font-semibold" htmlFor="profile-last">
        {labels.last}
        <input id="profile-last" name="lastName" required maxLength={80} defaultValue={lastName} className={`${inputClass} mt-2`} />
      </label>
      <button className={buttonClass} disabled={pending}>
        {labels.save}
      </button>
    </form>
  );
}

export function GroupCreateForm({
  errors,
  leaders,
  labels,
}: {
  errors: Record<string, string>;
  leaders: Array<{ id: string; name: string }>;
  labels: { name: string; description: string; optional: string; leader: string; none: string; save: string };
}) {
  const [state, action, pending] = useActionState(createGroup, null);
  return (
    <form action={action} className="space-y-4">
      <ErrorLine code={state} errors={errors} />
      <label className="block font-semibold" htmlFor="group-name">
        {labels.name}
        <input id="group-name" name="name" required maxLength={80} className={`${inputClass} mt-2`} />
      </label>
      <label className="block font-semibold" htmlFor="group-description">
        {labels.description} <span className="font-normal text-muted">({labels.optional})</span>
        <textarea id="group-description" name="description" maxLength={280} rows={2} className={`${inputClass} mt-2 min-h-20 py-3`} />
      </label>
      <label className="block font-semibold" htmlFor="group-leader">
        {labels.leader}
        <select id="group-leader" name="leader" defaultValue="" className={`${inputClass} mt-2`}>
          <option value="">{labels.none}</option>
          {leaders.map((leader) => (
            <option key={leader.id} value={leader.id}>
              {leader.name}
            </option>
          ))}
        </select>
      </label>
      <button className={buttonClass} disabled={pending}>
        {labels.save}
      </button>
    </form>
  );
}

export function SettingsForm({
  errors,
  values,
  zones,
  labels,
}: {
  errors: Record<string, string>;
  values: { orgName: string; deadlineDay: number; reminderDay: number; timezone: string };
  zones: string[];
  labels: { org: string; deadline: string; reminder: string; timezone: string; help: string; save: string };
}) {
  const [state, action, pending] = useActionState(saveSettings, null);
  return (
    <form action={action} className="space-y-4">
      <ErrorLine code={state} errors={errors} />
      <p className="text-base text-muted">{labels.help}</p>
      <label className="block font-semibold" htmlFor="orgName">
        {labels.org}
        <input id="orgName" name="orgName" required maxLength={80} defaultValue={values.orgName} className={`${inputClass} mt-2`} />
      </label>
      <label className="block font-semibold" htmlFor="deadlineDay">
        {labels.deadline}
        <input id="deadlineDay" name="deadlineDay" type="number" min={1} max={28} required defaultValue={values.deadlineDay} className={`${inputClass} mt-2`} />
      </label>
      <label className="block font-semibold" htmlFor="reminderDay">
        {labels.reminder}
        <input id="reminderDay" name="reminderDay" type="number" min={1} max={28} required defaultValue={values.reminderDay} className={`${inputClass} mt-2`} />
      </label>
      <label className="block font-semibold" htmlFor="timezone">
        {labels.timezone}
        <select id="timezone" name="timezone" defaultValue={values.timezone} className={`${inputClass} mt-2`}>
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
      </label>
      <button className={buttonClass} disabled={pending}>
        {labels.save}
      </button>
    </form>
  );
}
