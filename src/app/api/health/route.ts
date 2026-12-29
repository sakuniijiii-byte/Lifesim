import { hasDatabase, openDb } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

/** `db` is false when saves live in the browser only; the game is still fine. */
export async function GET() {
  if (!hasDatabase()) return Response.json({ ok: true, db: false, reason: "DATABASE_URL not set" });
  try {
    const db = await openDb();
    await db!.execute(sql`select 1`);
    return Response.json({ ok: true, db: true });
  } catch (err) {
    return Response.json({ ok: false, db: false, reason: err instanceof Error ? err.message : "database error" }, { status: 500 });
  }
}
