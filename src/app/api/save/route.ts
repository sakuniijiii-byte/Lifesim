import { openDb } from "@/db";
import { saves } from "@/db/schema";
import { isPlayerId } from "@/lib/player";
import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const offline = () => NextResponse.json({ error: "No database configured", offline: true }, { status: 503 });
const failed = (err: unknown) => {
  console.error("[api/save]", err);
  return NextResponse.json({ error: "Database unavailable", offline: true }, { status: 503 });
};

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("player");
  if (!isPlayerId(id)) return bad("Invalid player id");
  const db = await openDb();
  if (!db) return offline();
  try {
    const [row] = await db.select().from(saves).where(eq(saves.playerId, id)).limit(1);
    return NextResponse.json({ state: row?.state ?? null, updatedAt: row?.updatedAt ?? null });
  } catch (err) {
    return failed(err);
  }
}

export async function PUT(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 20_000) return bad("Save too large", 413);
  let body: { player?: unknown; state?: { v?: unknown; day?: unknown } };
  try {
    body = JSON.parse(raw);
  } catch {
    return bad("Invalid JSON");
  }
  if (!isPlayerId(body?.player) || body.state?.v !== 1 || typeof body.state.day !== "number") return bad("Invalid save");
  const db = await openDb();
  if (!db) return offline();
  const state = body.state;
  const updatedAt = new Date();
  try {
    await db
      .insert(saves)
      .values({ playerId: body.player, state, updatedAt })
      .onConflictDoUpdate({ target: saves.playerId, set: { state, updatedAt } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failed(err);
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("player");
  if (!isPlayerId(id)) return bad("Invalid player id");
  const db = await openDb();
  if (!db) return offline();
  try {
    await db.delete(saves).where(eq(saves.playerId, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failed(err);
  }
}
