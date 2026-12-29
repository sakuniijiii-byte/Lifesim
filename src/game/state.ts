export type NpcId = "walt" | "nora" | "marcus" | "amara" | "vivian" | "eli";
export type RelId = NpcId | "biscuit";
export type Zone = "town" | "home" | "cafe" | "lamp";
export type Need = "energy" | "hunger" | "mood" | "hygiene";
export type Skill = "craft" | "charm" | "sea";

export interface GameState {
  v: 1;
  name: string;
  look: "m" | "f";
  day: number;
  min: number;
  money: number;
  needs: Record<Need, number>;
  skills: Record<Skill, number>;
  rel: Record<RelId, number>;
  flags: Record<string, number>;
  items: { groceries: number; fish: number; pastry: number };
  faints: number;
  zone: Zone;
  pos: [number, number];
}

export const DEBT = 780;
export const RELAY_COST = 140;
export const LAST_DAY = 7;
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function newGame(name: string, look: "m" | "f"): GameState {
  return {
    v: 1,
    name: name.trim().slice(0, 18) || "Robin",
    look,
    day: 1,
    min: 10 * 60,
    money: 60,
    needs: { energy: 72, hunger: 58, mood: 45, hygiene: 64 },
    skills: { craft: 0, charm: 0, sea: 0 },
    rel: { walt: 10, nora: 18, marcus: 5, amara: 12, vivian: 0, eli: 5, biscuit: 20 },
    flags: {},
    items: { groceries: 1, fish: 0, pastry: 0 },
    faints: 0,
    zone: "town",
    pos: [50.6, 15.0],
  };
}

export const clamp = (v: number, a = 0, b = 100) => Math.min(b, Math.max(a, v));

export function clock(min: number) {
  const m = Math.floor(min);
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** True once the player has both halves of what really happened to the light. */
export const knowsTruth = (s: GameState) => !!s.flags.logbook && !!s.flags.ledger;

export const friends = (s: GameState) =>
  (["walt", "nora", "marcus", "amara", "eli"] as NpcId[]).filter((n) => s.rel[n] >= 40);

/* ------------------------------ schedules ------------------------------ */

export interface Spot {
  zone: Zone;
  x: number;
  z: number;
  ry: number;
}
const S = Math.PI; // facing north (towards the houses)

export function npcSpot(id: NpcId, s: GameState): Spot | null {
  const h = s.min / 60;
  const f = s.flags;
  if (s.day === LAST_DAY && h >= 18.5) {
    const at: Record<NpcId, [number, number, number]> = {
      walt: [13.2, 20.8, -1.2],
      nora: [4.4, 21.2, 0.9],
      marcus: [0.6, 20.2, 0.6],
      eli: [1.8, 21.6, 1.2],
      amara: [15.4, 18.6, -1.6],
      vivian: [20.5, 18.2, -1.5],
    };
    const [x, z, ry] = at[id];
    return { zone: "town", x, z, ry };
  }
  switch (id) {
    case "walt":
      if (!f.metWalt) return { zone: "town", x: 48.2, z: 14.9, ry: Math.PI / 2 };
      if (h >= 7 && h < 18) return { zone: "town", x: 14.4, z: 18.4, ry: -0.5 };
      if (h >= 18 && h < 22) return { zone: "town", x: 10.6, z: 60, ry: Math.PI / 2 };
      return null;
    case "nora":
      if (h >= 7 && h < 17) return { zone: "cafe", x: 600.6, z: -2.7, ry: 0 };
      if (h >= 17 && h < 22) return { zone: "town", x: -1.5, z: 22.7, ry: S };
      return null;
    case "marcus":
      if (h >= 8 && h < 17) return { zone: "town", x: -26.2, z: 4.9, ry: 0.3 };
      if (h >= 17 && h < 22) return { zone: "town", x: -14, z: 22.2, ry: S };
      return null;
    case "amara":
      if (h >= 8.5 && h < 17.5) return { zone: "town", x: 39.6, z: 5, ry: 0.2 };
      if (h >= 17.5 && h < 21) return { zone: "town", x: 31, z: 22.5, ry: S };
      return null;
    case "eli":
      if (h >= 9 && h < 13) return { zone: "town", x: 7.3, z: 38, ry: -1.4 };
      if (h >= 13 && h < 17.5) return { zone: "town", x: -49, z: 24, ry: 0.4 };
      if (h >= 17.5 && h < 20.5) return { zone: "town", x: -12.4, z: 22, ry: S };
      return null;
    case "vivian":
      if (s.day < 2) return null;
      if (h >= 9 && h < 16) return { zone: "town", x: 66, z: 22.5, ry: -1.2 };
      if (h >= 16 && h < 20) return { zone: "town", x: 9.5, z: 5.6, ry: 0.2 };
      return null;
  }
}

/* ------------------------------ objectives ----------------------------- */

export interface Objective {
  id: string;
  title: string;
  hint: string;
  done: boolean;
  npc?: NpcId;
  at?: [Zone, number, number];
}

export function objectives(s: GameState): Objective[] {
  const f = s.flags;
  const L: Objective[] = [];
  const add = (id: string, show: unknown, title: string, hint: string, done: unknown, where: Partial<Objective> = {}) => {
    if (show) L.push({ id, title, hint, done: !!done, ...where });
  };
  add("walt", 1, "Someone came to meet the bus", "Talk to Walt at the bus stop.", f.metWalt, { npc: "walt" });
  add("home", f.metWalt, "Go home", "Mum's cottage is the white one at the far west end of the front.", f.letter1, {
    at: s.zone === "home" ? ["home", 503.2, 0.9] : ["town", -46, 0.8],
  });
  add("faces", f.letter1, "Faces you used to know", "Say hello to Nora at the café, Marcus at the joinery and Dr. Amara at the surgery.", f.metNora && f.metMarcus && f.metAmara, {
    npc: !f.metNora ? "nora" : !f.metMarcus ? "marcus" : "amara",
  });
  add("letter2", f.metAmara, "What Amara is keeping", "Mum left something with the doctor. Give Amara a reason to trust you.", f.letter2, { npc: "amara" });
  add("key", f.letter2 || f.metEli, "The lighthouse key", "Walt says it's lost. The boy who hangs around the pier sees everything.", f.key, { npc: "eli" });
  add("log", f.key, "Eleven years dark", "Go up the lighthouse and find Mum's logbook.", f.logbook, {
    at: s.zone === "lamp" ? ["lamp", 80, 36.2] : ["town", 80, 34.6],
  });
  add("ledger", f.logbook, "“W.B. says it is in hand”", "The harbour office keeps a ledger. Walt leaves at six.", f.ledger, { at: ["town", 17.5, 17.6] });
  add("walt2", knowsTruth(s), "Ask him", "You know what happened to the light. Walt is at the end of the pier in the evenings.", f.confronted, { npc: "walt" });
  add("lens", f.logbook, "Clean the great lens", "Three hours' work in the lamp room. Needs Craft 1.", f.lensClean, { at: ["town", 80, 34.6] });
  add("relay", f.lensClean, "A new relay", `Marcus can order one for £${RELAY_COST}. Fitting it needs Craft 3.`, f.lampFixed, f.relay ? { at: ["town", 80, 34.6] } : { npc: "marcus" });
  add("tape", f.metNora && s.day >= 2, "Something of Danny's", "Nora almost told you something. Get closer to her.", f.tape, { npc: "nora" });
  add("debt", f.letter1, `Find £${DEBT} by Sunday night`, "Work shifts, sell fish, then pay at the desk at home.", f.debtPaid, { at: s.zone === "home" ? ["home", 495.4, 1.6] : ["town", -46, 0.8] });
  add("night", s.day === LAST_DAY, "Lantern Night", "Be at the head of the pier from 18:30. Whatever you decide, decide it there.", f.finale, { at: ["town", 9, 19.4] });
  return L;
}
