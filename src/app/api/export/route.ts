import { getIdentity } from "../../../../cursor/identity.js";
import { asNumber, formatHours } from "@/lib/domain";
import { dictionary, monthName } from "@/lib/i18n";
import type { Locale } from "@/lib/types";
import { withUser, type QueryFn, type Stage } from "@/server/db";
import { buildCsv, buildPdf } from "@/server/export-doc";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function fileName(scope: string, year: number, month: number | null, format: "csv" | "pdf") {
  const monthPart = month ? `-${String(month).padStart(2, "0")}` : "";
  return `group-reports-${scope}-${year}${monthPart}.${format}`;
}

export async function GET(request: Request) {
  const identity = await getIdentity(request);
  if (!identity.verified || identity.kind !== "person" || typeof identity.sub !== "string") {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  const stage: Stage = identity.stage === "preview" ? "preview" : "production";
  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "pdf" ? "pdf" : "csv";
  const scope = url.searchParams.get("scope") ?? "self";
  const year = Number(url.searchParams.get("year"));
  const monthParam = url.searchParams.get("month");
  const month = monthParam ? Number(monthParam) : null;
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || (month !== null && (!Number.isInteger(month) || month < 1 || month > 12))) {
    return new Response("Bad request", { status: 400 });
  }
  if (!["self", "group", "org", "member"].includes(scope)) return new Response("Bad request", { status: 400 });

  try {
    const result = await withUser(identity.sub, stage, async (query) => {
      await query("select refresh_actor()");
      const profiles = await query<{ id: string; role: string; group_id: string | null; locale: Locale; disabled: boolean }>(
        "select id, role, group_id, locale, disabled from profiles where identity_sub = app_sub()",
      );
      const profile = profiles[0];
      if (!profile || profile.disabled) return null;
      const locale: Locale = profile.locale === "es" ? "es" : "en";
      const copy = dictionary(locale);
      let groupId = url.searchParams.get("group");
      let memberId = url.searchParams.get("member");
      if (scope === "org" && profile.role !== "admin") return "forbidden" as const;
      if (scope === "member" && profile.role !== "admin") return "forbidden" as const;
      if (scope === "group" && profile.role === "member") return "forbidden" as const;
      if (scope === "group" && profile.role === "group_leader") groupId = profile.group_id;
      if (scope === "self") memberId = profile.id;
      if (scope === "group" && !groupId) return "forbidden" as const;
      if (scope === "member" && !memberId) return "forbidden" as const;

      const headers = month
        ? [copy.member, copy.email, copy.month, copy.hours, copy.statusLabel, copy.notes]
        : [copy.member, ...copy.monthsShort.slice(1), copy.total];
      let rows: string[][] = [];
      let title = copy.appName;
      if (scope === "self" || scope === "member") {
        const people = await query<{ first_name: string; last_name: string; email: string }>(
          "select first_name, last_name, email from profiles where id = $1",
          [memberId],
        );
        const person = people[0];
        if (!person) return "forbidden" as const;
        title = `${person.first_name} ${person.last_name}`;
        rows = await memberRows(query, copy, locale, String(memberId), year, month, `${person.first_name} ${person.last_name}`, person.email);
      } else if (scope === "group") {
        const groups = await query<{ name: string }>("select name from groups where id = $1", [groupId]);
        if (!groups[0]) return "forbidden" as const;
        title = groups[0].name;
        rows = month
          ? await groupMonthRows(query, copy, locale, String(groupId), year, month)
          : await groupYearRows(query, locale, String(groupId), year);
      } else {
        title = copy.allGroups;
        rows = month ? await orgMonthRows(query, locale, year, month) : await orgYearRows(query, locale, year);
        if (month) headers.splice(0, headers.length, copy.group, copy.members, copy.received, copy.missing, copy.hours);
      }
      const subtitle = month ? `${monthName(locale, month)} ${year}` : String(year);
      const body = format === "pdf" ? await buildPdf(title, subtitle, headers, rows) : buildCsv(headers, rows);
      return { body, format, name: fileName(scope, year, month, format) };
    });
    if (result === "forbidden" || result === null) return new Response("Forbidden", { status: 403 });
    const bytes = typeof result.body === "string" ? result.body : result.body;
    return new Response(typeof bytes === "string" ? bytes : Buffer.from(bytes), {
      headers: {
        "content-type": result.format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${result.name}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch {
    return new Response("Export failed", { status: 400 });
  }
}

async function memberRows(query: QueryFn, copy: ReturnType<typeof dictionary>, locale: Locale, memberId: string, year: number, month: number | null, name: string, email: string) {
  if (month) {
    const rows = await query<{ hours: unknown; status: string; notes: string }>(
      "select hours, status, notes from reports where member_id = $1 and year = $2 and month = $3",
      [memberId, year, month],
    );
    const row = rows[0];
    if (!row) return [[name, email, monthName(locale, month), "", copy.status.not_submitted, ""]];
    return [[name, email, monthName(locale, month), formatHours(asNumber(row.hours), locale), copy.status[row.status as keyof typeof copy.status] ?? row.status, row.notes]];
  }
  const rows = await query<{ month: number; hours: unknown }>("select month, hours from reports where member_id = $1 and year = $2", [memberId, year]);
  const byMonth = new Map(rows.map((row) => [asNumber(row.month), asNumber(row.hours)]));
  const cells = [name];
  let total = 0;
  for (let index = 1; index <= 12; index += 1) {
    const hours = byMonth.get(index) ?? 0;
    total += hours;
    cells.push(formatHours(hours, locale));
  }
  cells.push(formatHours(total, locale));
  return [cells];
}

async function groupMonthRows(query: QueryFn, copy: ReturnType<typeof dictionary>, locale: Locale, groupId: string, year: number, month: number) {
  const rows = await query<{ first_name: string; last_name: string; email: string; hours: unknown; status: string | null; notes: string | null }>(
    `select p.first_name, p.last_name, p.email, r.hours, r.status, r.notes
     from profiles p
     left join reports r on r.member_id = p.id and r.year = $2 and r.month = $3
     where p.group_id = $1 and p.disabled = false
     order by p.last_name, p.first_name`,
    [groupId, year, month],
  );
  return rows.map((row) => [
    `${row.first_name} ${row.last_name}`,
    row.email,
    monthName(locale, month),
    row.hours == null ? "" : formatHours(asNumber(row.hours), locale),
    row.status ? (copy.status[row.status as keyof typeof copy.status] ?? row.status) : copy.status.not_submitted,
    row.notes ?? "",
  ]);
}

async function groupYearRows(query: QueryFn, locale: Locale, groupId: string, year: number) {
  const rows = await query<{ id: string; first_name: string; last_name: string; month: number | null; hours: unknown }>(
    `select p.id, p.first_name, p.last_name, r.month, r.hours
     from profiles p
     left join reports r on r.member_id = p.id and r.year = $2
     where p.group_id = $1 and p.disabled = false
     order by p.last_name, p.first_name`,
    [groupId, year],
  );
  const people = new Map<string, { name: string; months: number[] }>();
  for (const row of rows) {
    const current = people.get(String(row.id)) ?? { name: `${row.first_name} ${row.last_name}`, months: Array(12).fill(0) };
    if (row.month) current.months[asNumber(row.month) - 1] += asNumber(row.hours);
    people.set(String(row.id), current);
  }
  return [...people.values()].map((person) => {
    const total = person.months.reduce((sum, hours) => sum + hours, 0);
    return [person.name, ...person.months.map((hours) => formatHours(hours, locale)), formatHours(total, locale)];
  });
}

async function orgMonthRows(query: QueryFn, locale: Locale, year: number, month: number) {
  const rows = await query<{ name: string; expected: unknown; received: unknown; hours: unknown }>(
    `select g.name,
            count(p.id)::int as expected,
            count(r.id)::int as received,
            coalesce(sum(r.hours), 0) as hours
     from groups g
     left join profiles p on p.group_id = g.id and p.disabled = false
     left join reports r on r.member_id = p.id and r.year = $1 and r.month = $2
     where g.archived = false
     group by g.id, g.name
     order by g.name`,
    [year, month],
  );
  return rows.map((row) => {
    const expected = asNumber(row.expected);
    const received = asNumber(row.received);
    return [row.name, String(expected), String(received), String(Math.max(0, expected - received)), formatHours(asNumber(row.hours), locale)];
  });
}

async function orgYearRows(query: QueryFn, locale: Locale, year: number) {
  const rows = await query<{ id: string; name: string; month: number | null; hours: unknown }>(
    `select g.id, g.name, r.month, coalesce(sum(r.hours), 0) as hours
     from groups g
     left join reports r on r.group_id = g.id and r.year = $1
     where g.archived = false
     group by g.id, g.name, r.month
     order by g.name`,
    [year],
  );
  const groups = new Map<string, { name: string; months: number[] }>();
  for (const row of rows) {
    const current = groups.get(String(row.id)) ?? { name: row.name, months: Array(12).fill(0) };
    if (row.month) current.months[asNumber(row.month) - 1] = asNumber(row.hours);
    groups.set(String(row.id), current);
  }
  return [...groups.values()].map((group) => {
    const total = group.months.reduce((sum, hours) => sum + hours, 0);
    return [group.name, ...group.months.map((hours) => formatHours(hours, locale)), formatHours(total, locale)];
  });
}
