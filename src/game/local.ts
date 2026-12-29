import type { GameState } from "./state";
import type { EndingId } from "./story";

/**
 * Browser-side copy of everything the database would hold for this player.
 * It is written on every autosave, so the game works with no server at all and
 * survives the API being down; when the server answers, the server wins.
 */

const SAVE = "saltmere-save";
const FOUND = "saltmere-endings";

export interface LocalStats {
  found: EndingId[];
  /** Completed weeks in this browser, by ending. */
  tally: Record<string, number>;
  total: number;
}

const read = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const write = (key: string, v: unknown) => {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode or a full quota: play on without a local copy */
  }
};

export function localSave(): GameState | null {
  const s = read<GameState>(SAVE);
  return s && s.v === 1 && typeof s.day === "number" ? s : null;
}
export const writeLocalSave = (s: GameState | null) => write(SAVE, s);

export function localStats(): LocalStats {
  const s = read<Partial<LocalStats>>(FOUND);
  const tally = s?.tally ?? {};
  return { found: s?.found ?? [], tally, total: Object.values(tally).reduce((a, b) => a + b, 0) };
}

export function recordLocalEnding(id: EndingId): LocalStats {
  const s = localStats();
  if (!s.found.includes(id)) s.found.push(id);
  s.tally[id] = (s.tally[id] ?? 0) + 1;
  s.total++;
  write(FOUND, { found: s.found, tally: s.tally });
  write(SAVE, null);
  return s;
}
