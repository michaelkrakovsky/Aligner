import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * An in-memory Postgres (PGlite) with just enough of Supabase's `auth`
 * schema and roles to run our migrations and exercise row level security.
 * Nothing here talks to a real Supabase project.
 */

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");

export const migrations = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS_DIR, name), "utf8") }));

const SUPABASE_STUB = `
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create role anon nologin;
  create role authenticated nologin;
  grant usage on schema public, auth to anon, authenticated;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
  $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;

export type TestUser = { id: string; email: string };

export async function startDatabase() {
  const pg = new PGlite();
  await pg.exec(SUPABASE_STUB);

  return {
    pg,
    /** Runs migrations whose file name sorts before `until` (all when omitted). */
    async migrate(options: { from?: string; until?: string } = {}) {
      for (const m of migrations) {
        if (options.from && m.name < options.from) continue;
        if (options.until && m.name >= options.until) continue;
        await pg.exec(m.sql);
      }
    },
    async addUser(email: string): Promise<TestUser> {
      const id = crypto.randomUUID();
      await pg.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
      return { id, email };
    },
    /** Runs `sql` as the signed-in user, the way PostgREST does. */
    async as<T = Record<string, unknown>>(
      user: TestUser | null,
      sql: string,
      params: unknown[] = [],
    ): Promise<T[]> {
      const claims = user ? JSON.stringify({ sub: user.id, email: user.email }) : "";
      return pg.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
        await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
        const result = await tx.query<T>(sql, params);
        return result.rows;
      });
    },
  };
}

export type TestDatabase = Awaited<ReturnType<typeof startDatabase>>;
