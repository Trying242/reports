import { withUser, type QueryFn } from "../src/server/db.ts";

const stage = "production" as const;

async function asUser<T>(sub: string, run: (query: QueryFn) => Promise<T>) {
  return withUser(sub, stage, async (query) => {
    await query("select refresh_actor()");
    return run(query);
  });
}

async function ensureProfile(sub: string, first: string, last: string, email: string) {
  const existing = await asUser(sub, (query) =>
    query<{ id: string; role: string }>("select id, role from profiles where identity_sub = app_sub()"),
  );
  if (existing[0]) return existing[0];
  const created = await asUser(sub, (query) =>
    query<{ id: string; role: string }>(
      "insert into profiles (first_name, last_name, email) values ($1, $2, $3) returning id, role",
      [first, last, email],
    ),
  );
  return created[0];
}

const dev = await ensureProfile("user:dev", "Dev", "Viewer", "dev@example.com");
if (!dev) throw new Error("seed failed");
const already = await asUser("user:dev", (query) => query<{ n: number }>("select count(*)::int as n from groups where is_sample = true"));
if (Number(already[0]?.n) > 0) {
  console.log("seed: sample data already exists");
  process.exit(0);
}

const maria = await ensureProfile("sample:maria", "Maria", "Lopez", "maria@example.com");
const ana = await ensureProfile("sample:ana", "Ana", "Ruiz", "ana@example.com");
const luis = await ensureProfile("sample:luis", "Luis", "Ortega", "luis@example.com");
const diego = await ensureProfile("sample:diego", "Diego", "Vega", "diego@example.com");
const sofia = await ensureProfile("sample:sofia", "Sofia", "Alvarez", "sofia@example.com");
const camila = await ensureProfile("sample:camila", "Camila", "Nunez", "camila@example.com");
if (!maria || !ana || !luis || !diego || !sofia || !camila) throw new Error("seed profiles failed");

await asUser("user:dev", async (query) => {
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
  await query("update profiles set role = 'group_leader', group_id = $1 where id = $2", [northId, maria.id]);
  await query("update profiles set role = 'group_leader', group_id = $1 where id = $2", [southId, diego.id]);
  await query("update groups set leader_id = $1 where id = $2", [maria.id, northId]);
  await query("update groups set leader_id = $1 where id = $2", [diego.id, southId]);
  await query("update profiles set group_id = $1 where id = $2", [northId, ana.id]);
  await query("update profiles set group_id = $1 where id = $2", [northId, luis.id]);
  await query("update profiles set group_id = $1 where id = $2", [northId, dev.id]);
  await query("update profiles set group_id = $1 where id = $2", [southId, sofia.id]);
  await query("update profiles set group_id = $1 where id = $2", [southId, camila.id]);

  const people = [
    { id: maria.id, group: northId, offset: 4 },
    { id: ana.id, group: northId, offset: 1 },
    { id: luis.id, group: northId, offset: 2 },
    { id: diego.id, group: southId, offset: 3 },
    { id: sofia.id, group: southId, offset: 0 },
    { id: dev.id, group: northId, offset: 5 },
  ];
  for (const person of people) {
    for (let month = 1; month <= 11; month += 1) {
      const hours = 16 + person.offset + (month % 4) * 2.5;
      await query(
        `insert into reports (member_id, group_id, year, month, hours, notes, status)
         values ($1, $2, 2026, $3, $4, '', 'approved')`,
        [person.id, person.group, month, hours],
      );
    }
  }
  await query(
    `insert into reports (member_id, group_id, year, month, hours, notes, status)
     values ($1, $2, 2026, 12, 32, 'Full month', 'approved')`,
    [maria.id, northId],
  );
  await query(
    `insert into reports (member_id, group_id, year, month, hours, notes, status)
     values ($1, $2, 2026, 12, 22.5, '', 'submitted')`,
    [luis.id, northId],
  );
  const sofiaReport = await query<{ id: string }>(
    `insert into reports (member_id, group_id, year, month, hours, notes, status)
     values ($1, $2, 2026, 12, 8, 'Need to recount the last week', 'submitted') returning id`,
    [sofia.id, southId],
  );
  await query("update reports set status = 'correction_requested', correction_note = 'Please recount the last week' where id = $1", [
    sofiaReport[0]?.id,
  ]);
  await query("select notify($1, 'reminder_manual', 2026, 12, null, $2::jsonb)", [ana.id, "{}"]);
  await query("select notify($1, 'reminder_manual', 2026, 12, null, $2::jsonb)", [dev.id, "{}"]);
});

console.log("seed: sample groups North Team (NORTH234) and South Team (SOUTH234)");
