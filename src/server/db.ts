import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as { dbPool?: pg.Pool; dbLocal?: Promise<PGlite>; dbReady?: Promise<void> };

export type Stage = "production" | "preview";
export type QueryFn = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

const blockedSql =
  /\b(set_config|pg_read_file|pg_ls_dir|pg_stat_file|lo_import|lo_export|dblink|grant|revoke|alter|drop|truncate|create|vacuum|execute|prepare|copy)\b|;\s*\S/i;

function assertSafeQuery(text: string) {
  const trimmed = text.trim();
  if (!/^(select|insert|update|with)\b/i.test(trimmed) || blockedSql.test(trimmed)) {
    throw new Error("query rejected");
  }
}

export async function withUser<T>(sub: string, stage: Stage, run: (query: QueryFn) => Promise<T>): Promise<T> {
  if (sub.trim() === "") throw new Error("missing sub");
  const stageValue: Stage = stage === "preview" ? "preview" : "production";

  const work = async (queryable: {
    query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
  }) => {
    await queryable.query("set local search_path = public");
    await queryable.query("savepoint role_switch");
    try {
      const role = await queryable.query("select 1 as ok from pg_roles where rolname = 'app_rls'");
      if (role.rows.length === 0) throw new Error("app_rls role is missing");
      await queryable.query("set local role app_rls");
      await queryable.query("select 1 from settings limit 1");
      await queryable.query("release savepoint role_switch");
    } catch {
      await queryable.query("rollback to savepoint role_switch");
    }
    await queryable.query("select set_config('app.sub', $1, true)", [sub]);
    await queryable.query("select set_config('app.stage', $1, true)", [stageValue]);
    await queryable.query("select set_config('app.role', 'none', true)");
    await queryable.query("select set_config('app.profile_id', '', true)");
    await queryable.query("select set_config('app.group_id', '', true)");
    await queryable.query("select set_config('app.internal', '', true)");
    await queryable.query("select set_config('app.join_code', '', true)");
    let step = 0;
    const query = (async (text: string, params: unknown[] = []) => {
      assertSafeQuery(text);
      const save = `q${step++}`;
      await queryable.query(`savepoint ${save}`);
      try {
        const result = await queryable.query(text, params);
        await queryable.query(`release savepoint ${save}`);
        return result.rows;
      } catch (error) {
        await queryable.query(`rollback to savepoint ${save}`);
        throw error;
      }
    }) as QueryFn;
    return run(query);
  };

  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    await ensurePostgres(cache.dbPool);
    const client = await cache.dbPool.connect();
    try {
      await client.query("begin");
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  const db = await localDb();
  return db.transaction(async (tx) => work(tx));
}

async function ensurePostgres(pool: pg.Pool) {
  cache.dbReady ??= preparePostgres(pool).catch((error: unknown) => {
    cache.dbReady = undefined;
    throw error;
  });
  return cache.dbReady;
}

async function preparePostgres(pool: pg.Pool) {
  const client = await pool.connect();
  try {
    await client.query("create role app_rls nologin nosuperuser nobypassrls").catch((error: unknown) => {
      const message = String(error instanceof Error ? error.message : error).toLowerCase();
      if (message.includes("already exists") || message.includes("permission denied") || message.includes("must be superuser")) return;
      throw error;
    });
    await client.query("grant app_rls to current_user").catch(() => undefined);
    await client.query("set lock_timeout = '60s'");
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await client.query("begin");
      try {
        await client.query(migration);
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.query("select pg_advisory_unlock(7272741)").catch(() => undefined);
    client.release();
  }
}

export function databaseCode(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
  const message = error instanceof Error ? error.message : "";
  const cleaned = message.replace(/postgres(?:ql)?:\/\/\S+/gi, "").slice(0, 180);
  console.error("group-reports", code || "error", cleaned);
  return code;
}

async function localDb(): Promise<PGlite> {
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create role app_rls nologin nosuperuser nobypassrls").catch(() => undefined);
    await db.exec("grant app_rls to current_user");
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
