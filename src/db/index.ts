import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";

/**
 * The database is optional. Without DATABASE_URL the API answers 503 and the
 * game keeps its saves in the browser instead, so the app still builds and runs.
 */

interface Conn {
  pool: Pool;
  db: NodePgDatabase;
  ready: Promise<void>;
}

const globalForDb = globalThis as typeof globalThis & { __saltmereDb?: Conn };

export const hasDatabase = () => !!process.env.DATABASE_URL;

/** Idempotent schema bootstrap, mirroring `schema.ts`, so a fresh database works without a migration step. */
async function ensureSchema(db: NodePgDatabase) {
  await db.execute(sql`
    create table if not exists saves (
      player_id text primary key,
      state jsonb not null,
      updated_at timestamptz not null default now()
    )`);
  await db.execute(sql`
    create table if not exists playthroughs (
      id serial primary key,
      player_id text not null,
      ending text not null,
      day integer not null,
      money integer not null,
      finished_at timestamptz not null default now()
    )`);
  await db.execute(sql`create index if not exists playthroughs_player_idx on playthroughs (player_id)`);
  await db.execute(sql`
    create table if not exists discoveries (
      player_id text not null,
      ending text not null,
      found_at timestamptz not null default now(),
      primary key (player_id, ending)
    )`);
}

/** Lazily opens the pool on first use. Returns null when no database is configured. */
export async function openDb(): Promise<NodePgDatabase | null> {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  let c = globalForDb.__saltmereDb;
  if (!c) {
    const pool = new Pool({ connectionString: url });
    const db = drizzle(pool);
    c = {
      pool,
      db,
      ready: ensureSchema(db).catch((err) => {
        // A read-only role can still use tables that already exist; queries will report their own errors.
        console.warn("[db] could not verify schema:", err instanceof Error ? err.message : err);
      }),
    };
    globalForDb.__saltmereDb = c;
  }
  await c.ready;
  return c.db;
}
