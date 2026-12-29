import * as THREE from "three";

/**
 * Simple, readable stand-ins for scanned props and characters that are not on disk.
 * They are deliberately plain: enough shape to tell a bench from a barrel, and
 * enough motion that a mannequin walking down the front does not look broken.
 */

type Clip = "idle" | "look" | "talk" | "talk2" | "sit" | "walk" | "run";

const mats = new Map<number, THREE.MeshStandardMaterial>();
const mat = (color: number, roughness = 0.75, metalness = 0) => {
  const key = color * 1000 + Math.round(roughness * 100) * 10 + Math.round(metalness * 9);
  let m = mats.get(key);
  if (!m) mats.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness, metalness })));
  return m;
};
const WOOD = 0x8a6a48,
  DARK = 0x4a3528,
  IRON = 0x2b3238,
  LEAF = 0x5f7f44,
  CREAM = 0xe9dfc8,
  WHITE = 0xf1eee6,
  RED = 0xb8382a,
  GREEN = 0x29473d,
  NAVY = 0x22384a,
  TERRACOTTA = 0xb46b4c;

class Part {
  g = new THREE.Group();
  add(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rot?: [number, number, number], rough = 0.75, metal = 0) {
    const m = new THREE.Mesh(geo, mat(color, rough, metal));
    m.position.set(x, y, z);
    if (rot) m.rotation.set(...rot);
    this.g.add(m);
    return m;
  }
  box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, rot?: [number, number, number]) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rot);
  }
  cyl(rt: number, rb: number, h: number, color: number, x = 0, y = 0, z = 0, rot?: [number, number, number], seg = 14) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, rot);
  }
  sph(r: number, color: number, x = 0, y = 0, z = 0, rough = 0.75) {
    return this.add(new THREE.SphereGeometry(r, 14, 10), color, x, y, z, undefined, rough);
  }
}

function table(P: Part, w: number, d: number, h: number, color = WOOD, legs = 4) {
  P.box(w, 0.04, d, color, 0, h - 0.02, 0);
  if (legs === 1) {
    P.cyl(0.03, 0.03, h - 0.04, DARK, 0, (h - 0.04) / 2, 0);
    P.cyl(0.2, 0.22, 0.03, DARK, 0, 0.015, 0);
  } else for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(0.05, h - 0.04, 0.05, color, x * (w / 2 - 0.05), (h - 0.04) / 2, z * (d / 2 - 0.05));
}
function chair(P: Part, color = 0x7fa1b0, x = 0, z = 0, ry = 0) {
  const c = new Part();
  c.box(0.42, 0.04, 0.42, color, 0, 0.45, 0);
  c.box(0.4, 0.42, 0.04, color, 0, 0.68, -0.19);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.box(0.035, 0.44, 0.035, color, a * 0.18, 0.22, b * 0.18);
  c.g.position.set(x, 0, z);
  c.g.rotation.y = ry;
  P.g.add(c.g);
}
function plant(P: Part, potH: number, size: number) {
  P.cyl(0.14 * size, 0.1 * size, potH, TERRACOTTA, 0, potH / 2, 0);
  P.cyl(0.13 * size, 0.13 * size, 0.02, 0x3d2e22, 0, potH, 0);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const leaf = P.add(new THREE.ConeGeometry(0.06 * size, 0.42 * size, 6), LEAF, Math.cos(a) * 0.09 * size, potH + 0.2 * size, Math.sin(a) * 0.09 * size, [0, 0, 0]);
    leaf.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
  }
}
function rock(P: Part, r: number, seed: number) {
  const g = new THREE.DodecahedronGeometry(r, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.78 + ((Math.sin(i * 12.9898 + seed) * 43758.5453) % 1) * 0.22;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  P.add(g, 0x6f6c66, 0, r * 0.5, 0, undefined, 0.95);
}

/** A prop with the right silhouette and footprint for its name. */
export function standInProp(name: string): THREE.Object3D {
  const P = new Part();
  const n = name.toLowerCase();
  if (n.includes("street_lamp")) {
    P.cyl(0.05, 0.08, 3.6, IRON, 0, 1.8, 0, undefined, 10);
    P.cyl(0.2, 0.26, 0.1, IRON, 0, 0.05, 0);
    P.box(0.26, 0.34, 0.26, IRON, 0, 3.95, 0);
    P.box(0.2, 0.26, 0.2, 0xfff1d0, 0, 3.93, 0);
    P.add(new THREE.ConeGeometry(0.22, 0.14, 4), IRON, 0, 4.18, 0, [0, Math.PI / 4, 0]);
  } else if (n.includes("bench")) {
    for (const y of [0, 0.06, 0.12]) P.box(1.5, 0.03, 0.09, 0x3f6b55, 0, 0.44, y * 2 - 0.12);
    for (const y of [0.62, 0.74, 0.86]) P.box(1.5, 0.03, 0.08, 0x3f6b55, 0, y, -0.2 - (y - 0.62) * 0.3);
    for (const x of [-0.65, 0.65]) {
      P.box(0.05, 0.44, 0.4, IRON, x, 0.22, -0.02);
      P.box(0.05, 0.5, 0.05, IRON, x, 0.68, -0.22, [-0.25, 0, 0]);
    }
  } else if (n.includes("planter")) {
    P.box(1.2, 0.5, 0.5, DARK, 0, 0.25, 0);
    P.box(1.1, 0.04, 0.4, 0x3a2a1c, 0, 0.5, 0);
    for (let i = 0; i < 5; i++) P.sph(0.14 + (i % 2) * 0.04, LEAF, -0.42 + i * 0.21, 0.6, (i % 2) * 0.1 - 0.05);
    for (let i = 0; i < 4; i++) P.sph(0.03, [0xd94f6b, 0xf2d35c, 0xf08a4b, 0xe9e2f3][i], -0.35 + i * 0.24, 0.72, 0.08);
  } else if (n.includes("table_chair_set")) {
    table(P, 0.8, 0.8, 0.72, 0x6b6f72, 1);
    chair(P, 0x6b6f72, 0, 0.6, Math.PI);
    chair(P, 0x6b6f72, 0, -0.6, 0);
  } else if (n.includes("chalkboard")) {
    for (const k of [-1, 1]) {
      P.box(0.6, 0.9, 0.03, DARK, 0, 0.5, k * 0.16, [k * 0.3, 0, 0]);
      P.box(0.5, 0.7, 0.01, 0x1f2a24, 0, 0.52, k * 0.185, [k * 0.3, 0, 0]);
    }
    P.box(0.56, 0.03, 0.3, DARK, 0, 0.92, 0);
  } else if (n.includes("picnic")) {
    table(P, 1.8, 0.75, 0.76);
    for (const z of [-0.6, 0.6]) {
      P.box(1.8, 0.04, 0.28, WOOD, 0, 0.45, z);
      for (const x of [-0.7, 0.7]) P.box(0.05, 0.43, 0.05, WOOD, x, 0.22, z);
    }
  } else if (n.includes("car")) {
    P.box(4.1, 0.7, 1.75, 0x9aa6ad, 0, 0.62, 0);
    P.box(2.3, 0.6, 1.6, 0x9aa6ad, -0.2, 1.22, 0);
    P.box(3.2, 0.3, 1.7, 0x9aa6ad, -0.1, 0.95, 0);
    for (const [x, z] of [[-1.35, -0.8], [1.35, -0.8], [-1.35, 0.8], [1.35, 0.8]]) P.cyl(0.33, 0.33, 0.22, 0x1c1c1c, x, 0.33, z, [Math.PI / 2, 0, 0]);
  } else if (n.includes("utility_box")) {
    P.box(0.7, 1.0, 0.45, 0x6f7f6a, 0, 0.5, 0);
    P.box(0.74, 0.05, 0.5, 0x5a6956, 0, 1.02, 0);
  } else if (n.includes("tool_chest")) {
    P.box(0.75, 0.9, 0.5, RED, 0, 0.45, 0);
    for (let i = 0; i < 4; i++) P.box(0.6, 0.03, 0.03, IRON, 0, 0.2 + i * 0.2, 0.26);
  } else if (n.includes("drill")) {
    P.box(0.5, 0.08, 0.5, IRON, 0, 0.04, 0);
    P.cyl(0.05, 0.05, 1.5, IRON, 0, 0.8, -0.15, undefined, 10);
    P.box(0.4, 0.3, 0.45, IRON, 0, 1.45, 0);
    P.box(0.35, 0.04, 0.35, 0x5d6166, 0, 0.75, 0.05);
    P.cyl(0.02, 0.02, 0.3, 0xbfc3c7, 0, 1.15, 0.05, undefined, 8);
  } else if (n.includes("ladder")) {
    for (const x of [-0.2, 0.2]) P.box(0.05, 2.6, 0.05, WOOD, x, 1.3, 0, [-0.2, 0, 0]);
    for (let i = 0; i < 8; i++) P.box(0.4, 0.035, 0.035, WOOD, 0, 0.3 + i * 0.3, -(0.3 + i * 0.3 - 1.3) * 0.2);
  } else if (n.includes("nightstand")) {
    P.box(0.5, 0.6, 0.42, WOOD, 0, 0.3, 0);
    P.box(0.42, 0.18, 0.02, DARK, 0, 0.42, 0.215);
    P.sph(0.02, 0xc79a4b, 0, 0.42, 0.24);
  } else if (n.includes("crate")) {
    P.box(0.6, 0.5, 0.6, WOOD, 0, 0.25, 0);
    for (const z of [-0.305, 0.305]) for (const y of [0.1, 0.4]) P.box(0.62, 0.05, 0.02, DARK, 0, y, z);
  } else if (n.includes("shrub")) {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.1;
      P.sph(0.32 + (i % 3) * 0.06, i % 2 ? LEAF : 0x4f6e3a, Math.cos(a) * 0.28, 0.35 + (i % 2) * 0.15, Math.sin(a) * 0.28);
    }
  } else if (n.includes("flower")) {
    P.sph(0.22, LEAF, 0, 0.14, 0);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      P.sph(0.035, i % 2 ? 0xf2a93b : 0xe8572f, Math.cos(a) * 0.17, 0.26 + (i % 3) * 0.02, Math.sin(a) * 0.17);
    }
  } else if (n.includes("buoy")) {
    P.sph(0.9, RED, 0, 1, 0, 0.5);
    P.cyl(0.9, 0.9, 0.4, WHITE, 0, 1, 0);
    P.cyl(0.06, 0.06, 1.6, IRON, 0, 2.6, 0, undefined, 8);
    P.box(0.3, 0.3, 0.3, IRON, 0, 3.1, 0);
  } else if (n.includes("boulder") || n.includes("rocks")) {
    rock(P, 1, n.length);
    if (n.includes("rocks")) {
      const q = new Part();
      rock(q, 0.55, 7);
      q.g.position.set(0.9, 0, 0.4);
      P.g.add(q.g);
    }
  } else if (n.includes("lifebuoy")) {
    P.add(new THREE.TorusGeometry(0.3, 0.075, 10, 24), 0xf07b2a, 0, 0.375, 0);
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) P.add(new THREE.TorusGeometry(0.3, 0.08, 8, 6, 0.5), WHITE, 0, 0.375, 0, [0, 0, a]);
  } else if (n.includes("barrel")) {
    P.cyl(0.3, 0.3, 0.9, WOOD, 0, 0.45, 0, undefined, 16);
    for (const y of [0.15, 0.75]) P.cyl(0.315, 0.315, 0.05, IRON, 0, y, 0, undefined, 16);
  } else if (n.includes("bed")) {
    P.box(1.5, 0.3, 2.1, DARK, 0, 0.25, 0);
    P.box(1.4, 0.22, 2, 0xf1ecdf, 0, 0.5, 0);
    P.box(1.4, 0.08, 1.4, 0x6b7f94, 0, 0.64, 0.3);
    for (const x of [-0.35, 0.35]) P.box(0.55, 0.12, 0.4, WHITE, x, 0.66, -0.75);
    P.box(1.5, 1.1, 0.08, DARK, 0, 0.55, -1.05);
  } else if (n.includes("oil_lamp")) {
    P.cyl(0.06, 0.08, 0.1, 0xb58a45, 0, 0.05, 0);
    P.cyl(0.05, 0.03, 0.16, 0xdcebea, 0, 0.2, 0);
    P.sph(0.02, 0xffd27a, 0, 0.18, 0);
  } else if (n.includes("sofa")) {
    P.box(1.9, 0.4, 0.85, 0x3c6473, 0, 0.3, 0);
    P.box(1.9, 0.45, 0.22, 0x3c6473, 0, 0.72, -0.32);
    for (const x of [-0.85, 0.85]) P.box(0.2, 0.3, 0.85, 0x3c6473, x, 0.62, 0);
    for (const x of [-0.45, 0.45]) P.box(0.8, 0.12, 0.6, 0x4f7a89, x, 0.56, 0.08);
  } else if (n.includes("coffee_table")) {
    table(P, 1.1, 0.55, 0.42, DARK);
  } else if (n.includes("cabinet")) {
    P.box(1.3, 0.9, 0.5, 0x5f7a6a, 0, 0.45, 0);
    P.box(0.02, 0.8, 0.02, CREAM, 0, 0.45, 0.26);
    for (const x of [-0.08, 0.08]) P.sph(0.02, 0xc79a4b, x, 0.45, 0.27);
  } else if (n.includes("television")) {
    P.box(0.6, 0.45, 0.4, 0x3a3a3c, 0, 0.28, 0);
    P.box(0.46, 0.34, 0.02, 0x8fa7a8, 0, 0.3, 0.2);
    P.box(0.3, 0.05, 0.3, 0x3a3a3c, 0, 0.025, 0);
  } else if (n.includes("bookshelf")) {
    P.box(1.0, 2.0, 0.3, WOOD, 0, 1, 0);
    for (let s = 0; s < 4; s++) {
      P.box(0.9, 0.56, 0.26, 0x2a2420, 0, 0.35 + s * 0.48, 0.0);
      let x = -0.42;
      for (let i = 0; x < 0.4 - (s % 2) * 0.15; i++) {
        const w = 0.03 + ((i * 7 + s) % 5) * 0.008;
        P.box(w, 0.2 + ((i * 3 + s) % 4) * 0.03, 0.2, [0x7a2f28, 0x2f4d5c, 0xc9b27e, 0x3d5a45, 0x8a5a34, 0xd9cfb8, 0x4a3550][(i * 3 + s * 2) % 7], x + w / 2, 0.2 + s * 0.48, 0.02);
        x += w + 0.004;
      }
    }
  } else if (n.includes("desk_lamp")) {
    P.cyl(0.08, 0.1, 0.02, IRON, 0, 0.01, 0);
    P.cyl(0.012, 0.012, 0.34, IRON, 0, 0.17, 0, [0, 0, 0.3], 8);
    P.cyl(0.012, 0.012, 0.3, IRON, -0.03, 0.45, 0, [0, 0, -0.9], 8);
    P.add(new THREE.ConeGeometry(0.08, 0.12, 14, 1, true), 0x29473d, -0.14, 0.5, 0, [0, 0, -0.5]);
    P.sph(0.025, 0xfff1d0, -0.15, 0.47, 0);
  } else if (n.includes("cassette")) {
    P.box(0.3, 0.1, 0.18, 0x47494d, 0, 0.05, 0);
    P.box(0.28, 0.02, 0.1, 0x8a8d92, 0, 0.1, 0.0);
    for (const x of [-0.07, 0.07]) P.cyl(0.02, 0.02, 0.03, 0x1c1c1c, x, 0.105, 0.01, undefined, 10);
  } else if (n.includes("picture_frame")) {
    P.box(0.2, 0.26, 0.02, 0xc79a4b, 0, 0.13, 0, [-0.15, 0, 0]);
    P.box(0.16, 0.2, 0.005, 0xb9c6c0, 0, 0.13, 0.012, [-0.15, 0, 0]);
  } else if (n.includes("chair")) {
    if (n.includes("bar")) {
      P.cyl(0.18, 0.18, 0.05, DARK, 0, 0.72, 0, undefined, 16);
      P.cyl(0.025, 0.025, 0.7, IRON, 0, 0.35, 0, undefined, 10);
      P.cyl(0.22, 0.24, 0.02, IRON, 0, 0.01, 0, undefined, 16);
      P.add(new THREE.TorusGeometry(0.17, 0.012, 6, 20), IRON, 0, 0.25, 0, [Math.PI / 2, 0, 0]);
    } else chair(P, 0x7fa1b0);
  } else if (n.includes("dining_table")) {
    table(P, 1.6, 0.9, 0.76);
  } else if (n.includes("round_wooden_table") || n.includes("table")) {
    if (n.includes("round")) {
      P.cyl(0.42, 0.42, 0.04, WOOD, 0, 0.74, 0, undefined, 24);
      P.cyl(0.035, 0.035, 0.72, DARK, 0, 0.36, 0, undefined, 10);
      P.cyl(0.25, 0.28, 0.03, DARK, 0, 0.015, 0, undefined, 20);
    } else table(P, 1.4, 0.8, 0.76);
  } else if (n.includes("stove")) {
    P.box(0.6, 0.88, 0.6, WHITE, 0, 0.44, 0);
    P.box(0.56, 0.3, 0.02, 0x2a2a2e, 0, 0.42, 0.31);
    for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) P.cyl(0.09, 0.09, 0.01, 0x1c1c1c, x, 0.885, z, undefined, 16);
  } else if (n.includes("potted_plant")) {
    plant(P, n.includes("02") ? 0.4 : 0.22, n.includes("02") ? 1.4 : 0.9);
  } else if (n.includes("tea_set")) {
    P.sph(0.07, CREAM, 0, 0.07, 0);
    P.cyl(0.02, 0.025, 0.06, CREAM, 0, 0.13, 0);
    P.cyl(0.012, 0.012, 0.08, CREAM, 0.08, 0.08, 0, [0, 0, -1]);
    for (const [x, z] of [[0.14, 0.05], [-0.13, 0.08], [0.02, -0.14]]) P.cyl(0.03, 0.025, 0.045, CREAM, x, 0.025, z, undefined, 12);
  } else if (n.includes("coffeecart") || n.includes("cart")) {
    P.box(1.3, 0.85, 0.6, 0x5f7a6a, 0, 0.55, 0);
    P.box(1.36, 0.05, 0.66, DARK, 0, 1.0, 0);
    P.box(0.5, 0.4, 0.4, 0xbfc3c7, -0.3, 1.22, 0);
    P.box(0.3, 0.25, 0.3, 0x3a3a3c, 0.3, 1.15, 0);
    for (const x of [-0.5, 0.5]) P.cyl(0.14, 0.14, 0.06, IRON, x, 0.14, 0.33, [Math.PI / 2, 0, 0], 16);
  } else if (n.includes("register")) {
    P.box(0.38, 0.2, 0.4, 0x3a3a3c, 0, 0.1, 0);
    P.box(0.3, 0.2, 0.02, 0x8fa7a8, 0, 0.3, -0.1, [-0.3, 0, 0]);
    P.box(0.3, 0.02, 0.2, 0xbfc3c7, 0, 0.21, 0.08);
  } else if (n.includes("croissant")) {
    P.add(new THREE.TorusGeometry(0.06, 0.028, 8, 16, Math.PI * 1.3), 0xd99a4e, 0, 0.028, 0, [Math.PI / 2, 0, 0]);
  } else {
    P.box(0.5, 0.5, 0.5, 0x8a8a84, 0, 0.25, 0);
  }
  P.g.name = `standin:${name}`;
  return P.g;
}

/* ------------------------------- mannequin -------------------------------- */

interface Outfit {
  shirt: number;
  legs: number;
  hair: number;
  skin: number;
  long?: boolean;
  cap?: boolean;
  apron?: boolean;
  coat?: boolean;
  child?: boolean;
}
const OUTFITS: Record<string, Outfit> = {
  walt: { shirt: NAVY, legs: 0x2b2b30, hair: 0xb9b6ae, skin: 0xe4b797, cap: true },
  nora: { shirt: 0xd8735a, legs: 0x3a3f4a, hair: 0x4a2f22, skin: 0xe8c2a4, long: true, apron: true },
  marcus: { shirt: 0x6b7a4a, legs: 0x4a3a2e, hair: 0x2a2320, skin: 0xa96f4e },
  amara: { shirt: WHITE, legs: 0x2a3340, hair: 0x1c1512, skin: 0x7a4e36, long: true, coat: true },
  vivian: { shirt: 0x6b6f7a, legs: 0x55596a, hair: 0x8a4a2a, skin: 0xf0d2bc, long: true },
  eli: { shirt: 0xb23a2c, legs: 0x3b5068, hair: 0xc9a060, skin: 0xd8a985, child: true },
  ped1: { shirt: 0x8a5a7a, legs: 0x3a3f4a, hair: 0x6a4a30, skin: 0xe8c2a4, long: true },
  ped2: { shirt: 0x3d5a6b, legs: 0x4a4a4a, hair: 0x2a2320, skin: 0xc48a5e },
  ped3: { shirt: 0xd9c46a, legs: 0x3a3a44, hair: 0x9a9a92, skin: 0xe4b797 },
  ped4: { shirt: 0x5f8f6a, legs: 0x2f3a44, hair: 0x1c1512, skin: 0x9a6a4a, long: true },
  player_m: { shirt: 0x3d6b7a, legs: 0x2f3a44, hair: 0x3a2a20, skin: 0xdcb08f },
  player_f: { shirt: 0x7a4f6b, legs: 0x3a3f4a, hair: 0x4a2f22, skin: 0xdcb08f, long: true },
};

const lerp = THREE.MathUtils.lerp;

/** A jointed figure with a procedural gait, standing in for a Rocketbox avatar. */
export class Mannequin {
  root = new THREE.Group();
  head: THREE.Object3D;
  height: number;
  private hips = new THREE.Group();
  private chest = new THREE.Group();
  private neck = new THREE.Group();
  private uArm: THREE.Group[] = [];
  private fArm: THREE.Group[] = [];
  private thigh: THREE.Group[] = [];
  private calf: THREE.Group[] = [];
  private hipY: number;
  private clip: Clip = "idle";
  private speed = 1;
  private ph = Math.random() * 6;
  private t = Math.random() * 10;

  constructor(name: string, female: boolean) {
    const o = OUTFITS[name] ?? (female ? OUTFITS.player_f : OUTFITS.player_m);
    const s = o.child ? 0.74 : female ? 0.96 : 1;
    const shoulder = (female ? 0.17 : 0.2) * s;
    const hipW = 0.09 * s;
    const limb = (len: number, r: number, color: number, parent: THREE.Object3D, x: number, y: number, z: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - r * 2, 4, 10), mat(color, 0.8));
      m.position.y = -len / 2;
      pivot.add(m);
      parent.add(pivot);
      return pivot;
    };
    this.hipY = 0.92 * s;
    this.hips.position.y = this.hipY;
    this.root.add(this.hips);
    // torso, head
    this.hips.add(this.chest);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry((female ? 0.13 : 0.15) * s, 0.3 * s, 4, 12), mat(o.coat ? WHITE : o.shirt, 0.85));
    torso.position.y = 0.3 * s;
    torso.scale.set(1.1, 1, 0.75);
    this.chest.add(torso);
    const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.13 * s, 0.08 * s, 4, 12), mat(o.legs, 0.85));
    pelvis.position.y = 0.04 * s;
    pelvis.scale.set(1.15, 1, 0.8);
    this.chest.add(pelvis);
    if (o.apron) {
      const ap = new THREE.Mesh(new THREE.BoxGeometry(0.26 * s, 0.42 * s, 0.015), mat(CREAM, 0.9));
      ap.position.set(0, 0.22 * s, 0.125 * s);
      this.chest.add(ap);
    }
    this.neck.position.y = 0.56 * s;
    this.chest.add(this.neck);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * s, 0.05 * s, 0.09 * s, 10), mat(o.skin, 0.7));
    neck.position.y = 0.03 * s;
    this.neck.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 18, 14), mat(o.skin, 0.65));
    head.position.y = 0.16 * s;
    head.scale.set(0.92, 1, 0.95);
    this.neck.add(head);
    this.head = head;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.117 * s, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(o.hair, 0.9));
    hair.position.set(0, 0.165 * s, -0.012 * s);
    hair.scale.set(0.95, 1, 0.98);
    this.neck.add(hair);
    if (o.long) {
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.085 * s, 0.22 * s, 14, 1, false, Math.PI * 0.5, Math.PI), mat(o.hair, 0.9));
      back.position.set(0, 0.07 * s, -0.035 * s);
      this.neck.add(back);
    }
    if (o.cap) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.12 * s, 0.04 * s, 16), mat(0x3a3f45, 0.9));
      cap.position.y = 0.245 * s;
      const peak = new THREE.Mesh(new THREE.BoxGeometry(0.16 * s, 0.012, 0.09 * s), mat(0x3a3f45, 0.9));
      peak.position.set(0, 0.228 * s, 0.1 * s);
      this.neck.add(cap, peak);
    }
    for (const k of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012 * s, 8, 6), mat(0x241c18, 0.4));
      eye.position.set(k * 0.038 * s, 0.175 * s, 0.1 * s);
      this.neck.add(eye);
    }
    // arms and legs; index 0 is the left side
    for (const k of [-1, 1]) {
      const u = limb(0.3 * s, 0.05 * s, o.coat ? WHITE : o.shirt, this.chest, k * shoulder, 0.5 * s, 0);
      const f = limb(0.27 * s, 0.043 * s, o.coat ? WHITE : o.skin, u, 0, -0.3 * s, 0);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045 * s, 10, 8), mat(o.skin, 0.7));
      hand.position.y = -0.28 * s;
      f.add(hand);
      this.uArm.push(u);
      this.fArm.push(f);
      const th = limb(0.44 * s, 0.07 * s, o.legs, this.hips, k * hipW, 0, 0);
      const ca = limb(0.44 * s, 0.055 * s, o.legs, th, 0, -0.44 * s, 0);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 0.07 * s, 0.25 * s), mat(0x2a2522, 0.8));
      foot.position.set(0, -0.44 * s, 0.05 * s);
      ca.add(foot);
      this.thigh.push(th);
      this.calf.push(ca);
    }
    this.root.traverse((m) => {
      if (m instanceof THREE.Mesh) m.castShadow = m.receiveShadow = true;
    });
    this.height = 1.75 * s;
    this.update(0, false);
  }

  set(clip: Clip, speed: number) {
    this.clip = clip;
    this.speed = speed;
  }

  update(dt: number, speaking: boolean) {
    const c = this.clip;
    const run = c === "run",
      walk = run || c === "walk";
    this.ph += dt * (walk ? (run ? 10 : 7.4) * this.speed : 2);
    this.t += dt;
    const k = dt > 0 ? Math.min(1, dt * 9) : 1;
    const ease = (o: THREE.Object3D, axis: "x" | "y" | "z", v: number) => (o.rotation[axis] = lerp(o.rotation[axis], v, k));
    let hipY = this.hipY,
      lean = 0,
      headX = 0,
      headY = Math.sin(this.t * 0.35) * 0.12;
    if (walk) {
      const A = run ? 0.85 : 0.5,
        K = run ? 1.3 : 0.9,
        arm = run ? 0.8 : 0.42;
      for (let i = 0; i < 2; i++) {
        const p = this.ph + i * Math.PI;
        ease(this.thigh[i], "x", -Math.sin(p) * A);
        ease(this.calf[i], "x", Math.max(0, Math.cos(p)) * K);
        ease(this.uArm[i], "x", Math.sin(p) * arm);
        ease(this.uArm[i], "z", -(i * 2 - 1) * 0.08);
        ease(this.fArm[i], "x", run ? -1.3 : -0.4 - Math.max(0, Math.sin(p)) * 0.3);
      }
      hipY += Math.abs(Math.sin(this.ph)) * (run ? 0.05 : 0.025) - 0.012;
      lean = run ? 0.2 : 0.05;
    } else if (c === "sit") {
      hipY = this.hipY - 0.43;
      for (let i = 0; i < 2; i++) {
        ease(this.thigh[i], "x", -1.5);
        ease(this.calf[i], "x", 1.45);
        ease(this.uArm[i], "x", -0.55);
        ease(this.uArm[i], "z", -(i * 2 - 1) * 0.12);
        ease(this.fArm[i], "x", -1.15);
      }
      lean = 0.06;
    } else {
      const b = Math.sin(this.t * 1.4);
      hipY += b * 0.004;
      const talking = c === "talk" || c === "talk2";
      for (let i = 0; i < 2; i++) {
        ease(this.thigh[i], "x", 0);
        ease(this.calf[i], "x", 0);
        ease(this.uArm[i], "x", b * 0.02);
        ease(this.uArm[i], "z", -(i * 2 - 1) * 0.07);
        ease(this.fArm[i], "x", -0.14);
      }
      if (talking) {
        ease(this.uArm[1], "x", -0.45 + Math.sin(this.t * 3.1) * 0.15);
        ease(this.fArm[1], "x", -1.3 + Math.sin(this.t * 5.3) * 0.25);
        if (c === "talk2") ease(this.uArm[0], "x", -0.25 + Math.sin(this.t * 2.3) * 0.1);
      }
      if (speaking) headX = Math.sin(this.t * 4.7) * 0.05;
      if (c === "look") headY = Math.sin(this.t * 0.9) * 0.5;
    }
    this.hips.position.y = lerp(this.hips.position.y, hipY, k);
    ease(this.chest, "x", lean);
    ease(this.neck, "x", headX);
    ease(this.neck, "y", headY);
  }
}

/* ---------------------------------- dog ----------------------------------- */

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * A beagle-shaped stand-in whose bones carry the names `Dog.update` drives.
 * First-level bones are turned so their local Z is the world X axis, which is
 * what the gait code rotates legs around; nested bones inherit that frame.
 */
export function standInDog(): THREE.Group {
  const g = new THREE.Group();
  const tan = 0xc08a52,
    white = 0xf0e6d6,
    dark = 0x4a3324;
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number, turn: boolean) => {
    const b = new THREE.Group();
    b.name = "beagle_" + name;
    b.position.set(x, y, z);
    if (turn) b.quaternion.setFromAxisAngle(Y_AXIS, Math.PI / 2);
    parent.add(b);
    return b;
  };
  const body = new Part();
  body.add(new THREE.CapsuleGeometry(0.1, 0.3, 6, 12).rotateX(Math.PI / 2), tan, 0, 0.36, 0);
  body.add(new THREE.CapsuleGeometry(0.07, 0.14, 4, 10).rotateX(Math.PI / 2), white, 0, 0.3, 0.1);
  g.add(body.g);
  // head hangs off the neck; in bone space forward is -X
  const neck = bone("Neck1", g, 0, 0.44, 0.2, true);
  const head = new Part();
  head.box(0.17, 0.15, 0.16, tan, -0.07, 0.06, 0);
  head.box(0.1, 0.07, 0.08, white, -0.19, 0.02, 0);
  head.sph(0.02, 0x151515, -0.245, 0.04, 0, 0.4);
  for (const k of [-1, 1]) {
    head.box(0.03, 0.12, 0.06, dark, -0.05, 0.0, k * 0.1);
    head.sph(0.012, 0x151515, -0.15, 0.09, k * 0.045, 0.4);
  }
  neck.add(head.g);
  for (const [upper, lower, x, z] of [
    ["L_UpperArm", "L_Forearm", 0.07, 0.14],
    ["R_UpperArm", "R_Forearm", -0.07, 0.14],
    ["L_Thigh", "L_Calf", 0.07, -0.13],
    ["R_Thigh", "R_Calf", -0.07, -0.13],
  ] as const) {
    const u = bone(upper, g, x, 0.3, z, true);
    const um = new Part();
    um.cyl(0.03, 0.028, 0.15, tan, 0, -0.07, 0, undefined, 10);
    u.add(um.g);
    const l = bone(lower, u, 0, -0.14, 0, false);
    const lm = new Part();
    lm.cyl(0.026, 0.022, 0.15, tan, 0, -0.07, 0, undefined, 10);
    lm.sph(0.03, white, -0.01, -0.15, 0);
    l.add(lm.g);
  }
  // tail: three short segments pointing up and back (local +X is backwards)
  let parent: THREE.Object3D = g;
  let name = "Tail";
  let pos: [number, number, number] = [0, 0.46, -0.2];
  for (let i = 0; i < 3; i++) {
    const t = bone(name, parent, ...pos, i === 0);
    const seg = new Part();
    seg.cyl(0.018 - i * 0.004, 0.022 - i * 0.004, 0.09, i === 2 ? white : tan, 0.036, 0.027, 0, [0, 0, -0.93], 8);
    t.add(seg.g);
    parent = t;
    name = `Tail${i + 1}`;
    pos = [0.072, 0.054, 0];
  }
  g.traverse((m) => {
    if (m instanceof THREE.Mesh) m.castShadow = m.receiveShadow = true;
  });
  return g;
}
