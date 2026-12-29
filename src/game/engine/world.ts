import * as THREE from "three";
import { Tree } from "@dgreenheck/ez-tree";
import { Assets, Builder, signTexture } from "./build";
import { LIGHT, ROOMS, headland, noise, solid, terrain } from "./layout";

export interface World {
  /** Glass that glows after dark. */
  windows: THREE.MeshStandardMaterial[];
  bulbs: THREE.MeshStandardMaterial;
  lamps: THREE.Vector3[];
  festival: THREE.Group;
  beam: THREE.Group;
  lens: THREE.MeshStandardMaterial;
  flames: THREE.MeshStandardMaterial;
  boats: THREE.Object3D[];
  town: THREE.Group;
  interior: { home: THREE.Group; cafe: THREE.Group };
}

type Opt = { x?: number; y?: number; z?: number; ry?: number; fit?: number; s?: number; col?: boolean | number; zone?: "town" | "home" | "cafe" };

export async function buildWorld(scene: THREE.Scene, A: Assets, detail: 0 | 1 | 2): Promise<World> {
  const town = new THREE.Group();
  const home = new THREE.Group();
  const cafe = new THREE.Group();
  scene.add(town, home, cafe);
  const jobs: Promise<unknown>[] = [];
  const v = new THREE.Vector3();

  /** Put a scanned prop on the ground. `fit` scales its longest side to that many metres. */
  const put = (name: string, o: Opt, parent: THREE.Object3D = town) => {
    jobs.push(
      A.model(name).then((src) => {
        const m = src.clone();
        const b = new THREE.Box3().setFromObject(m);
        const size = b.getSize(new THREE.Vector3());
        const s = o.fit ? o.fit / (Math.max(size.x, size.y, size.z) || 1) : (o.s ?? 1);
        const c = b.getCenter(new THREE.Vector3());
        const g = new THREE.Group();
        m.position.sub(new THREE.Vector3(c.x, b.min.y, c.z));
        g.add(m);
        g.scale.setScalar(s);
        g.rotation.y = o.ry ?? 0;
        g.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
        parent.add(g);
        if (o.col) {
          const q = Math.abs(Math.sin(o.ry ?? 0)) > 0.7;
          const w = (q ? size.z : size.x) * s,
            d = (q ? size.x : size.z) * s;
          solid(o.zone ?? "town", o.x ?? 0, o.z ?? 0, w * 0.9, d * 0.9, size.y * s);
        }
        return g;
      }),
    );
  };

  /* ------------------------------ materials ----------------------------- */
  const M = {
    asphalt: A.pbr("asphalt_02", 4, { color: 0xc9c9cc }),
    paver: A.pbr("concrete_pavers", 2.2, { color: 0xe6e0d8 }),
    herring: A.pbr("herringbone_pavement", 2.2, { color: 0xf2e8dc }),
    brick: A.pbr("brick_wall_006", 3),
    brickDark: A.pbr("brick_wall_001", 2),
    plaster: A.pbr("white_plaster_02", 3, { color: 0xffffff }),
    plasterBlue: A.pbr("white_plaster_02", 3, { color: 0xa9c3cf }),
    plasterPink: A.pbr("white_plaster_02", 3, { color: 0xf0c3ae }),
    plasterYellow: A.pbr("white_plaster_02", 3, { color: 0xf3dba0 }),
    plasterGreen: A.pbr("white_plaster_02", 3, { color: 0xb4c7a6 }),
    siding: A.pbr("white_planks_clean", 1.6, { color: 0xffffff }),
    blue: A.pbr("blue_painted_planks", 1.8, { color: 0xd8e8ee }),
    stone: A.pbr("castle_brick_02_white", 3),
    slate: A.pbr("grey_roof_tiles", 3),
    slate2: A.pbr("roof_slates_02", 2.6, { color: 0x9a9aa2 }),
    clay: A.pbr("clay_roof_tiles_02", 3),
    deck: A.pbr("weathered_planks", 2, { color: 0xffeedd }),
    darkWood: A.pbr("dark_wooden_planks", 2),
    floor: A.pbr("dark_wooden_planks", 1.8, { color: 0xffe6cc, key: "homefloor" }),
    cafeFloor: A.pbr("dark_wooden_planks", 1.8, { color: 0xffe2c4 }),
    wallpaper: A.pbr("painted_plaster_wall", 3, { color: 0xf4eadb }),
    concrete: A.pbr("concrete_wall_008", 3),
    white: A.flat(0xf1eee6, 0.55),
    black: A.flat(0x1d2023, 0.45, 0.4),
    iron: A.flat(0x2f4a55, 0.5, 0.5),
    red: A.flat(0xb8382a, 0.5),
    green: A.flat(0x29473d, 0.55),
    navy: A.flat(0x22384a, 0.55),
    cream: A.flat(0xe9dfc8, 0.7),
  };

  const windows: THREE.MeshStandardMaterial[] = [];
  const glass = (photo: string, glow = 1) => {
    const t = A.texture(`/photos/${photo}.webp`);
    const m = new THREE.MeshStandardMaterial({ color: 0x5d6970, map: t, emissive: 0xffc98a, emissiveMap: t, emissiveIntensity: 0, roughness: 0.08, metalness: 0.15, envMapIntensity: 1.6 });
    m.userData = { glass: false, glow };
    windows.push(m);
    return m;
  };
  const G = { living: glass("living"), warm: glass("warm"), sofa: glass("sofa"), cafe: glass("cafe", 1.5), books: glass("books", 1.2), tools: glass("tools"), workshop: glass("workshop", 1.1) };
  const homes = [G.living, G.warm, G.sofa];

  const bulbs = new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xffc27a, emissiveIntensity: 0 });
  const flames = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xff9a3c, emissiveIntensity: 2.4 });

  /* ------------------------------- terrain ------------------------------ */
  {
    const W = 460,
      D = 330,
      nx = 230,
      nz = 165;
    const g = new THREE.PlaneGeometry(W, D, nx, nz).rotateX(-Math.PI / 2).translate(10, 0, -75);
    const p = g.attributes.position;
    const mix = new Float32Array(p.count);
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i);
      const y = terrain(x, z);
      const flat = z > 3 && z < 25 && x > -74 && x < 62;
      p.setY(i, flat && z < 24 ? y - 0.06 : y);
      const beach = x < -34 && z > 13 ? Math.min(1, (z - 13) / 6) : 0;
      const shore = y < -0.3 ? 1 : 0;
      mix[i] = Math.max(beach, shore);
      uv.setXY(i, x / 5, z / 5);
    }
    g.setAttribute("aSand", new THREE.BufferAttribute(mix, 1));
    g.computeVertexNormals();
    const sand = A.texture("/textures/coast_sand_01_d.webp");
    const dirt = A.texture("/textures/aerial_grass_rock_d.webp");
    const m = new THREE.MeshStandardMaterial({ map: A.texture("/textures/rocky_terrain_02_d.webp"), normalMap: A.texture("/textures/rocky_terrain_02_n.webp", false), roughness: 1 });
    m.onBeforeCompile = (s) => {
      s.uniforms.tSand = { value: sand };
      s.uniforms.tDirt = { value: dirt };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aSand; varying float vSand; varying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSand = aSand; vW = position;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D tSand, tDirt; varying float vSand; varying vec3 vW;")
        .replace(
          "#include <map_fragment>",
          `vec3 gA = texture2D(map, vMapUv).rgb; vec3 gB = texture2D(map, vMapUv * 0.23 + 0.4).rgb;
           vec3 grass = mix(gA, gB, 0.45) * vec3(1.35, 1.25, 1.1);
           float patchy = smoothstep(0.35, 0.75, texture2D(tDirt, vMapUv * 0.09).g * 1.9 - 0.15);
           grass = mix(texture2D(tDirt, vMapUv * 0.6).rgb * vec3(0.8, 0.86, 0.75), grass, patchy);
           vec3 sandC = mix(texture2D(tSand, vMapUv * 1.3).rgb, texture2D(tSand, vMapUv * 0.27).rgb, 0.5) * vec3(1.75, 1.62, 1.42);
           float wet = smoothstep(-0.7, -1.6, vW.y);
           sandC *= mix(1.0, 0.45, wet);
           diffuseColor.rgb *= mix(grass, sandC, smoothstep(0.25, 0.75, vSand));`,
        );
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    town.add(mesh);
  }

  /* -------------------------------- street ------------------------------ */
  const B = new Builder();
  B.box(136, 0.1, 6, M.asphalt, -8, -0.02, 11);
  B.box(136, 0.3, 4.6, M.paver, -8, -0.01, 5.7);
  B.box(98, 0.3, 10.2, M.herring, 13, -0.01, 19.1);
  B.box(136, 0.32, 0.18, M.concrete, -8, -0.01, 8.05);
  B.box(98, 0.32, 0.18, M.concrete, 13, -0.01, 13.95);
  const paint = A.flat(0xd9d6c8, 0.9);
  for (let x = -73; x < 58; x += 5) B.box(2, 0.012, 0.13, paint, x, 0.034, 11);
  for (let i = 0; i < 6; i++) B.box(0.55, 0.012, 4.6, paint, 4.4 + i * 1.05, 0.034, 11);
  // sea wall with railings, open at the pier
  for (const [a, b] of [
    [-36, 5.9],
    [12.1, 62],
  ]) {
    const w = b - a,
      c = (a + b) / 2;
    B.box(w, 7.4, 0.9, M.stone, c, -3.45, 24.1);
    B.box(w, 0.16, 1.1, M.concrete, c, 0.32, 24.1);
    for (let x = a + 0.4; x < b; x += 1.9) B.add(new THREE.CylinderGeometry(0.035, 0.045, 1, 8), M.iron, x, 0.85, 24);
    for (const y of [0.75, 1.02, 1.34]) B.add(new THREE.CylinderGeometry(0.026, 0.026, w - 0.4, 6), M.iron, c, y, 24, [0, 0, Math.PI / 2]);
  }
  // pier
  B.box(6.2, 0.16, 48.8, M.deck, 9, 0.02, 48, "swap");
  for (let z = 26; z < 73; z += 5.2)
    for (const x of [6.3, 11.7]) {
      B.add(new THREE.CylinderGeometry(0.2, 0.24, 9, 10), M.darkWood, x, -4.4, z);
      B.box(5.8, 0.28, 0.28, M.darkWood, 9, -0.25, z);
    }
  for (const x of [6.05, 11.95]) {
    for (let z = 24.6; z < 72.4; z += 2.3) B.box(0.12, 1.1, 0.12, M.darkWood, x, 0.6, z);
    B.box(0.16, 0.08, 48, M.deck, x, 1.18, 48.3, "swap");
    for (const y of [0.45, 0.82]) B.box(0.05, 0.09, 48, M.deck, x, y, 48.3, "swap");
  }
  B.box(6, 0.08, 0.16, M.deck, 9, 1.18, 72.3);
  for (const y of [0.45, 0.82]) B.box(6, 0.09, 0.05, M.deck, 9, y, 72.3);

  /* ------------------------------- buildings ---------------------------- */
  interface House {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    wall: THREE.Material;
    roof: THREE.Material;
    y?: number;
    ry?: number;
    floors?: number;
    door?: THREE.Material | null;
    doorX?: number;
    trim?: THREE.Material;
    shop?: { color: THREE.Material; glass: THREE.Material; sign: string; bg: string; fg: string; awning?: [string, string] };
    glass?: THREE.Material[];
    chimney?: boolean;
    far?: boolean;
    corner?: THREE.Material;
  }
  const frame = (w: number, h: number, x: number, y: number, z: number, g: THREE.Material, trim: THREE.Material, bars = true) => {
    B.add(new THREE.PlaneGeometry(w, h), g, x, y, z + 0.02, [0, 0, 0], "keep");
    const t = 0.09;
    B.box(w + t * 2, t, 0.14, trim, x, y + h / 2 + t / 2, z + 0.05);
    B.box(t, h, 0.14, trim, x - w / 2 - t / 2, y, z + 0.05);
    B.box(t, h, 0.14, trim, x + w / 2 + t / 2, y, z + 0.05);
    B.box(w + 0.34, 0.08, 0.26, trim, x, y - h / 2 - 0.04, z + 0.1);
    if (bars) {
      B.box(w, 0.055, 0.06, trim, x, y, z + 0.04);
      B.box(0.035, h, 0.05, trim, x, y, z + 0.035);
    }
  };
  const house = (o: House) => {
    const { w, d, h } = o;
    const y0 = o.y ?? 0;
    B.at(o.x, y0, o.z, o.ry ?? 0);
    const trim = o.trim ?? M.white;
    const deep = o.y === undefined ? 0 : 4;
    B.box(w, h + deep, d, o.wall, 0, (h - deep) / 2, -d / 2);
    B.box(w + 0.1, 0.5, d + 0.1, M.stone, 0, 0.2, -d / 2);
    // gable roof, ridge parallel to the street
    const rise = d * 0.34,
      over = 0.35;
    const len = Math.hypot(d / 2 + over, rise * (1 + (over * 2) / d));
    const ang = Math.atan2(rise, d / 2);
    const cy = h + rise / 2 - (over * rise) / d + 0.06;
    B.box(w + 0.5, 0.14, len, o.roof, 0, cy, -d / 4 + over / 2, "metres", [ang, 0, 0]);
    B.box(w + 0.5, 0.14, len, o.roof, 0, cy, (-d * 3) / 4 - over / 2, "metres", [-ang, 0, 0]);
    B.add(new THREE.CylinderGeometry(0.11, 0.11, w + 0.5, 8), M.concrete, 0, h + rise + 0.1, -d / 2, [0, 0, Math.PI / 2]);
    const tri = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]);
    B.add(new THREE.ShapeGeometry(tri), o.wall, w / 2 - 0.01, h, -d / 2, [0, Math.PI / 2, 0]);
    B.add(new THREE.ShapeGeometry(tri), o.wall, -w / 2 + 0.01, h, -d / 2, [0, -Math.PI / 2, 0]);
    // gutter and downpipe
    if (!o.far) {
      B.box(w + 0.4, 0.1, 0.13, M.black, 0, h - 0.06, 0.32);
      B.add(new THREE.CylinderGeometry(0.045, 0.045, h, 8), M.black, w / 2 - 0.2, h / 2, 0.09);
    }
    if (o.chimney !== false) {
      B.box(0.9, 1.9, 0.7, M.brickDark, w / 2 - 1.1, h + rise + 0.35, -d / 2);
      for (const k of [-0.2, 0.2]) B.add(new THREE.CylinderGeometry(0.11, 0.14, 0.45, 8), M.clay, w / 2 - 1.1 + k, h + rise + 1.5, -d / 2);
    }
    const floors = o.floors ?? 2,
      fh = h / floors;
    const gl = o.glass ?? homes;
    const n = Math.max(2, Math.round(w / 2.7));
    const doorX = o.doorX ?? -w / 2 + w / n / 2;
    for (let f = 0; f < floors; f++) {
      if (f === 0 && o.shop) continue;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w / n) * (i + 0.5);
        if (f === 0 && o.door !== null && Math.abs(x - doorX) < 1) continue;
        frame(1.05, 1.45, x, f * fh + fh * 0.56, 0, gl[(i + f + Math.abs(Math.round(o.x))) % gl.length], trim);
      }
    }
    if (o.door !== null && !o.shop) {
      B.box(1.25, 2.4, 0.08, trim, doorX, 1.2, 0.03);
      B.box(1, 2.15, 0.1, o.door ?? M.navy, doorX, 1.1, 0.06);
      for (const [dy, dh] of [
        [0.5, 0.75],
        [1.45, 0.8],
      ])
        for (const dx of [-0.23, 0.23]) B.box(0.34, dh, 0.03, trim === M.white ? (o.door ?? M.navy) : trim, doorX + dx, dy + 0.05, 0.12);
      B.add(new THREE.SphereGeometry(0.045, 10, 8), A.flat(0xc79a4b, 0.3, 0.9), doorX + 0.4, 1.05, 0.15);
      B.box(1.5, 0.16, 0.6, M.concrete, doorX, 0.18, 0.3);
    }
    if (o.shop) {
      const sh = o.shop;
      B.box(w - 0.3, 3.2, 0.22, sh.color, 0, 1.6, 0.06, "swap");
      const dw = 1.15;
      const each = (w - 0.9 - dw - 0.5) / 2;
      for (const k of [-1, 1]) {
        const cx = k * (dw / 2 + 0.25 + each / 2);
        B.add(new THREE.PlaneGeometry(each, 1.75), sh.glass, cx, 1.55, 0.19, [0, 0, 0], "keep");
        B.box(each + 0.16, 0.1, 0.2, trim, cx, 0.64, 0.2);
        B.box(each + 0.16, 0.1, 0.12, trim, cx, 2.46, 0.2);
        for (let j = 0; j <= 3; j++) B.box(0.07, 1.8, 0.1, trim, cx - each / 2 + (each / 3) * j, 1.55, 0.2);
        B.box(each, 0.05, 0.08, trim, cx, 2.0, 0.2);
      }
      B.box(dw, 2.3, 0.08, trim, 0, 1.15, 0.18);
      B.add(new THREE.PlaneGeometry(dw - 0.3, 1.45), sh.glass, 0, 1.4, 0.23, [0, 0, 0], "keep");
      B.box(0.04, 0.4, 0.05, A.flat(0xc79a4b, 0.3, 0.9), 0.42, 1.15, 0.25);
      const st = signTexture(sh.sign, { bg: sh.bg, fg: sh.fg, h: 120 });
      const sm = new THREE.MeshStandardMaterial({ map: st, roughness: 0.6 });
      B.box(w - 0.3, 0.12, 0.36, trim, 0, 3.42, 0.14);
      B.add(new THREE.PlaneGeometry(w - 0.5, 0.62), sm, 0, 3.06, 0.2, [0, 0, 0], "keep");
      if (sh.awning) {
        const c = document.createElement("canvas");
        c.width = 256;
        c.height = 8;
        const q = c.getContext("2d")!;
        for (let i = 0; i < 16; i++) {
          q.fillStyle = sh.awning[i % 2];
          q.fillRect(i * 16, 0, 16, 8);
        }
        const at = new THREE.CanvasTexture(c);
        at.colorSpace = THREE.SRGBColorSpace;
        const am = new THREE.MeshStandardMaterial({ map: at, roughness: 0.9, side: THREE.DoubleSide });
        B.add(new THREE.PlaneGeometry(w - 0.5, 1.5), am, 0, 2.52, 0.83, [-1.13, 0, 0], "keep");
        B.add(new THREE.PlaneGeometry(w - 0.5, 0.24), am, 0, 2.08, 1.5, [0, 0, 0], "keep");
      }
    }
    B.at();
    if (!o.far) solid("town", o.x, o.z - d / 2, w, d, h + rise);
  };

  house({ x: -46, z: 0, w: 9.5, d: 7, h: 3.3, floors: 1, wall: M.siding, roof: M.slate2, door: M.red, doorX: 0 });
  house({ x: -28, z: 3.4, w: 10.5, d: 9, h: 4.8, floors: 1, wall: M.brick, roof: M.slate, door: null, trim: M.green, chimney: false, glass: [G.tools], shop: { color: M.green, glass: G.workshop, sign: "BELL & SON · JOINERS", bg: "#1f3a31", fg: "#ecd9a6" } });
  house({ x: -17.8, z: 3.4, w: 7.4, d: 8, h: 6.2, wall: M.plasterYellow, roof: M.slate, door: M.navy });
  house({ x: -10, z: 3.4, w: 7.6, d: 8, h: 5.9, wall: M.plasterBlue, roof: M.slate2, door: M.red });
  house({ x: 0, z: 3.4, w: 11, d: 9, h: 6.4, wall: M.brick, roof: M.slate, shop: { color: M.blue, glass: G.cafe, sign: "THE LANTERN CAFÉ", bg: "#16384a", fg: "#f6e3b4", awning: ["#b23a2c", "#f3ead7"] } });
  house({ x: 9.6, z: 3.4, w: 7.4, d: 8, h: 6, wall: M.plasterPink, roof: M.clay, door: M.green });
  house({ x: 18.4, z: 3.4, w: 8.8, d: 8, h: 6.3, wall: M.plaster, roof: M.slate2, shop: { color: M.navy, glass: G.books, sign: "QUAY STORES", bg: "#22303c", fg: "#e9dfc8", awning: ["#2e5b4c", "#efe6d2"] } });
  house({ x: 27.4, z: 3.4, w: 8.2, d: 8, h: 5.8, wall: M.brickDark, roof: M.slate, door: M.navy });
  house({ x: 38, z: 3.4, w: 11.5, d: 9, h: 5.6, wall: M.plaster, roof: M.slate, door: null, glass: [G.living, G.sofa], shop: { color: M.plaster, glass: G.living, sign: "SALTMERE SURGERY", bg: "#eef1ee", fg: "#26594c" } });
  house({ x: 48.6, z: 3.4, w: 8, d: 8, h: 6, wall: M.plasterGreen, roof: M.clay, door: M.red });
  house({ x: 57, z: 3.4, w: 7.4, d: 8, h: 5.6, wall: M.siding, roof: M.slate2, door: M.navy });
  solid("town", -38.4, 1.7, 9.8, 3.6, 0.5);
  solid("town", -64, 1.7, 18, 3.8, 0.5);

  // the hillside, after the Sausalito reference
  const hillWalls = [M.siding, M.plasterYellow, M.brick, M.plasterPink, M.plaster, M.plasterBlue, M.plasterGreen];
  const hillRoofs = [M.slate, M.clay, M.slate2];
  const taken: [number, number][] = [];
  for (let i = 0, k = 0; k < (detail ? 42 : 28) && i < 400; i++) {
    const x = -92 + noise(i * 1.7, 3) * 200,
      z = -24 - noise(i * 2.3, 9) * 88;
    if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < 13)) continue;
    taken.push([x, z]);
    house({ x, z, y: terrain(x, z) + 0.2, ry: (noise(i, 1) - 0.5) * 0.5, w: 7 + noise(i, 5) * 4, d: 7, h: 4 + (k % 2) * 1.8, floors: 1 + (k % 2), wall: hillWalls[k % 7], roof: hillRoofs[k % 3], door: M.navy, far: true });
    k++;
  }

  /* --------------------------- harbour office, etc. ---------------------- */
  {
    const x = 18.6,
      z = 20.6;
    B.box(4.2, 2.9, 3.6, M.blue, x, 1.5, z, "metres");
    B.box(4.8, 0.14, 2.3, M.slate, x, 3.35, z - 0.98, "metres", [-0.42, 0, 0]);
    B.box(4.8, 0.14, 2.3, M.slate, x, 3.35, z + 0.98, "metres", [0.42, 0, 0]);
    const gab = new THREE.Shape([new THREE.Vector2(-1.8, 0), new THREE.Vector2(1.8, 0), new THREE.Vector2(0, 0.82)]);
    for (const k of [-1, 1]) B.add(new THREE.ShapeGeometry(gab), M.blue, x + k * 2.09, 2.94, z, [0, (k * Math.PI) / 2, 0]);
    // north side faces the road: door and window
    B.at(x, 0, z - 1.8, Math.PI);
    B.box(1, 2.1, 0.1, M.red, 1.05, 1.18, 0.04);
    frame(1.5, 1.1, -0.8, 1.65, 0.0, G.tools, M.white);
    const s = new THREE.MeshStandardMaterial({ map: signTexture("HARBOUR OFFICE", { bg: "#f0ead9", fg: "#22384a", h: 130 }), roughness: 0.7 });
    B.add(new THREE.PlaneGeometry(3.2, 0.42), s, 0, 2.62, 0.05, [0, 0, 0], "keep");
    B.at();
    solid("town", x, z, 4.2, 3.6, 3.4);
    put("lifebuoy", { x: x - 2.2, y: 1.2, z: z + 0.4, ry: Math.PI / 2, fit: 0.75 });
    put("Barrel_01", { x: x + 2.7, y: 0.14, z: z + 0.6, fit: 0.95, col: true });
    put("wooden_crate_01", { x: x - 2.8, y: 0.14, z: z + 1.2, fit: 0.8, col: true });
    put("wooden_crate_01", { x: x - 2.75, y: 0.14, z: z + 2.1, ry: 0.4, fit: 0.6, col: true });
  }
  {
    // bus shelter
    const x = 53.5,
      z = 16.6;
    for (const [a, b] of [
      [-1.9, -0.6],
      [1.9, -0.6],
      [-1.9, 0.6],
      [1.9, 0.6],
    ])
      B.box(0.09, 2.5, 0.09, M.iron, x + a, 1.35, z + b);
    B.box(4.3, 0.1, 1.7, M.iron, x, 2.62, z);
    B.box(3.8, 0.08, 0.42, M.deck, x, 0.6, z + 0.35);
    const pane = new THREE.MeshPhysicalMaterial({ color: 0xcfe0e2, transparent: true, opacity: 0.22, roughness: 0.05 });
    pane.userData.glass = true;
    B.box(3.7, 1.7, 0.03, pane, x, 1.5, z + 0.6);
    solid("town", x, z + 0.35, 4, 0.6, 2.4);
    B.box(0.07, 2.8, 0.07, M.iron, x - 3, 1.5, z - 1);
    const s = new THREE.MeshStandardMaterial({ map: signTexture("BUS", { bg: "#b8382a", fg: "#fff6e4", w: 256, h: 160 }), side: THREE.DoubleSide });
    B.add(new THREE.PlaneGeometry(0.8, 0.5), s, x - 3, 2.6, z - 1.05, [0, Math.PI, 0], "keep");
  }
  {
    // Meridian's hoarding on the headland path
    const x = 68.5,
      z = 27,
      y = terrain(x, z);
    const s = new THREE.MeshStandardMaterial({ map: signTexture("SALTMERE MARINA RESIDENCES", { bg: "#e9ecee", fg: "#15324a", h: 420, font: '"Figtree Variable", sans-serif', sub: "Meridian Developments. Sea views from £285,000." }), roughness: 0.5 });
    B.at(x, y, z, Math.PI + 0.55);
    for (const a of [-1.9, 1.9]) B.box(0.14, 3.4, 0.14, M.darkWood, a, 1.4, -0.1);
    B.box(4.6, 1.95, 0.08, M.white, 0, 2.2, -0.05);
    B.add(new THREE.PlaneGeometry(4.5, 1.85), s, 0, 2.2, 0.01, [0, 0, 0], "keep");
    B.at();
    solid("town", x, z, 3.6, 1.6, 3);
  }
  // cottage garden: picket fence and a path
  for (let x = -55.6; x <= -36.4; x += 0.42) {
    if (Math.abs(x + 46) < 0.9) continue;
    B.box(0.09, 0.95, 0.025, M.white, x, 0.5, 3.25);
  }
  for (const [a, b] of [
    [-55.6, -47],
    [-45, -36.4],
  ])
    for (const y of [0.35, 0.72]) B.box(b - a, 0.07, 0.04, M.white, (a + b) / 2, y, 3.22);
  solid("town", -51.4, 3.25, 8.6, 0.1, 1);
  solid("town", -40.6, 3.25, 8.6, 0.1, 1);
  B.box(1.5, 0.1, 3.4, M.paver, -46, 0.0, 1.8);

  /* ------------------------------ lighthouse ---------------------------- */
  const lens = new THREE.MeshStandardMaterial({ color: 0xcfe6e0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.72, emissive: 0xffdf9e, emissiveIntensity: 0, side: THREE.DoubleSide });
  lens.userData.glass = true;
  {
    const y0 = LIGHT.top - 17;
    B.at(LIGHT.x, y0, LIGHT.z);
    const redP = A.pbr("white_plaster_02", 3, { color: 0xd0402f });
    const r = (t: number) => 2.6 - t * 0.85;
    for (let i = 0; i < 5; i++) B.add(new THREE.CylinderGeometry(r((i + 1) / 5), r(i / 5), 3.4, 40, 1, true), i % 2 ? M.plaster : redP, 0, 1.7 + i * 3.4, 0);
    B.add(new THREE.CylinderGeometry(3, 3.3, 1.6, 40), M.stone, 0, -0.3, 0);
    B.add(new THREE.CylinderGeometry(3, 2.1, 0.9, 40), M.plaster, 0, 16.55, 0);
    B.add(new THREE.CylinderGeometry(3.05, 3.05, 0.14, 40), M.deck, 0, 17.03, 0);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      B.add(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6), M.black, Math.cos(a) * 2.95, 17.6, Math.sin(a) * 2.95);
    }
    for (const y of [17.5, 17.85, 18.18]) B.add(new THREE.TorusGeometry(2.95, 0.03, 6, 48), M.black, 0, y, 0, [Math.PI / 2, 0, 0]);
    B.add(new THREE.CylinderGeometry(1.55, 1.55, 0.7, 24), M.white, 0, 17.4, 0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      B.box(0.06, 2.2, 0.06, M.black, Math.cos(a) * 1.5, 18.8, Math.sin(a) * 1.5);
    }
    for (const y of [18.4, 19.1]) B.add(new THREE.TorusGeometry(1.5, 0.025, 6, 40), M.black, 0, y, 0, [Math.PI / 2, 0, 0]);
    const lg = new THREE.MeshPhysicalMaterial({ color: 0xdcebea, transparent: true, opacity: 0.16, roughness: 0.02 });
    lg.userData.glass = true;
    B.add(new THREE.CylinderGeometry(1.47, 1.47, 2.2, 32, 1, true), lg, 0, 18.8, 0);
    // Fresnel lens: stacked prisms
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const bulge = Math.sin(t * Math.PI) * 0.42 + 0.3;
      prof.push(new THREE.Vector2(bulge + (i % 2) * 0.07, t * 1.7));
    }
    B.add(new THREE.LatheGeometry(prof, 32), lens, 0, 17.95, 0);
    B.add(new THREE.CylinderGeometry(0.4, 0.5, 0.35, 20), A.flat(0xb58a45, 0.35, 0.9), 0, 17.85, 0);
    B.add(new THREE.ConeGeometry(1.85, 1.2, 32), M.red, 0, 20.5, 0);
    B.add(new THREE.SphereGeometry(0.24, 16, 12), M.red, 0, 21.2, 0);
    B.add(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6), M.black, 0, 22, 0);
    // door and slit windows, facing the town
    B.box(1.4, 2.5, 0.5, M.white, 0, 1.2, -2.42);
    B.box(1.05, 2.15, 0.2, M.green, 0, 1.08, -2.62);
    for (const y of [6, 10.6]) B.box(0.55, 1, 0.3, M.black, 0, y, -(2.6 - (y / 17) * 0.85) - 0.02);
    B.at();
  }
  const beam = new THREE.Group();
  beam.position.set(LIGHT.x, LIGHT.top + 1.8, LIGHT.z);
  {
    const g = new THREE.CylinderGeometry(0.5, 11, 190, 32, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 95);
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { k: { value: 1 } },
      vertexShader: "varying float d; varying vec3 n; varying vec3 e; void main(){ d = position.z/190.; vec4 p = modelViewMatrix*vec4(position,1.); n = normalMatrix*normal; e = -p.xyz; gl_Position = projectionMatrix*p; }",
      fragmentShader: "uniform float k; varying float d; varying vec3 n; varying vec3 e; void main(){ float f = pow(abs(dot(normalize(n),normalize(e))),2.2); gl_FragColor = vec4(vec3(1.,.86,.6)*f*pow(1.-d,1.7)*.55*k,1.); }",
    });
    const a = new THREE.Mesh(g, m);
    a.rotation.x = -0.02;
    beam.add(a);
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const q = c.getContext("2d")!;
    const gr = q.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,240,205,1)");
    gr.addColorStop(0.15, "rgba(255,214,140,.75)");
    gr.addColorStop(0.45, "rgba(255,190,100,.16)");
    gr.addColorStop(1, "rgba(255,180,90,0)");
    q.fillStyle = gr;
    q.fillRect(0, 0, 128, 128);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, color: new THREE.Color(2, 2, 2) }));
    halo.scale.setScalar(13);
    beam.add(halo);
    beam.visible = false;
    town.add(beam);
  }

  B.finish(town);

  /* ------------------------------- street props ------------------------- */
  const lamps: THREE.Vector3[] = [];
  for (let x = -32; x < 60; x += 13) {
    if (Math.abs(x - 9) < 3) continue;
    put("street_lamp_01", { x, y: 0.14, z: 15.2, fit: 4.4 });
    solid("town", x, 15.2, 0.3, 0.3, 1);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), bulbs);
    lamp.position.set(x, 3.98, 15.2);
    town.add(lamp);
    lamps.push(new THREE.Vector3(x, 3.9, 15.2));
  }
  for (let z = 30; z < 72; z += 10) {
    const x = z % 20 ? 6.35 : 11.65;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3, 8), M.iron);
    post.position.set(x, 1.5, z);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), bulbs);
    lamp.position.set(x, 3.1, z);
    post.castShadow = true;
    town.add(post, lamp);
    lamps.push(new THREE.Vector3(x, 3, z));
  }
  for (const x of [-24, -11, 24, 37]) {
    put("painted_wooden_bench", { x, y: 0.14, z: 21.6, ry: 0, fit: 1.45, col: true });
  }
  for (const [x, z] of [
    [-20, 18.4],
    [-4, 18.2],
    [28, 18.4],
    [44, 18.6],
  ])
    put("planter_box_01", { x, y: 0.14, z, fit: 1.5, col: true });
  put("outdoor_table_chair_set_01", { x: -3.6, y: 0.14, z: 6.1, fit: 2.1, col: true });
  put("outdoor_table_chair_set_01", { x: 3.6, y: 0.14, z: 6.1, ry: 1.2, fit: 2.1, col: true });
  put("standing_chalkboard_01", { x: 1.5, y: 0.14, z: 5.3, ry: 0.2, fit: 1.05, col: true });
  put("wooden_picnic_table", { x: 90, y: terrain(90, 28), z: 28, ry: 0.4, fit: 2, col: true });
  put("covered_car", { x: 21, y: 0.03, z: 9.2, ry: Math.PI / 2, fit: 4.3, col: true });
  put("covered_car", { x: -18, y: 0.03, z: 12.9, ry: -Math.PI / 2, fit: 4.3, col: true });
  put("utility_box_01", { x: 33, y: 0.14, z: 4, fit: 1.1, col: true });
  put("metal_tool_chest", { x: -32, y: 0.14, z: 4.6, fit: 1, col: true });
  put("WoodenTable_01", { x: -24, y: 0.14, z: 5, fit: 1.7, col: true });
  put("drill_press_01", { x: -22.8, y: 0.14, z: 4.3, fit: 1.6, col: true });
  put("wooden_ladder", { x: -33, y: 0.14, z: 3.75, fit: 2.6 });
  put("ClassicNightstand_01", { x: 16, y: 0.14, z: 4.6, fit: 0.7, col: true });
  put("wooden_crate_01", { x: 21, y: 0.14, z: 4.6, fit: 0.7, col: true });
  for (const x of [-53, -50.5, -41.5, -39]) {
    put("shrub_03", { x, y: 0, z: 2.2, ry: x, fit: 1.7 });
    put("flower_gazania", { x: x + 1.2, y: 0, z: 2.6, ry: x * 2, fit: 0.9 });
  }
  put("ocean_buoy", { x: 38, y: -2.2, z: 74, fit: 3.4 });
  // rocks at the foot of the headland, and the Teeth offshore
  for (let i = 0; i < 26; i++) {
    const a = -0.75 + (i / 25) * 3.3;
    const x = 82 + Math.cos(a) * 27.5 * (0.98 + noise(i, 2) * 0.1),
      z = 30 + Math.sin(a) * 30.5 * (0.98 + noise(i, 4) * 0.08);
    if (z > 24 || x > 100) put(i % 3 ? "namaqualand_boulder_02" : "coast_rocks_01", { x, y: -2.4 - noise(i, 7), z, ry: i * 2.1, fit: 4.5 + noise(i, 8) * 5 });
  }
  for (const [x, z, f] of [
    [118, 92, 11],
    [128, 99, 7],
    [107, 101, 6],
    [-52, 41, 4],
    [-66, 44, 6],
  ])
    put("coast_rocks_01", { x, y: -3.2, z, ry: x, fit: f });

  // boats
  const boats: THREE.Object3D[] = [];
  const boat = (x: number, z: number, ry: number, hull: THREE.Material) => {
    const g = new THREE.Group();
    const L = 4.6;
    const pos: number[] = [];
    const idx: number[] = [];
    const N = 14,
      K = 8;
    for (const s of [1, 0.88])
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const wide = Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)), 0.7) * 0.85 * s;
        for (let j = 0; j <= K; j++) {
          const a = (j / K) * Math.PI;
          pos.push(-Math.cos(a) * wide, 0.62 - Math.pow(Math.sin(a), 0.65) * 0.72 * s + t * t * 0.22, (t - 0.5) * L * s);
        }
      }
    const row = K + 1,
      off = (N + 1) * row;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < K; j++) {
        const a = i * row + j;
        idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row, off + a, off + a + row, off + a + 1, off + a + 1, off + a + row, off + a + row + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const h = new THREE.Mesh(geo, hull);
    (h.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    h.castShadow = true;
    g.add(h);
    for (const zz of [-1.1, 0.1, 1.2]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.28), M.deck);
      s.position.set(0, 0.42, zz);
      g.add(s);
    }
    g.position.set(x, -1.5, z);
    g.rotation.y = ry;
    town.add(g);
    boats.push(g);
  };
  const hulls = [0xb8463a, 0x2f6079, 0xe8e2d2, 0x3c5b45].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));
  boat(15.5, 34, 0.2, hulls[0]);
  boat(16.2, 45, -0.3, hulls[1]);
  boat(2.5, 40, 0.1, hulls[2]);
  boat(24, 40, 1.2, hulls[3]);
  boat(-14, 36, 0.8, hulls[1]);
  boat(31, 52, 0.5, hulls[2]);
  // two working boats with wheelhouses
  const trawler = (x: number, z: number, ry: number, hull: THREE.Material) => {
    boat(x, z, ry, hull);
    const g = boats[boats.length - 1];
    g.scale.setScalar(2.1);
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number) => {
      const q = new THREE.Mesh(geo, m);
      q.position.set(px, py, pz);
      q.castShadow = true;
      g.add(q);
    };
    part(new THREE.BoxGeometry(1.45, 0.06, 3.9), M.deck, 0, 0.56, 0);
    part(new THREE.BoxGeometry(0.95, 0.95, 1.05), M.white, 0, 1.05, 0.55);
    part(new THREE.BoxGeometry(1.1, 0.07, 1.25), hull, 0, 1.56, 0.55);
    part(new THREE.BoxGeometry(0.99, 0.32, 0.85), M.black, 0, 1.24, 0.6);
    part(new THREE.CylinderGeometry(0.025, 0.04, 2.6, 8), M.darkWood, 0, 2.2, -0.35);
    part(new THREE.CylinderGeometry(0.018, 0.018, 1.7, 6).rotateX(1.05), M.darkWood, 0, 1.75, -1.0);
    part(new THREE.CylinderGeometry(0.13, 0.13, 0.75, 12).rotateZ(Math.PI / 2), M.iron, 0, 0.8, -1.2);
  };
  trawler(-20, 44, 0.9, hulls[1]);
  trawler(29, 62, -0.5, hulls[0]);

  /* --------------------------------- trees ------------------------------ */
  {
    const spots: { k: number; x: number; z: number; s: number }[] = [];
    for (let i = 0; spots.length < (detail === 2 ? 150 : detail ? 95 : 40) && i < 900; i++) {
      const x = -130 + noise(i * 3.1, 21) * 290,
        z = -13 - noise(i * 1.3, 33) * 115;
      if (taken.some(([a, b]) => Math.hypot(a - x, b + 0 - z) < 7.5)) continue;
      spots.push({ k: i % 3, x, z, s: 0.75 + noise(i, 40) * 0.6 });
    }
    spots.push({ k: 0, x: -58, z: 0.5, s: 0.8 }, { k: 1, x: -36.5, z: -1.5, s: 0.7 }, { k: 2, x: 98, z: 19, s: 0.9 }, { k: 2, x: 93, z: 14, s: 1.1 }, { k: 2, x: 87, z: 10, s: 0.8 });
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0);
    (["Oak Medium", "Ash Medium", "Pine Medium"] as const).forEach((preset, k) => {
      const t = new Tree();
      t.loadPreset(preset);
      t.options.seed = 77 + k;
      // keep silhouettes full but cheap enough for a whole hillside
      t.options.leaves.count = Math.max(6, Math.round(t.options.leaves.count * (detail === 2 ? 0.6 : detail ? 0.34 : 0.26)));
      t.options.leaves.size *= detail === 2 ? 2 : 2.4;
      for (const l of [0, 1, 2, 3] as const) {
        t.options.branch.sections[l] = Math.max(3, Math.round(t.options.branch.sections[l] * 0.4));
        t.options.branch.segments[l] = Math.max(3, Math.round(t.options.branch.segments[l] * 0.6));
      }
      t.generate();
      const box = new THREE.Box3().setFromObject(t);
      const tall = box.max.y - box.min.y;
      const mine = spots.filter((s) => s.k === k);
      // the library's leaf shader animates wind but ignores instancing, so use plain materials with its textures
      const lm = t.leavesMesh.material as THREE.MeshPhongMaterial;
      const leafy = new THREE.MeshStandardMaterial({ map: lm.map, color: [0xc3cf9e, 0xd6d79a, 0xa9bb98][k], alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75 });
      for (const src of [t.branchesMesh, t.leavesMesh]) {
        const mesh = new THREE.InstancedMesh(src.geometry, src === t.leavesMesh ? leafy : (src.material as THREE.Material), mine.length);
        mine.forEach((s, i) => {
          const h = (k === 2 ? 10.5 : 8) * s.s;
          m4.compose(v.set(s.x, terrain(s.x, s.z) - 0.15, s.z), q.setFromAxisAngle(up, i * 1.9), new THREE.Vector3().setScalar(h / tall));
          mesh.setMatrixAt(i, m4);
        });
        mesh.castShadow = detail === 2;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        town.add(mesh);
      }
    });
  }

  /* --------------------------------- grass ------------------------------ */
  if (detail > 0) {
    const pos: number[] = [],
      nor: number[] = [],
      col: number[] = [];
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4,
        r = 0.05 + (i / 16) * 0.3;
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      const h = 0.16 + ((i * 7) % 10) * 0.022,
        w = 0.012,
        bend = 0.09;
      const px = Math.cos(a * 1.7) * w,
        pz = Math.sin(a * 1.7) * w;
      pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(a) * bend, h, z + Math.sin(a) * bend);
      for (let j = 0; j < 3; j++) {
        nor.push(0, 1, 0);
        const c = j === 2 ? 1 : 0.4;
        col.push(c, c, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    const spots: [number, number][] = [];
    const want = detail === 2 ? 15000 : 6000;
    for (let i = 0; spots.length < want && i < want * 6; i++) {
      const inGarden = i % 6 === 0;
      const x = inGarden ? -74 + Math.random() * 38 : 56 + Math.random() * 52,
        z = inGarden ? 0.1 + Math.random() * 3 : 1 + Math.random() * 58;
      if (inGarden && Math.abs(x + 46) < 0.8) continue;
      if (!inGarden && (headland(x, z) < 0.1 || (x < 62 && z < 25) || Math.hypot(x - LIGHT.x, z - LIGHT.z) < 3.3)) continue;
      spots.push([x, z]);
    }
    const mesh = new THREE.InstancedMesh(g, m, spots.length);
    const o = new THREE.Object3D(),
      c = new THREE.Color();
    spots.forEach(([x, z], i) => {
      o.position.set(x, terrain(x, z) - 0.02, z);
      o.rotation.y = Math.random() * 7;
      o.scale.setScalar(0.7 + noise(x * 0.4, z * 0.4) * 1.1);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.setHSL(0.2 + Math.random() * 0.06, 0.38, 0.2 + Math.random() * 0.1));
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    town.add(mesh);
  }

  /* ------------------------------- interiors ---------------------------- */
  const room = (R: (typeof ROOMS)["home"], parent: THREE.Group, wall: THREE.Material, floor: THREE.Material, wins: [number, number, number, number][], doorX: number, dado?: THREE.Material) => {
    const I = new Builder();
    const { cx, w, d, h } = R;
    const t = 0.2;
    I.box(w, 0.1, d, floor, cx, -0.05, 0, "swap");
    I.box(w + 0.6, 0.12, d + 0.6, M.white, cx, h + 0.06, 0);
    I.box(w + t * 2, h, t, wall, cx, h / 2, -d / 2 - t / 2);
    I.box(t, h, d, wall, cx - w / 2 - t / 2, h / 2, 0);
    I.box(t, h, d, wall, cx + w / 2 + t / 2, h / 2, 0);
    // south wall with real openings, so the sun actually comes in
    const cuts = [...wins].sort((a, b) => a[0] - b[0]);
    let x = -w / 2 - t;
    const z = d / 2 + t / 2;
    for (const [a, b, y0, y1] of cuts) {
      I.box(a - x, h, t, wall, cx + (a + x) / 2, h / 2, z);
      I.box(b - a, y0, t, wall, cx + (a + b) / 2, y0 / 2, z);
      I.box(b - a, h - y1, t, wall, cx + (a + b) / 2, (h + y1) / 2, z);
      const fw = 0.07;
      const mx = (a + b) / 2,
        my = (y0 + y1) / 2;
      I.box(b - a, fw, 0.1, M.white, cx + mx, y0 + fw / 2, z);
      I.box(b - a, fw, 0.1, M.white, cx + mx, y1 - fw / 2, z);
      const bars = Math.max(1, Math.round((b - a) / 0.8));
      for (let i = 0; i <= bars; i++) I.box(fw, y1 - y0, 0.1, M.white, cx + a + ((b - a) * i) / bars, my, z);
      I.box(b - a, 0.05, 0.08, M.white, cx + mx, my, z);
      I.box(b - a + 0.2, 0.05, 0.36, M.white, cx + mx, y0, z - 0.14);
      x = b;
    }
    I.box(w / 2 + t - x, h, t, wall, cx + (w / 2 + t + x) / 2, h / 2, z);
    I.box(1.24, 2.3, 0.08, M.white, cx + doorX, 1.15, d / 2 - 0.02);
    I.box(1.02, 2.12, 0.1, M.red, cx + doorX, 1.06, d / 2 - 0.05);
    I.add(new THREE.SphereGeometry(0.045, 10, 8), A.flat(0xc79a4b, 0.3, 0.9), cx + doorX - 0.4, 1.05, d / 2 - 0.14);
    for (const [bw, bd, bx, bz] of [
      [w, 0.03, cx, -d / 2 + 0.015],
      [0.03, d, cx - w / 2 + 0.015, 0],
      [0.03, d, cx + w / 2 - 0.015, 0],
    ]) {
      I.box(bw, 0.14, bd, M.white, bx, 0.07, bz);
      if (dado) {
        I.box(bw, 1.05, bd, dado, bx, 0.6, bz, bw > bd ? "metres" : "metres");
        I.box(bw + 0.01, 0.06, bd + 0.05, M.white, bx, 1.14, bz);
      }
    }
    I.finish(parent);
  };
  const picture = (photo: string, w: number, x: number, y: number, z: number, ry: number, parent: THREE.Group) => {
    const g = new THREE.Group();
    const h = (w * 2) / 3;
    const f = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.04), M.darkWood);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: A.texture(`/photos/${photo}.webp`), roughness: 0.6 }));
    p.position.z = 0.025;
    g.add(f, p);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
  };
  const pendant = (x: number, y: number, z: number, parent: THREE.Group, h: number) => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, h - y, 5), M.black);
    cord.position.set(x, (h + y) / 2, z);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.24, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x29473d, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.4 }));
    shade.position.set(x, y, z);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), flames);
    b.position.set(x, y - 0.06, z);
    parent.add(cord, shade, b);
  };

  room(ROOMS.home, home, M.wallpaper, M.floor, [[-4.8, -2.4, 0.9, 2.2], [1.8, 4.4, 0.9, 2.2]], 0);
  {
    const H = (name: string, o: Opt) => put(name, { zone: "home", ...o }, home);
    H("GothicBed_01", { x: 495.4, z: -2.9, ry: 0, fit: 2.3, col: true });
    H("ClassicNightstand_01", { x: 497.1, z: -4.05, fit: 0.65, col: true });
    H("vintage_oil_lamp", { x: 497.1, y: 0.63, z: -4.05, fit: 0.4 });
    H("sofa_02", { x: 498.6, z: 1.3, ry: Math.PI, fit: 2.1, col: true });
    H("modern_coffee_table_01", { x: 498.6, z: 0, fit: 1.1, col: true });
    H("painted_wooden_cabinet", { x: 499, z: -4.1, fit: 1.3, col: true });
    H("Television_01", { x: 499, y: 0.92, z: -4.1, fit: 0.6 });
    H("wooden_bookshelf_worn", { x: 500.9, z: -4.2, fit: 2, col: true });
    H("WoodenTable_01", { x: 494.65, z: 1.8, ry: Math.PI / 2, fit: 1.5, col: true });
    H("desk_lamp_arm_01", { x: 494.5, y: 0.78, z: 1.35, ry: 1, fit: 0.55 });
    H("cassette_player", { x: 494.6, y: 0.78, z: 2, ry: 1.4, fit: 0.34 });
    H("standing_picture_frame_01", { x: 494.4, y: 0.78, z: 2.35, ry: 1.3, fit: 0.26 });
    H("painted_wooden_chair_01", { x: 495.6, z: 1.9, ry: -Math.PI / 2, fit: 0.95 });
    H("dining_table", { x: 503.4, z: 0.6, fit: 1.7, col: true });
    H("painted_wooden_chair_01", { x: 503, z: -0.5, ry: 0, fit: 0.95 });
    H("painted_wooden_chair_01", { x: 503.7, z: 1.75, ry: Math.PI, fit: 0.95 });
    H("electric_stove", { x: 505.55, z: -1.2, ry: -Math.PI / 2, fit: 0.95, col: true });
    H("potted_plant_04", { x: 505.3, z: 3.8, fit: 0.9, col: true });
    H("potted_plant_02", { x: 494.7, z: 3.7, fit: 1.4, col: true });
    H("tea_set_01", { x: 503.4, y: 0.8, z: 0.5, fit: 0.42 });
    const I = new Builder();
    // kitchen counter
    const top = A.pbr("concrete_wall_008", 1.4, { color: 0xb9b2a6, rough: 0.5 });
    I.box(0.62, 0.88, 1.9, M.green, 505.65, 0.44, 0.35);
    I.box(0.68, 0.05, 2, top, 505.63, 0.9, 0.35);
    I.box(0.35, 0.7, 2.6, M.green, 505.8, 1.95, -0.2);
    for (const z of [-0.1, 0.5, 1.1]) {
      I.box(0.02, 0.66, 0.54, M.green, 505.33, 0.45, z);
      I.box(0.03, 0.03, 0.16, A.flat(0xc79a4b, 0.3, 0.9), 505.31, 0.68, z);
    }
    solid("home", 505.6, 0.35, 0.7, 2, 0.9);
    // shower
    const tile = A.pbr("concrete_wall_008", 0.8, { color: 0xbfe0de, rough: 0.35 });
    I.box(1.7, 2.3, 0.05, tile, 504.1, 1.15, -4.45);
    I.box(0.05, 2.3, 1.5, tile, 505, 1.15, -3.75);
    I.box(1.7, 0.1, 1.5, M.white, 504.1, 0.05, -3.75);
    const pane = new THREE.MeshPhysicalMaterial({ color: 0xd5ebea, transparent: true, opacity: 0.25, roughness: 0.15 });
    pane.userData.glass = true;
    I.box(0.03, 2, 1.5, pane, 503.25, 1.1, -3.75);
    const chrome = A.flat(0xd9dde0, 0.15, 1);
    I.add(new THREE.CylinderGeometry(0.018, 0.018, 1.9, 8), chrome, 504.1, 1.2, -4.38);
    I.add(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16), chrome, 504.1, 2.12, -4.12);
    I.add(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), chrome, 504.1, 2.15, -4.25, [Math.PI / 2, 0, 0]);
    // rugs, letters, bowl
    I.box(3, 0.015, 2.1, A.flat(0x8c3d32, 1), 498.6, 0.008, 0.2);
    I.box(2.7, 0.017, 1.8, A.flat(0xd8c6a2, 1), 498.6, 0.01, 0.2);
    I.box(2.3, 0.019, 1.4, A.flat(0x355463, 1), 498.6, 0.012, 0.2);
    I.box(0.22, 0.004, 0.3, M.cream, 503.0, 0.79, 0.95, "metres", [0, 0.3, 0]);
    I.box(0.16, 0.004, 0.24, M.white, 503.25, 0.792, 1.05, "metres", [0, -0.4, 0]);
    I.add(new THREE.CylinderGeometry(0.15, 0.12, 0.08, 20), M.red, 501.6, 0.04, 3.7);
    I.add(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 20), M.darkWood, 501.6, 0.075, 3.7);
    // Mum's books
    const spines = [0x7a2f28, 0x2f4d5c, 0xc9b27e, 0x3d5a45, 0x8a5a34, 0xd9cfb8, 0x4a3550];
    for (let r = 0; r < 4; r++) {
      let bx = 500.48;
      for (let i = 0; bx < 501.3 - (r % 2) * 0.2; i++) {
        const w = 0.025 + noise(i * 3.7, r + 70) * 0.035,
          h = 0.19 + noise(i * 2.9, r + 80) * 0.09;
        I.box(w, h, 0.17, A.flat(spines[(i * 3 + r * 2) % 7], 0.8), bx + w / 2, 0.5 + r * 0.4 + h / 2, -4.2);
        bx += w + 0.003;
      }
    }
    I.finish(home);
    picture("pic_light", 1.1, 498.9, 2, -4.47, 0, home);
    picture("pic_coast", 0.8, 495.4, 2.05, -4.47, 0, home);
    picture("pic_pier", 0.9, 494.03, 1.8, -0.4, Math.PI / 2, home);
    pendant(503.4, 1.95, 0.6, home, 2.9);
    pendant(498.6, 2.3, 0, home, 2.9);
  }

  room(ROOMS.cafe, cafe, A.pbr("painted_plaster_wall", 3, { color: 0xf1d9b0 }), M.cafeFloor, [[-6.2, -1.4, 0.75, 2.6], [1.4, 6.2, 0.75, 2.6]], 0, M.blue);
  {
    const C = (name: string, o: Opt) => put(name, { zone: "cafe", ...o }, cafe);
    const I = new Builder();
    const top = A.pbr("dark_wooden_planks", 1.2, { color: 0xffd9b0, rough: 0.6 });
    I.box(7, 1, 0.65, M.blue, 600.6, 0.5, -1.9, "metres");
    I.box(7.2, 0.07, 0.8, top, 600.6, 1.03, -1.88);
    I.box(6.4, 0.95, 0.6, M.green, 600.6, 0.47, -4.6);
    I.box(6.5, 0.06, 0.66, top, 600.6, 0.97, -4.6);
    for (const y of [1.75, 2.25]) I.box(5.4, 0.05, 0.28, top, 600.8, y, -4.82);
    for (let i = 0; i < 34; i++) {
      const y = i % 2 ? 1.775 : 2.275;
      const c = [0xe9dfc8, 0x355463, 0xb8463a, 0xd8b25c][i % 4];
      I.add(new THREE.CylinderGeometry(0.045, 0.035, 0.1 + (i % 3) * 0.05, 12), A.flat(c, 0.35), 598.3 + i * 0.152, y + 0.05 + (i % 3) * 0.025, -4.82);
    }
    solid("cafe", 600.6, -1.9, 7.2, 0.8, 1.1);
    solid("cafe", 595.6, -1.9, 2.8, 0.3, 0.9);
    solid("cafe", 605.6, -1.9, 2.8, 0.3, 0.9);
    I.finish(cafe);
    C("CoffeeCart_01", { x: 595.2, z: -4, fit: 1.9, col: true });
    C("CashRegister_01", { x: 603.2, y: 1.06, z: -1.9, ry: Math.PI, fit: 0.5 });
    C("croissant", { x: 599.1, y: 1.07, z: -1.8, fit: 0.17 });
    C("croissant", { x: 599.35, y: 1.07, z: -1.92, ry: 1.2, fit: 0.17 });
    C("croissant", { x: 598.9, y: 1.07, z: -1.98, ry: 2.3, fit: 0.17 });
    C("tea_set_01", { x: 601.9, y: 1.06, z: -1.95, fit: 0.4 });
    for (const x of [598, 599.6, 602.6]) C("bar_chair_round_01", { x, z: -0.95, fit: 0.78, col: true });
    for (const [x, z] of [
      [595.4, 2.9],
      [598.3, 1.9],
      [603.3, 2],
      [605.6, 3.2],
    ]) {
      C("round_wooden_table_01", { x, z, fit: 1, col: true });
      C("painted_wooden_chair_01", { x: x - 0.8, z: z + 0.1, ry: Math.PI / 2, fit: 0.95 });
      C("painted_wooden_chair_01", { x: x + 0.8, z: z - 0.1, ry: -Math.PI / 2, fit: 0.95 });
      pendant(x, 2.25, z, cafe, 3.4);
    }
    for (const x of [598.2, 600.6, 603]) pendant(x, 2.15, -1.9, cafe, 3.4);
    C("potted_plant_02", { x: 606.3, z: -3.9, fit: 1.7, col: true });
    C("potted_plant_04", { x: 593.7, z: 4.4, fit: 0.9 });
    C("wooden_bookshelf_worn", { x: 593.45, z: 0.2, ry: Math.PI / 2, fit: 1.9, col: true });
    C("standing_chalkboard_01", { x: 601.6, z: 3.8, ry: 3.4, fit: 1 });
    picture("pic_street", 1.2, 606.97, 2, 1.2, -Math.PI / 2, cafe);
    picture("pic_pier", 0.9, 606.97, 2, -0.6, -Math.PI / 2, cafe);
    picture("pic_light", 0.9, 593.03, 2.3, 2.6, Math.PI / 2, cafe);
  }

  /* ------------------------------ Lantern Night -------------------------- */
  const festival = new THREE.Group();
  {
    const gl = new THREE.SphereGeometry(0.15, 12, 10);
    const n = 90;
    const im = new THREE.InstancedMesh(gl, flames, n);
    const o = new THREE.Object3D();
    let i = 0;
    for (let x = -32; x < 58 && i < 70; x += 1.3) {
      const t = (((x + 32) % 13) / 13) * 2 - 1;
      o.position.set(x, 3.9 - (1 - t * t) * 0.85, 15.4);
      o.updateMatrix();
      im.setMatrixAt(i++, o.matrix);
    }
    while (i < n) {
      o.position.set(6.1 + (i % 2) * 5.8, 1.35, 25 + (i - 70) * 2.3);
      o.updateMatrix();
      im.setMatrixAt(i++, o.matrix);
    }
    festival.add(im);
    const fl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.3, 0.26), flames, 80);
    for (let k = 0; k < 80; k++) {
      o.position.set(-28 + noise(k, 50) * 82, -1.38, 27 + noise(k, 60) * 42);
      o.rotation.y = k;
      o.updateMatrix();
      fl.setMatrixAt(k, o.matrix);
    }
    festival.add(fl);
    festival.visible = false;
    town.add(festival);
  }

  await Promise.all(jobs);
  // nothing in the static world moves, so skip matrix work each frame
  for (const g of [town, home, cafe])
    g.traverse((o) => {
      if (o === beam || o.parent === beam || boats.includes(o)) return;
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
  return { windows, bulbs, lamps, festival, beam, lens, flames, boats, town, interior: { home, cafe } };
}
