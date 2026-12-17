"use server";

import { randomInt } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getIdentity } from "../../cursor/identity.js";
import {
  invitationCode,
  isTimeZone,
  monthChoices,
  parseHours,
  pathFromUrl,
  defaultReportingMonth,
  zonedParts,
} from "@/lib/domain";
import { withUser, type QueryFn, type Stage } from "@/server/db";
import { errorCode, type ErrorCode } from "@/server/errors";
import { ensureSampleData } from "@/server/sample";
import { correctionInput, groupInput, profileInput, settingsInput } from "@/server/validate";

export type ActionState = { error: ErrorCode } | null;

function isRedirect(error: unknown) {
  return typeof error === "object" && error !== null && "digest" in error && String((error as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
}

async function actor() {
  const identity = await getIdentity(await headers());
  if (!identity.verified || identity.kind !== "person" || typeof identity.sub !== "string") return null;
  return {
    sub: identity.sub,
    stage: (identity.stage === "preview" ? "preview" : "production") as Stage,
    email: typeof identity.email === "string" ? identity.email : "",
  };
}

type ActorProfile = { id: string; role: "member" | "group_leader" | "admin"; groupId: string | null };

async function change<T>(run: (query: QueryFn, profile: ActorProfile) => Promise<T>): Promise<T> {
  const who = await actor();
  if (!who) throw new Error("forbidden");
  return withUser(who.sub, who.stage, async (query) => {
    await query("select refresh_actor()");
    const rows = await query<{ id: string; role: ActorProfile["role"]; group_id: string | null; disabled: boolean }>(
      "select id, role, group_id, disabled from profiles where identity_sub = app_sub()",
    );
    const profile = rows[0];
    if (!profile || profile.disabled) throw new Error("forbidden");
    return run(query, { id: profile.id, role: profile.role, groupId: profile.group_id });
  });
}

async function go(notice: string, error?: unknown): Promise<never> {
  if (error && isRedirect(error)) throw error;
  const next = pathFromUrl((await headers()).get("referer"));
  const url = new URL(next, "http://group-reports.local");
  if (error) {
    url.searchParams.set("error", errorCode(error));
    url.searchParams.delete("notice");
  } else {
    url.searchParams.set("notice", notice);
    url.searchParams.delete("error");
  }
  redirect(`${url.pathname}${url.search}`);
}

async function reportingMonth(query: QueryFn) {
  const rows = await query<{ key: string; value: string }>("select key, value from settings");
  const map = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const deadline = Number(map.deadline_day) || 5;
  const timezone = map.timezone || "UTC";
  try {
    return defaultReportingMonth(zonedParts(new Date(), timezone), deadline);
  } catch {
    return defaultReportingMonth(zonedParts(new Date(), "UTC"), deadline);
  }
}

export async function setTheme(formData: FormData) {
  const theme = formData.get("theme") === "dark" ? "dark" : "light";
  const jar = await cookies();
  jar.set("gr_theme", theme, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 400 });
  redirect(pathFromUrl((await headers()).get("referer")));
}

export async function setLocale(formData: FormData) {
  const locale = formData.get("locale") === "es" ? "es" : "en";
  const jar = await cookies();
  jar.set("gr_lang", locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 400 });
  const who = await actor();
  if (who) {
    await withUser(who.sub, who.stage, async (query) => {
      await query("select refresh_actor()");
      await query("update profiles set locale = $1 where identity_sub = app_sub()", [locale]);
    }).catch(() => undefined);
  }
  redirect(pathFromUrl((await headers()).get("referer")));
}

export async function createProfile(prevOrForm: ActionState | FormData, maybeForm?: FormData): Promise<ActionState> {
  const formData = prevOrForm instanceof FormData ? prevOrForm : maybeForm;
  const direct = prevOrForm instanceof FormData;
  if (!formData) return { error: "invalid_name" };
  const parsed = profileInput.safeParse({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
  });
  if (!parsed.success) {
    if (direct) redirect("/welcome?error=invalid_name");
    return { error: "invalid_name" };
  }
  const who = await actor();
  if (!who) {
    if (direct) redirect("/welcome?error=forbidden");
    return { error: "forbidden" };
  }
  const locale = formData.get("locale") === "es" ? "es" : "en";
  try {
    await withUser(who.sub, who.stage, async (query) => {
      await query("select refresh_actor()");
      const existing = await query("select id from profiles where identity_sub = app_sub()");
      if (existing.length > 0) return;
      await query("insert into profiles (first_name, last_name, email, locale) values ($1, $2, $3, $4)", [
        parsed.data.firstName,
        parsed.data.lastName,
        who.email,
        locale,
      ]);
    });
  } catch (error) {
    if (isRedirect(error)) throw error;
    if (direct) redirect(`/welcome?error=${errorCode(error)}`);
    return { error: errorCode(error) };
  }
  await ensureSampleData(who.sub, who.stage).catch((error: unknown) => {
    console.error("group-reports sample", error instanceof Error ? error.message : "failed");
  });
  const jar = await cookies();
  jar.set("gr_lang", locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 400 });
  redirect("/");
}

export async function bootstrapSamples() {
  const who = await actor();
  if (!who) return;
  await ensureSampleData(who.sub, who.stage);
}

export async function saveProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = profileInput.safeParse({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
  });
  if (!parsed.success) return { error: "invalid_name" };
  try {
    await change(async (query, profile) => {
      await query("update profiles set first_name = $1, last_name = $2 where id = $3", [
        parsed.data.firstName,
        parsed.data.lastName,
        profile.id,
      ]);
    });
  } catch (error) {
    if (isRedirect(error)) throw error;
    return { error: errorCode(error) };
  }
  redirect("/profile?notice=saved");
}

export async function joinGroup(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const code = String(formData.get("code") ?? "");
  try {
    await change(async (query, profile) => {
      await query("select join_with_code($1)", [code]);
      await query("select refresh_actor()");
      const mine = await query<{ group_id: string }>("select group_id from profiles where id = $1", [profile.id]);
      const groupId = mine[0]?.group_id;
      if (!groupId) return;
      const leaders = await query<{ leader_id: string | null }>("select leader_id from groups where id = $1", [groupId]);
      const leaderId = leaders[0]?.leader_id;
      if (leaderId) await query("select notify($1, 'joined', null, null, null, $2::jsonb)", [leaderId, "{}"]);
    });
  } catch (error) {
    if (isRedirect(error)) throw error;
    return { error: errorCode(error) };
  }
  redirect("/?notice=joined");
}

function readPeriod(formData: FormData) {
  const period = String(formData.get("period") ?? "");
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (match) return { year: Number(match[1]), month: Number(match[2]) };
  return { year: Number(formData.get("year")), month: Number(formData.get("month")) };
}

export async function submitHours(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const hours = parseHours(String(formData.get("hours") ?? ""));
  const { year, month } = readPeriod(formData);
  const notes = String(formData.get("notes") ?? "").trim();
  if (hours === null || notes.length > 500) return { error: "invalid_hours" };
  if (!Number.isInteger(year) || !Number.isInteger(month)) return { error: "invalid_setting" };
  try {
    await change(async (query, profile) => {
      if (!profile.groupId) throw new Error("needs_group");
      const anchor = await reportingMonth(query);
      const allowed = monthChoices(anchor, 18);
      if (!allowed.some((item) => item.year === year && item.month === month)) throw new Error("invalid_setting");
      const existing = await query<{ id: string; status: string }>(
        "select id, status from reports where member_id = $1 and year = $2 and month = $3",
        [profile.id, year, month],
      );
      let reportId = existing[0]?.id;
      if (existing[0]?.status === "approved") throw new Error("forbidden");
      if (reportId) {
        await query("update reports set hours = $1, notes = $2, status = 'submitted' where id = $3", [hours, notes, reportId]);
      } else {
        const inserted = await query<{ id: string }>(
          `insert into reports (member_id, group_id, year, month, hours, notes, status)
           values ($1, $2, $3, $4, $5, $6, 'submitted') returning id`,
          [profile.id, profile.groupId, year, month, hours, notes],
        );
        reportId = inserted[0]?.id;
      }
      const leaders = await query<{ leader_id: string | null }>("select leader_id from groups where id = $1", [profile.groupId]);
      const leaderId = leaders[0]?.leader_id;
      if (leaderId && leaderId !== profile.id) {
        await query("select notify($1, 'submitted_leader', $2, $3, $4, $5::jsonb)", [leaderId, year, month, reportId, "{}"]);
      }
      await query("select notify($1, 'submitted_member', $2, $3, $4, $5::jsonb)", [profile.id, year, month, reportId, "{}"]);
    });
  } catch (error) {
    if (isRedirect(error)) throw error;
    return { error: errorCode(error) };
  }
  redirect("/?notice=submitted");
}

export async function enterHours(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const hours = parseHours(String(formData.get("hours") ?? ""));
  const { year, month } = readPeriod(formData);
  const notes = String(formData.get("notes") ?? "").trim();
  const memberId = String(formData.get("member") ?? "");
  if (hours === null || notes.length > 500) return { error: "invalid_hours" };
  try {
    await change(async (query, profile) => {
      if (profile.role === "member") throw new Error("forbidden");
      const people = await query<{ id: string; group_id: string | null }>(
        "select id, group_id from profiles where id = $1 and disabled = false",
        [memberId],
      );
      const member = people[0];
      if (!member?.group_id) throw new Error("needs_group");
      if (profile.role === "group_leader" && member.group_id !== profile.groupId) throw new Error("forbidden");
      const inserted = await query<{ id: string }>(
        `insert into reports (member_id, group_id, year, month, hours, notes, status)
         values ($1, $2, $3, $4, $5, $6, 'approved') returning id`,
        [member.id, member.group_id, year, month, hours, notes],
      );
      await query("select notify($1, 'approved', $2, $3, $4, $5::jsonb)", [member.id, year, month, inserted[0]?.id, "{}"]);
    });
  } catch (error) {
    if (isRedirect(error)) throw error;
    return { error: errorCode(error) };
  }
  redirect("/?notice=entered");
}

async function leaderOrAdmin(query: QueryFn, profile: ActorProfile, reportId: string) {
  if (profile.role === "member") throw new Error("forbidden");
  const rows = await query<{ id: string; member_id: string; year: number; month: number; group_id: string }>(
    "select id, member_id, year, month, group_id from reports where id = $1",
    [reportId],
  );
  const report = rows[0];
  if (!report) throw new Error("forbidden");
  if (profile.role === "group_leader" && report.group_id !== profile.groupId) throw new Error("forbidden");
  return report;
}

export async function approveReport(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  try {
    await change(async (query, profile) => {
      const report = await leaderOrAdmin(query, profile, id);
      await query("update reports set status = 'approved' where id = $1", [id]);
      await query("select notify($1, 'approved', $2, $3, $4, $5::jsonb)", [report.member_id, report.year, report.month, id, "{}"]);
    });
    await go("approved");
  } catch (error) {
    await go("", error);
  }
}

export async function requestCorrection(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const parsed = correctionInput.safeParse({ note: formData.get("note") });
  if (!parsed.success) {
    await go("", new Error("correction_note_required"));
  }
  try {
    await change(async (query, profile) => {
      const report = await leaderOrAdmin(query, profile, id);
      await query("update reports set status = 'correction_requested', correction_note = $1 where id = $2", [
        parsed.data?.note,
        id,
      ]);
      await query("select notify($1, 'correction', $2, $3, $4, $5::jsonb)", [report.member_id, report.year, report.month, id, "{}"]);
    });
    await go("correction");
  } catch (error) {
    await go("", error);
  }
}

export async function correctHours(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const hours = parseHours(String(formData.get("hours") ?? ""));
  if (hours === null) {
    await go("", new Error("invalid_hours"));
  }
  try {
    await change(async (query, profile) => {
      const report = await leaderOrAdmin(query, profile, id);
      await query("update reports set hours = $1 where id = $2", [hours, id]);
      await query("select notify($1, 'hours_corrected', $2, $3, $4, $5::jsonb)", [
        report.member_id,
        report.year,
        report.month,
        id,
        "{}",
      ]);
    });
    await go("saved");
  } catch (error) {
    await go("", error);
  }
}

export async function remindOne(formData: FormData) {
  const memberId = String(formData.get("member") ?? "");
  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  try {
    await change(async (query, profile) => {
      if (profile.role === "member") throw new Error("forbidden");
      await query("select notify($1, 'reminder_manual', $2, $3, null, $4::jsonb)", [memberId, year, month, "{}"]);
    });
    await go("reminded");
  } catch (error) {
    await go("", error);
  }
}

export async function remindGroup(formData: FormData) {
  const groupId = String(formData.get("group") ?? "");
  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  try {
    await change(async (query, profile) => {
      const target = profile.role === "admin" ? groupId : profile.groupId;
      if (!target) throw new Error("forbidden");
      await query("select remind_group($1, $2, $3)", [target, year, month]);
    });
    await go("reminded");
  } catch (error) {
    await go("", error);
  }
}

export async function remindAll(formData: FormData) {
  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  try {
    await change(async (query, profile) => {
      if (profile.role !== "admin") throw new Error("forbidden");
      const groups = await query<{ id: string }>("select id from groups where archived = false");
      for (const group of groups) {
        await query("select remind_group($1, $2, $3)", [group.id, year, month]);
      }
    });
    await go("reminded");
  } catch (error) {
    await go("", error);
  }
}

async function putLeader(query: QueryFn, groupId: string, leaderId: string) {
  const current = await query<{ leader_id: string | null }>("select leader_id from groups where id = $1", [groupId]);
  const previous = current[0]?.leader_id ?? null;
  if (leaderId === "") {
    await query("update groups set leader_id = null where id = $1", [groupId]);
  } else {
    const people = await query<{ id: string; role: string }>("select id, role from profiles where id = $1 and disabled = false", [
      leaderId,
    ]);
    const person = people[0];
    if (!person) throw new Error("forbidden");
    if (person.role === "member" || person.role === "group_leader") {
      await query("update profiles set role = 'group_leader', group_id = $1 where id = $2", [groupId, leaderId]);
    }
    await query("update groups set leader_id = $1 where id = $2", [leaderId, groupId]);
  }
  if (previous && previous !== leaderId) {
    const still = await query("select id from groups where leader_id = $1 and archived = false", [previous]);
    if (still.length === 0) {
      await query("update profiles set role = 'member' where id = $1 and role = 'group_leader'", [previous]);
    }
  }
}

export async function createGroup(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = groupInput.safeParse({
    name: formData.get("name"),
    description: formData.get("description") ?? "",
  });
  if (!parsed.success) return { error: "invalid_name" };
  const leader = String(formData.get("leader") ?? "");
  try {
    await change(async (query, profile) => {
      if (profile.role !== "admin") throw new Error("forbidden");
      const created = await query<{ id: string }>("insert into groups (name, description) values ($1, $2) returning id", [
        parsed.data.name,
        parsed.data.description,
      ]);
      const id = created[0]?.id;
      if (!id) throw new Error("generic");
      await query("insert into group_codes (group_id, code) values ($1, $2)", [id, invitationCode((max) => randomInt(max))]);
      if (leader) await putLeader(query, id, leader);
    });
  } catch (error) {
    if (isRedirect(error)) throw error;
    return { error: errorCode(error) };
  }
  redirect("/admin/groups?notice=created");
}

export async function updateGroup(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const parsed = groupInput.safeParse({
    name: formData.get("name"),
    description: formData.get("description") ?? "",
  });
  if (!parsed.success) {
    await go("", new Error("invalid_name"));
  }
  try {
    await change(async (query, profile) => {
      if (profile.role !== "admin") throw new Error("forbidden");
      await query("update groups set name = $1, description = $2, archived = $3 where id = $4", [
        parsed.data?.name,
        parsed.data?.description,
        formData.get("archived") === "on",
        id,
      ]);
      await putLeader(query, id, String(formData.get("leader") ?? ""));
    });
    await go("saved");
  } catch (error) {
    await go("", error);
  }
}

export async function regenerateCode(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  try {
    await change(async (query, profile) => {
      if (profile.role !== "admin") throw new Error("forbidden");
      await query("update group_codes set code = $1 where group_id = $2", [invitationCode((max) => randomInt(max)), id]);
    });
    await go("code");
  } catch (error) {
    await go("", error);
  }
}

export async function updateUser(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const requested = formData.get("role") === "admin" ? "admin" : formData.get("role") === "group_leader" ? "group_leader" : "member";
  const disabled = formData.get("disabled") === "on";
  const groupId = String(formData.get("groupId") ?? "");
  try {
    await change(async (query, profile) => {
      if (profile.role !== "admin") throw new Error("forbidden");
      const leading = await query<{ id: string }>("select id from groups where leader_id = $1 and archived = false", [id]);
      if (requested === "group_leader") {
        const current = await query<{ group_id: string | null }>("select group_id from profiles where id = $1", [id]);
        const currentGroup = current[0]?.group_id ?? "";
        if (groupId !== currentGroup) throw new Error("is_leader");
        await query("update profiles set disabled = $1 where id = $2", [disabled, id]);
        return;
      }
      if (requested === "member") {
        await query("update groups set leader_id = null where leader_id = $1", [id]);
      } else if (leading[0] && groupId && leading[0].id !== groupId) {
        throw new Error("is_leader");
      }
      if (groupId) {
        await query("update profiles set role = $1, disabled = $2, group_id = $3 where id = $4", [requested, disabled, groupId, id]);
      } else {
        await query("update profiles set role = $1, disabled = $2, group_id = null where id = $3", [requested, disabled, id]);
      }
    });
    await go("saved");
  } catch (error) {
    await go("", error);
  }
}

export async function saveSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = settingsInput.safeParse({
    orgName: formData.get("orgName"),
    deadlineDay: formData.get("deadlineDay"),
    reminderDay: formData.get("reminderDay"),
    timezone: formData.get("timezone"),
  });
  if (!parsed.success) return { error: "invalid_setting" };
  if (parsed.data.reminderDay > parsed.data.deadlineDay) return { error: "reminder_after_deadline" };
  if (!isTimeZone(parsed.data.timezone) || !["America/Denver", "America/Chicago", "America/Los_Angeles", "America/New_York", "America/Phoenix", "America/Mexico_City", "America/Bogota", "America/Sao_Paulo", "Europe/Madrid", "Europe/London", "UTC"].includes(parsed.data.timezone)) {
    return { error: "invalid_timezone" };
  }
  try {
    await change(async (query, profile) => {
      if (profile.role !== "admin") throw new Error("forbidden");
      const pairs: Array<[string, string]> = [
        ["org_name", parsed.data.orgName],
        ["deadline_day", String(parsed.data.deadlineDay)],
        ["reminder_day", String(parsed.data.reminderDay)],
        ["timezone", parsed.data.timezone],
      ];
      for (const [key, value] of pairs) {
        await query("update settings set value = $1 where key = $2", [value, key]);
      }
    });
  } catch (error) {
    if (isRedirect(error)) throw error;
    return { error: errorCode(error) };
  }
  redirect("/admin/settings?notice=saved");
}

export async function markRead(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  try {
    await change(async (query) => {
      await query("update notifications set read_at = now() where id = $1", [id]);
    });
    await go("read");
  } catch (error) {
    await go("", error);
  }
}

export async function markAllRead() {
  try {
    await change(async (query, profile) => {
      await query("update notifications set read_at = now() where recipient_id = $1 and read_at is null", [profile.id]);
    });
    await go("read");
  } catch (error) {
    await go("", error);
  }
}
