import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { errorCode } from "../src/server/errors";
import { withUser, type QueryFn, type Stage } from "../src/server/db";

const stage: Stage = "production";

async function asUser<T>(sub: string, run: (query: QueryFn) => Promise<T>, dataStage: Stage = stage): Promise<T> {
  return withUser(sub, dataStage, async (query) => {
    await query("select refresh_actor()");
    return run(query);
  });
}

describe("row access", () => {
  it("separates members, leaders, and administrators", async () => {
    const adminId = await asUser("user:admin", async (query) => {
      const rows = await query<{ id: string; role: string }>(
        "insert into profiles (first_name, last_name, email) values ('Ada', 'Admin', 'ada@example.com') returning id, role",
      );
      return rows[0];
    });
    assert.equal(adminId?.role, "admin");

    const member = await asUser("user:ana", async (query) => {
      const rows = await query<{ id: string; role: string }>(
        "insert into profiles (first_name, last_name, email) values ('Ana', 'Ruiz', 'ana@example.com') returning id, role",
      );
      return rows[0];
    });
    assert.equal(member?.role, "member");

    const leader = await asUser("user:maria", async (query) => {
      const rows = await query<{ id: string }>(
        "insert into profiles (first_name, last_name, email) values ('Maria', 'Lopez', 'maria@example.com') returning id",
      );
      return rows[0];
    });
    const outsider = await asUser("user:luis", async (query) => {
      const rows = await query<{ id: string }>(
        "insert into profiles (first_name, last_name, email) values ('Luis', 'Ortega', 'luis@example.com') returning id",
      );
      return rows[0];
    });
    assert.ok(adminId && member && leader && outsider);

    const group = await asUser("user:admin", async (query) => {
      await query("select refresh_actor()");
      const created = await query<{ id: string }>(
        "insert into groups (name, description) values ('North Team', 'Sample') returning id",
      );
      const groupId = created[0]?.id;
      assert.ok(groupId);
      await query("insert into group_codes (group_id, code) values ($1, 'NORTH234')", [groupId]);
      await query("update profiles set role = 'group_leader', group_id = $1 where id = $2", [groupId, leader.id]);
      await query("update groups set leader_id = $1 where id = $2", [leader.id, groupId]);
      return groupId;
    });

    const joined = await asUser("user:ana", async (query) => {
      const rows = await query<{ join_with_code: string }>("select join_with_code($1)", ["north234"]);
      return rows[0]?.join_with_code;
    });
    assert.equal(joined, group);

    await asUser("user:luis", async (query) => {
      await query("select join_with_code($1)", ["NORTH234"]);
    });

    await assert.rejects(
      () => asUser("user:ana", async (query) => query("select join_with_code($1)", ["NORTH234"])),
      (error: unknown) => errorCode(error) === "already_in_group",
    );

    const report = await asUser("user:ana", async (query) => {
      const rows = await query<{ id: string; hours: string }>(
        `insert into reports (member_id, group_id, year, month, hours, notes, status)
         values ($1, $2, 2026, 12, 10.5, 'Clinic days', 'submitted') returning id, hours`,
        [member.id, group],
      );
      return rows[0];
    });
    assert.equal(Number(report?.hours), 10.5);

    await asUser("user:ana", async (query) => {
      await query(
        `insert into reports (member_id, group_id, year, month, hours, notes, status)
         values ($1, $2, 2026, 11, 0, '', 'submitted')`,
        [member.id, group],
      );
    });

    await assert.rejects(
      () =>
        asUser("user:ana", async (query) =>
          query(
            `insert into reports (member_id, group_id, year, month, hours, notes, status)
             values ($1, $2, 2026, 12, 4, '', 'submitted')`,
            [member.id, group],
          ),
        ),
      (error: unknown) => errorCode(error) === "duplicate",
    );

    const anaSees = await asUser("user:ana", async (query) => query("select id from reports"));
    assert.equal(anaSees.length, 2);

    const leaderSees = await asUser("user:maria", async (query) => query<{ member_id: string }>("select member_id from reports"));
    assert.equal(leaderSees.length, 2);

    const outsiderSees = await asUser("user:luis", async (query) =>
      query("select id from reports where member_id = $1", [member.id]),
    );
    assert.equal(outsiderSees.length, 0);

    const codesForMember = await asUser("user:ana", async (query) => query("select code from group_codes"));
    assert.equal(codesForMember.length, 0);

    const codesForLeader = await asUser("user:maria", async (query) => query<{ code: string }>("select code from group_codes"));
    assert.equal(codesForLeader[0]?.code, "NORTH234");

    await asUser("user:ana", async (query) => query("update profiles set role = 'admin' where identity_sub = 'user:ana'"));
    const anaRole = await asUser("user:ana", async (query) =>
      query<{ role: string }>("select role from profiles where identity_sub = 'user:ana'"),
    );
    assert.equal(anaRole[0]?.role, "member");

    await asUser("user:maria", async (query) => {
      await query(
        "update reports set status = 'approved' where member_id = $1 and year = 2026 and month = 12",
        [member.id],
      );
    });
    await assert.rejects(
      () =>
        asUser("user:ana", async (query) =>
          query("update reports set hours = 12 where member_id = $1 and year = 2026 and month = 12", [member.id]),
        ),
      (error: unknown) => errorCode(error) === "forbidden",
    );

    await asUser("user:maria", async (query) => {
      await query(
        "update reports set status = 'correction_requested', correction_note = 'Please recount' where member_id = $1 and year = 2026 and month = 11",
        [member.id],
      );
    });
    await asUser("user:ana", async (query) => {
      await query("update reports set hours = 1.25, notes = 'Corrected', status = 'submitted' where member_id = $1 and year = 2026 and month = 11", [
        member.id,
      ]);
    });

    await asUser("user:admin", async (query) => {
      await query("update reports set hours = 11 where member_id = $1 and year = 2026 and month = 12", [member.id]);
    });
    const audit = await asUser("user:admin", async (query) => query("select action from audit_log"));
    assert.ok(audit.length > 0);
    const hiddenAudit = await asUser("user:ana", async (query) => query("select action from audit_log"));
    assert.equal(hiddenAudit.length, 0);

    const preview = await asUser(
      "user:admin",
      async (query) => query("select id from profiles"),
      "preview",
    );
    assert.equal(preview.length, 0);

    const leaderVisible = await asUser("user:ana", async (query) =>
      query<{ first_name: string }>("select first_name from profiles where identity_sub = 'user:maria'"),
    );
    assert.equal(leaderVisible[0]?.first_name, "Maria");
    const peerHidden = await asUser("user:ana", async (query) =>
      query("select first_name from profiles where identity_sub = 'user:luis'"),
    );
    assert.equal(peerHidden.length, 0);
  });
});
