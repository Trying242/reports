import { asIso, asNumber, completionPercent, searchPattern } from "@/lib/domain";
import type { ReportStatus, Role } from "@/lib/types";
import type { QueryFn } from "@/server/db";

export type ReportRow = {
  id: string;
  year: number;
  month: number;
  hours: number;
  status: ReportStatus;
  notes: string;
  correctionNote: string;
  submittedAt: string | null;
};

export type MemberRow = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  reportId: string | null;
  hours: number | null;
  status: ReportStatus | null;
  submittedAt: string | null;
  notes: string;
  correctionNote: string;
};

function report(row: Record<string, unknown>): ReportRow {
  return {
    id: String(row.id),
    year: asNumber(row.year),
    month: asNumber(row.month),
    hours: asNumber(row.hours),
    status: row.status as ReportStatus,
    notes: String(row.notes ?? ""),
    correctionNote: String(row.correction_note ?? ""),
    submittedAt: asIso(row.submitted_at),
  };
}

export async function memberReports(query: QueryFn, memberId: string): Promise<ReportRow[]> {
  const rows = await query(
    `select id, year, month, hours, status, notes, correction_note, submitted_at
     from reports where member_id = $1 order by year desc, month desc`,
    [memberId],
  );
  return rows.map(report);
}

export async function yearHours(query: QueryFn, memberId: string, year: number): Promise<number> {
  const rows = await query<{ hours: unknown }>(
    "select coalesce(sum(hours), 0) as hours from reports where member_id = $1 and year = $2",
    [memberId, year],
  );
  return asNumber(rows[0]?.hours);
}

export async function monthReport(query: QueryFn, memberId: string, year: number, month: number): Promise<ReportRow | null> {
  const rows = await query(
    `select id, year, month, hours, status, notes, correction_note, submitted_at
     from reports where member_id = $1 and year = $2 and month = $3`,
    [memberId, year, month],
  );
  return rows[0] ? report(rows[0]) : null;
}

export async function groupRoster(query: QueryFn, groupId: string, year: number, month: number, search = ""): Promise<MemberRow[]> {
  const pattern = search.trim() ? searchPattern(search) : "";
  const rows = await query(
    `select p.id, p.first_name, p.last_name, p.email,
            r.id as report_id, r.hours, r.status, r.submitted_at, r.notes, r.correction_note
     from profiles p
     left join reports r on r.member_id = p.id and r.year = $2 and r.month = $3
     where p.group_id = $1 and p.disabled = false
       and ($4 = '' or p.first_name ilike $4 escape '\\' or p.last_name ilike $4 escape '\\' or p.email ilike $4 escape '\\')
     order by p.last_name, p.first_name
     limit 300`,
    [groupId, year, month, pattern],
  );
  return rows.map((row) => ({
    id: String(row.id),
    firstName: String(row.first_name),
    lastName: String(row.last_name),
    email: String(row.email ?? ""),
    reportId: row.report_id ? String(row.report_id) : null,
    hours: row.hours == null ? null : asNumber(row.hours),
    status: (row.status as ReportStatus | null) ?? null,
    submittedAt: asIso(row.submitted_at),
    notes: String(row.notes ?? ""),
    correctionNote: String(row.correction_note ?? ""),
  }));
}

export async function groupTotals(query: QueryFn, groupId: string, year: number, month: number) {
  const rows = await query<{ members: unknown; received: unknown; month_hours: unknown; year_hours: unknown }>(
    `with people as (
       select p.id from profiles p
       join groups g on g.id = p.group_id
       where p.group_id = $1 and p.disabled = false and g.archived = false
     )
     select
       (select count(*) from people) as members,
       (select count(*) from people e join reports r on r.member_id = e.id and r.year = $2 and r.month = $3) as received,
       (select coalesce(sum(hours), 0) from reports where group_id = $1 and year = $2 and month = $3) as month_hours,
       (select coalesce(sum(hours), 0) from reports where group_id = $1 and year = $2) as year_hours`,
    [groupId, year, month],
  );
  const members = asNumber(rows[0]?.members);
  const received = asNumber(rows[0]?.received);
  return {
    members,
    received,
    missing: Math.max(0, members - received),
    monthHours: asNumber(rows[0]?.month_hours),
    yearHours: asNumber(rows[0]?.year_hours),
    completion: completionPercent(received, members),
  };
}

export async function orgTotals(query: QueryFn, year: number, month: number) {
  const rows = await query(
    `select
       (select count(*) from profiles where disabled = false and role = 'member') as members,
       (select count(*) from profiles where disabled = false and role = 'group_leader') as leaders,
       (select count(*) from groups where archived = false) as groups,
       (select coalesce(sum(hours), 0) from reports where year = $1 and month = $2) as month_hours,
       (select coalesce(sum(hours), 0) from reports where year = $1) as year_hours`,
    [year, month],
  );
  const expectedRows = await query(
    `with expected as (
       select p.id from profiles p
       join groups g on g.id = p.group_id
       where p.disabled = false and g.archived = false
     )
     select
       (select count(*) from expected) as expected,
       (select count(*) from expected e join reports r on r.member_id = e.id and r.year = $1 and r.month = $2) as received`,
    [year, month],
  );
  const expected = asNumber(expectedRows[0]?.expected);
  const received = asNumber(expectedRows[0]?.received);
  return {
    members: asNumber(rows[0]?.members),
    leaders: asNumber(rows[0]?.leaders),
    groups: asNumber(rows[0]?.groups),
    monthHours: asNumber(rows[0]?.month_hours),
    yearHours: asNumber(rows[0]?.year_hours),
    completion: completionPercent(received, expected),
    expected,
    received,
  };
}

export async function outstandingGroups(query: QueryFn, year: number, month: number) {
  const rows = await query<{ id: string; name: string; expected: unknown; received: unknown }>(
    `select g.id, g.name,
            count(p.id)::int as expected,
            count(r.id)::int as received
     from groups g
     join profiles p on p.group_id = g.id and p.disabled = false
     left join reports r on r.member_id = p.id and r.year = $1 and r.month = $2
     where g.archived = false
     group by g.id, g.name
     having count(p.id) > count(r.id)
     order by g.name`,
    [year, month],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    expected: asNumber(row.expected),
    received: asNumber(row.received),
  }));
}

export async function groupHoursChart(query: QueryFn, year: number, month: number) {
  const rows = await query<{ name: string; hours: unknown }>(
    `select g.name, coalesce(sum(r.hours), 0) as hours
     from groups g
     left join reports r on r.group_id = g.id and r.year = $1 and r.month = $2
     where g.archived = false
     group by g.id, g.name
     order by g.name`,
    [year, month],
  );
  return rows.map((row) => ({ name: row.name, hours: asNumber(row.hours) }));
}

export async function users(query: QueryFn, search: string) {
  const pattern = search.trim() ? searchPattern(search) : "";
  const rows = await query<{
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    role: Role;
    disabled: boolean;
    group_id: string | null;
    group_name: string | null;
  }>(
    `select p.id, p.first_name, p.last_name, p.email, p.role, p.disabled, p.group_id, g.name as group_name
     from profiles p
     left join groups g on g.id = p.group_id
     where ($1 = '' or p.first_name ilike $1 escape '\\' or p.last_name ilike $1 escape '\\' or p.email ilike $1 escape '\\')
     order by p.last_name, p.first_name
     limit 300`,
    [pattern],
  );
  return rows.map((row) => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    role: row.role,
    disabled: row.disabled,
    groupId: row.group_id,
    groupName: row.group_name,
  }));
}

export async function groupOptions(query: QueryFn) {
  const rows = await query<{ id: string; name: string; archived: boolean }>(
    "select id, name, archived from groups order by archived, name",
  );
  return rows;
}

export async function groups(query: QueryFn) {
  const rows = await query(
    `select g.id, g.name, g.description, g.archived, g.is_sample, g.leader_id, c.code,
            p.first_name as leader_first, p.last_name as leader_last,
            (select count(*) from profiles m where m.group_id = g.id and m.disabled = false) as members
     from groups g
     left join group_codes c on c.group_id = g.id
     left join profiles p on p.id = g.leader_id
     order by g.archived, g.name`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ""),
    archived: Boolean(row.archived),
    sample: Boolean(row.is_sample),
    leaderId: row.leader_id ? String(row.leader_id) : null,
    leaderName: [row.leader_first, row.leader_last].filter(Boolean).join(" "),
    code: row.code ? String(row.code) : "",
    members: asNumber(row.members),
  }));
}

export async function oneGroup(query: QueryFn, id: string) {
  const all = await groups(query);
  return all.find((group) => group.id === id) ?? null;
}

export async function notifications(query: QueryFn, profileId: string) {
  const rows = await query<{
    id: string;
    kind: string;
    year: number | null;
    month: number | null;
    created_at: unknown;
    read_at: unknown;
  }>(
    `select id, kind, year, month, created_at, read_at
     from notifications where recipient_id = $1
     order by created_at desc limit 50`,
    [profileId],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    year: row.year,
    month: row.month,
    createdAt: asIso(row.created_at),
    readAt: asIso(row.read_at),
  }));
}

export async function auditLog(query: QueryFn) {
  const rows = await query(
    `select a.created_at, a.action, a.detail, p.first_name, p.last_name
     from audit_log a
     left join profiles p on p.id = a.actor_id
     order by a.created_at desc
     limit 100`,
  );
  return rows.map((row) => ({
    createdAt: asIso(row.created_at),
    action: String(row.action),
    detail: row.detail,
    name: [row.first_name, row.last_name].filter(Boolean).join(" ") || "—",
  }));
}

export async function leaderChoices(query: QueryFn) {
  const rows = await query<{ id: string; first_name: string; last_name: string; role: Role }>(
    `select id, first_name, last_name, role from profiles
     where disabled = false and role in ('member', 'group_leader', 'admin')
     order by last_name, first_name limit 300`,
  );
  return rows.map((row) => ({ id: row.id, name: `${row.first_name} ${row.last_name}`, role: row.role }));
}
