import { openDb } from "@/db";
import { discoveries, playthroughs, saves } from "@/db/schema";
import { ENDINGS } from "@/game/story";
import { isPlayerId } from "@/lib/player";
import { count, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const offline = () => NextResponse.json({ error: "No database configured", offline: true }, { status: 503 });
const failed = (err: unknown) => {
  console.error("[api/endings]", err);
  return NextResponse.json({ error: "Database unavailable", offline: true }, { status: 503 });
};

async function summary(db: NodePgDatabase, player: string) {
  const [mine, tally] = await Promise.all([
    db.select({ ending: discoveries.ending }).from(discoveries).where(eq(discoveries.playerId, player)),
    db.select({ ending: playthroughs.ending, n: count() }).from(playthroughs).groupBy(playthroughs.ending),
  ]);
  const total = tally.reduce((a, t) => a + t.n, 0);
  return { found: mine.map((m) => m.ending), total, tally: Object.fromEntries(tally.map((t) => [t.ending, t.n])) };
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("player");
  if (!isPlayerId(id)) return NextResponse.json({ error: "Invalid player id" }, { status: 400 });
  const db = await openDb();
  if (!db) return offline();
  try {
    return NextResponse.json(await summary(db, id));
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null);
  if (!isPlayerId(b?.player) || typeof b.ending !== "string" || !Object.hasOwn(ENDINGS, b.ending) || !Number.isInteger(b.day) || !Number.isInteger(b.money) || Math.abs(b.money) > 1e6)
    return NextResponse.json({ error: "Invalid ending" }, { status: 400 });
  const db = await openDb();
  if (!db) return offline();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(playthroughs).values({ playerId: b.player, ending: b.ending, day: b.day, money: b.money });
      await tx.insert(discoveries).values({ playerId: b.player, ending: b.ending }).onConflictDoNothing();
      await tx.delete(saves).where(eq(saves.playerId, b.player));
    });
    return NextResponse.json(await summary(db, b.player));
  } catch (err) {
    return failed(err);
  }
}
