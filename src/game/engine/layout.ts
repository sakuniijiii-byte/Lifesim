import type { Zone } from "../state";

/** Pure geometry of the town: heights, walkable areas and solid boxes. */

export const LIGHT = { x: 80, z: 37.5, r: 2.6, top: 0 };
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export function noise(x: number, z: number) {
  const xi = Math.floor(x),
    zi = Math.floor(z);
  const u = smooth(0, 1, x - xi),
    v = smooth(0, 1, z - zi);
  const a = hash(xi, zi),
    b = hash(xi + 1, zi),
    c = hash(xi, zi + 1),
    d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** 0 at the edge of the headland, 1 well inside it. */
export function headland(x: number, z: number) {
  const dx = (x - 82) / 27,
    dz = (z - 30) / 30;
  return 1 - Math.sqrt(dx * dx + dz * dz);
}

/** Bare terrain height, before roads and decks are laid on it. */
export function terrain(x: number, z: number) {
  const back = smooth(-9, -60, z) * 17 + smooth(-50, -190, z) * 34;
  const hill = back * (0.72 + 0.55 * noise(x * 0.018 + 4, z * 0.018)) + smooth(-9, -20, z) * noise(x * 0.09, z * 0.09) * 1.6;
  // Sea wall in front of the town, a sloping beach to the west.
  const west = 1 - smooth(-41, -35, x);
  const sheer = smooth(23.6, 25.4, z) * -7;
  const slope = smooth(17, 66, z) * -8;
  let h = hill + sheer * (1 - west) + slope * west + (west > 0.5 && z > 17 ? (noise(x * 0.25, z * 0.25) - 0.5) * 0.16 : 0);
  const e = headland(x, z);
  if (z > 2 || x > 66) {
    const k = smooth(-0.02, 0.2, e);
    const land = smooth(0.08, 0.6, e) * 2.7 + (noise(x * 0.12, z * 0.12) - 0.5) * 0.35 * smooth(0.1, 0.4, e);
    const road = smooth(60, 68, x);
    if (z > 23) h = h * (1 - k) + land * k;
    else h = h + land * road * k;
  }
  return h;
}
LIGHT.top = terrain(LIGHT.x, LIGHT.z) + 17;

/** Height the player's feet should be at. */
export function groundY(zone: Zone, x: number, z: number) {
  if (zone === "lamp") return LIGHT.top + 0.1;
  if (zone !== "town") return 0;
  if (x > 5.6 && x < 12.4 && z > 23) return 0.1;
  if (x > -73 && x < 62 && ((z > 3.4 && z < 8) || (z > 14 && z < 24.2 && x > -36))) return 0.14;
  return Math.max(terrain(x, z), z > 8 && z < 14 && x < 64 ? 0.03 : -9);
}

export interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
  zone: Zone;
}
export const boxes: Box[] = [];
export function solid(zone: Zone, x: number, z: number, w: number, d: number, h = 3) {
  boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h, zone });
}

export const ROOMS = {
  home: { cx: 500, w: 12, d: 9, h: 2.9 },
  cafe: { cx: 600, w: 14, d: 10, h: 3.4 },
};

function inTown(x: number, z: number) {
  if (x > 6.2 && x < 11.8 && z > 22 && z < 71.4) return true; // pier
  if (x > -56 && x < -36 && z > 0.4 && z < 5) return true; // cottage garden
  if (x > -74 && x < 64 && z > 3.7 && z < 23.2) return true; // the front
  if (x > -74 && x < -37 && z >= 23 && z < 42) return true; // beach
  return x > 60 && headland(x, z) > 0.12 && z > 3; // headland
}

const R = 0.32;
export function canStand(zone: Zone, x: number, z: number) {
  if (zone === "town") {
    if (!inTown(x, z)) return false;
    if (Math.hypot(x - LIGHT.x, z - LIGHT.z) < 3) return false;
  } else if (zone === "lamp") {
    const r = Math.hypot(x - LIGHT.x, z - LIGHT.z);
    if (r < 1.85 || r > 2.85) return false;
  } else {
    const q = ROOMS[zone];
    if (Math.abs(x - q.cx) > q.w / 2 - 0.35 || Math.abs(z) > q.d / 2 - 0.35) return false;
  }
  for (const b of boxes) if (b.zone === zone && x > b.x0 - R && x < b.x1 + R && z > b.z0 - R && z < b.z1 + R) return false;
  return true;
}

/** Is a camera at this point inside something solid? */
export function blocked(zone: Zone, x: number, y: number, z: number) {
  if (zone === "home" || zone === "cafe") {
    const q = ROOMS[zone];
    return Math.abs(x - q.cx) > q.w / 2 - 0.15 || Math.abs(z) > q.d / 2 - 0.15 || y > q.h - 0.15 || y < 0.15;
  }
  if (zone === "lamp") return Math.hypot(x - LIGHT.x, z - LIGHT.z) < 1.8 || y < LIGHT.top + 0.4 || y > LIGHT.top + 3.4;
  if (zone === "town") {
    if (y < terrain(x, z) + 0.25 && !(x > 5 && x < 13 && z > 23)) return true;
    if (Math.hypot(x - LIGHT.x, z - LIGHT.z) < 2.9 && y < LIGHT.top + 5) return true;
    for (const b of boxes) if (b.zone === zone && b.h > 2.5 && y < b.h && x > b.x0 - 0.15 && x < b.x1 + 0.15 && z > b.z0 - 0.15 && z < b.z1 + 0.15) return true;
  }
  return false;
}
