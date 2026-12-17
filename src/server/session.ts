import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getIdentity } from "../../cursor/identity.js";
import { asNumber, defaultReportingMonth, zonedParts } from "@/lib/domain";
import type { Locale, Profile, Role, Settings, Stage } from "@/lib/types";
import { withUser, type QueryFn } from "@/server/db";

export type Viewer =
  | { state: "signed_out" }
  | { state: "not_person" }
  | {
      state: "ready";
      stage: Stage;
      email: string;
      accountName: string;
      locale: Locale;
      profile: Profile | null;
      settings: Settings;
      unread: number;
      sample: boolean;
      period: { year: number; month: number };
    };

type Gate =
  | { state: "signed_out" }
  | { state: "not_person" }
  | { state: "person"; sub: string; stage: Stage; email: string; accountName: string };

async function gate(): Promise<Gate> {
  const identity = await getIdentity(await headers());
  if (!identity.verified || identity.kind !== "person" || typeof identity.sub !== "string") {
    return identity.verified ? { state: "not_person" } : { state: "signed_out" };
  }
  return {
    state: "person",
    sub: identity.sub,
    stage: identity.stage === "preview" ? "preview" : "production",
    email: typeof identity.email === "string" ? identity.email : "",
    accountName: typeof identity.name === "string" ? identity.name : "",
  };
}

function localeFrom(header: string | null, cookie: string | undefined, profile: Locale | null): Locale {
  if (profile) return profile;
  if (cookie === "es" || cookie === "en") return cookie;
  return header?.toLowerCase().includes("es") ? "es" : "en";
}

async function readViewer(query: QueryFn, person: Extract<Gate, { state: "person" }>, accept: string | null, langCookie: string | undefined): Promise<Viewer> {
  await query("select refresh_actor()");
  await query("select send_due_reminders()").catch(() => undefined);
  const settingsRows = await query<{ key: string; value: string }>("select key, value from settings");
  const settingsMap = Object.fromEntries(settingsRows.map((row) => [row.key, row.value]));
  const settings: Settings = {
    orgName: settingsMap.org_name || "Group Reports",
    deadlineDay: Number(settingsMap.deadline_day) || 5,
    reminderDay: Number(settingsMap.reminder_day) || 1,
    timezone: settingsMap.timezone || "America/Denver",
  };
  const rows = await query<{
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    role: Role;
    group_id: string | null;
    disabled: boolean;
    locale: Locale;
    group_name: string | null;
    group_archived: boolean | null;
    leader_first: string | null;
    leader_last: string | null;
    leader_email: string | null;
  }>(
    `select p.id, p.first_name, p.last_name, p.email, p.role, p.group_id, p.disabled, p.locale,
            g.name as group_name, g.archived as group_archived,
            l.first_name as leader_first, l.last_name as leader_last, l.email as leader_email
     from profiles p
     left join groups g on g.id = p.group_id
     left join profiles l on l.id = g.leader_id
     where p.identity_sub = app_sub()`,
  );
  const row = rows[0];
  if (row && row.email !== person.email) {
    await query("update profiles set email = $1 where id = $2", [person.email, row.id]);
  }
  const profile: Profile | null = row
    ? {
        id: row.id,
        firstName: row.first_name,
        lastName: row.last_name,
        email: person.email || row.email,
        role: row.role,
        groupId: row.group_id,
        groupName: row.group_name,
        leaderName: [row.leader_first, row.leader_last].filter(Boolean).join(" ") || null,
        leaderEmail: row.leader_email,
        groupArchived: Boolean(row.group_archived),
        disabled: row.disabled,
        locale: row.locale === "es" ? "es" : "en",
      }
    : null;
  let unread = 0;
  let sample = false;
  if (profile) {
    const count = await query<{ n: number }>(
      "select count(*)::int as n from notifications where recipient_id = $1 and read_at is null",
      [profile.id],
    );
    unread = asNumber(count[0]?.n);
    const sampleRows = await query<{ sample: boolean }>(
      "select exists(select 1 from groups where is_sample = true) as sample",
    );
    sample = Boolean(sampleRows[0]?.sample);
  }
  let period = { year: new Date().getUTCFullYear(), month: new Date().getUTCMonth() + 1 };
  try {
    period = defaultReportingMonth(zonedParts(new Date(), settings.timezone), settings.deadlineDay);
  } catch {
    period = defaultReportingMonth(zonedParts(new Date(), "UTC"), settings.deadlineDay);
  }
  return {
    state: "ready",
    stage: person.stage,
    email: person.email,
    accountName: person.accountName,
    locale: localeFrom(accept, langCookie, profile?.locale ?? null),
    profile,
    settings,
    unread,
    sample,
    period,
  };
}

export const getViewer = cache(async (): Promise<Viewer> => {
  const person = await gate();
  if (person.state !== "person") return person;
  const headerList = await headers();
  const jar = await cookies();
  return withUser(person.sub, person.stage, (query) =>
    readViewer(query, person, headerList.get("accept-language"), jar.get("gr_lang")?.value),
  );
});

export async function withViewer<T>(run: (query: QueryFn, viewer: Extract<Viewer, { state: "ready" }>) => Promise<T>): Promise<T> {
  const person = await gate();
  if (person.state !== "person") throw new Error("forbidden");
  const headerList = await headers();
  const jar = await cookies();
  return withUser(person.sub, person.stage, async (query) => {
    const viewer = await readViewer(query, person, headerList.get("accept-language"), jar.get("gr_lang")?.value);
    if (viewer.state !== "ready") throw new Error("forbidden");
    return run(query, viewer);
  });
}
