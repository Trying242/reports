import { ensureSampleData } from "../src/server/sample.ts";
import { withUser, type QueryFn } from "../src/server/db.ts";

const stage = "production" as const;

async function asUser<T>(sub: string, run: (query: QueryFn) => Promise<T>) {
  return withUser(sub, stage, async (query) => {
    await query("select refresh_actor()");
    return run(query);
  });
}

const existing = await asUser("user:dev", (query) =>
  query<{ id: string }>("select id from profiles where identity_sub = app_sub()"),
);
if (!existing[0]) {
  await asUser("user:dev", (query) =>
    query("insert into profiles (first_name, last_name, email) values ('Dev', 'Viewer', 'dev@example.com')"),
  );
}
await ensureSampleData("user:dev", stage);
console.log("seed: sample groups North Team (NORTH234) and South Team (SOUTH234)");
