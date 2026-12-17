import { withUser, type QueryFn, type Stage } from "@/server/db";

async function asUser<T>(sub: string, stage: Stage, run: (query: QueryFn) => Promise<T>) {
  return withUser(sub, stage, async (query) => {
    await query("select refresh_actor()");
    return run(query);
  });
}

async function ensureProfile(sub: string, stage: Stage, first: string, last: string, email: string) {
  const existing = await asUser(sub, stage, (query) =>
    query<{ id: string }>("select id from profiles where identity_sub = app_sub()"),
  );
  if (existing[0]) return existing[0].id;
  const created = await asUser(sub, stage, (query) =>
    query<{ id: string }>(
      "insert into profiles (first_name, last_name, email) values ($1, $2, $3) returning id",
      [first, last, email],
    ),
  );
  return created[0]?.id ?? "";
}

function sampleHours(offset: number, month: number) {
  return Math.round((16 + offset + (month % 4) * 2.5) * 100) / 100;
}

export async function ensureSampleData(sub: string, stage: Stage) {
  const admin = await asUser(sub, stage, async (query) => {
    const rows = await query<{ id: string; role: string; group_id: string | null }>(
      "select id, role, group_id from profiles where identity_sub = app_sub()",
    );
    const profile = rows[0];
    if (!profile || profile.role !== "admin") return null;
    const existing = await query<{ n: number }>("select count(*)::int as n from groups where is_sample = true");
    if (Number(existing[0]?.n ?? 0) > 0) return null;
    return profile;
  });
  if (!admin) return;

  const maria = await ensureProfile("sample:maria", stage, "Maria", "Lopez", "maria@example.com");
  const ana = await ensureProfile("sample:ana", stage, "Ana", "Ruiz", "ana@example.com");
  const luis = await ensureProfile("sample:luis", stage, "Luis", "Ortega", "luis@example.com");
  const diego = await ensureProfile("sample:diego", stage, "Diego", "Vega", "diego@example.com");
  const sofia = await ensureProfile("sample:sofia", stage, "Sofia", "Alvarez", "sofia@example.com");
  const camila = await ensureProfile("sample:camila", stage, "Camila", "Nunez", "camila@example.com");
  if (!maria || !ana || !luis || !diego || !sofia || !camila) return;

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  await asUser(sub, stage, async (query) => {
    const north = await query<{ id: string }>(
      "insert into groups (name, description, is_sample) values ('North Team', 'Weekday volunteers', true) returning id",
    );
    const south = await query<{ id: string }>(
      "insert into groups (name, description, is_sample) values ('South Team', 'Weekend volunteers', true) returning id",
    );
    const northId = north[0]?.id;
    const southId = south[0]?.id;
    if (!northId || !southId) throw new Error("groups");
    await query("insert into group_codes (group_id, code) values ($1, 'NORTH234')", [northId]);
    await query("insert into group_codes (group_id, code) values ($1, 'SOUTH234')", [southId]);
    await query("update profiles set role = 'group_leader', group_id = $1 where id = $2", [northId, maria]);
    await query("update profiles set role = 'group_leader', group_id = $1 where id = $2", [southId, diego]);
    await query("update groups set leader_id = $1 where id = $2", [maria, northId]);
    await query("update groups set leader_id = $1 where id = $2", [diego, southId]);
    await query("update profiles set group_id = $1 where id = $2", [northId, ana]);
    await query("update profiles set group_id = $1 where id = $2", [northId, luis]);
    await query("update profiles set group_id = $1 where id = $2", [southId, sofia]);
    await query("update profiles set group_id = $1 where id = $2", [southId, camila]);
    if (!admin.group_id) await query("update profiles set group_id = $1 where id = $2", [northId, admin.id]);

    const people = [
      { id: maria, group: northId, offset: 4 },
      { id: ana, group: northId, offset: 1 },
      { id: luis, group: northId, offset: 2 },
      { id: diego, group: southId, offset: 3 },
      { id: sofia, group: southId, offset: 0 },
      ...(admin.group_id ? [] : [{ id: admin.id, group: northId, offset: 5 }]),
    ];
    for (const person of people) {
      for (let past = 1; past < month; past += 1) {
        await query(
          `insert into reports (member_id, group_id, year, month, hours, notes, status)
           values ($1, $2, $3, $4, $5, '', 'approved')`,
          [person.id, person.group, year, past, sampleHours(person.offset, past)],
        );
      }
    }
    await query(
      `insert into reports (member_id, group_id, year, month, hours, notes, status)
       values ($1, $2, $3, $4, 32, 'Full month', 'approved')`,
      [maria, northId, year, month],
    );
    await query(
      `insert into reports (member_id, group_id, year, month, hours, notes, status)
       values ($1, $2, $3, $4, 22.5, '', 'submitted')`,
      [luis, northId, year, month],
    );
    const sofiaReport = await query<{ id: string }>(
      `insert into reports (member_id, group_id, year, month, hours, notes, status)
       values ($1, $2, $3, $4, 8, 'Need to recount the last week', 'submitted') returning id`,
      [sofia, southId, year, month],
    );
    await query(
      "update reports set status = 'correction_requested', correction_note = 'Please recount the last week' where id = $1",
      [sofiaReport[0]?.id],
    );
    await query("select notify($1, 'reminder_manual', $2, $3, null, $4::jsonb)", [ana, year, month, "{}"]).catch(() => undefined);
    if (!admin.group_id) {
      await query("select notify($1, 'reminder_manual', $2, $3, null, $4::jsonb)", [admin.id, year, month, "{}"]).catch(
        () => undefined,
      );
    }
  });
}
