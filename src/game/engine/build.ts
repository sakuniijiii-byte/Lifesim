import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { standInPixels, toCanvas } from "./standin-textures";
import { standInProp } from "./standin-models";

/**
 * Loads and caches textures, models and materials; everything reports to one manager.
 * Anything the server does not have is replaced by a procedural stand-in and noted
 * in `missing`, so the town always renders and the gaps are easy to list.
 */
export class Assets {
  manager = new THREE.LoadingManager();
  tex = new THREE.TextureLoader(this.manager);
  gltf = new GLTFLoader(this.manager).setMeshoptDecoder(MeshoptDecoder);
  /** URLs that failed to load and were replaced. */
  missing = new Set<string>();
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private models = new Map<string, Promise<THREE.Object3D>>();
  private busy = false;
  private waiters: (() => void)[] = [];
  constructor(public aniso: number) {
    this.manager.onStart = () => {
      this.busy = true;
    };
    this.manager.onLoad = () => {
      this.busy = false;
      for (const w of this.waiters.splice(0)) w();
    };
  }

  /** Resolves once every queued file has either loaded or been replaced by a stand-in. */
  settled() {
    return this.busy ? new Promise<void>((r) => this.waiters.push(r)) : Promise.resolve();
  }

  texture(url: string, srgb = true) {
    const t = this.tex.load(url, undefined, undefined, () => this.standIn(t, url));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private standIn(t: THREE.Texture, url: string) {
    this.missing.add(url);
    const px = standInPixels(url);
    if (!px) return;
    t.image = toCanvas(px);
    t.needsUpdate = true;
  }

  /** Photoscanned PBR surface. Geometry UVs are in metres, so `size` sets the scan's real width. */
  pbr(name: string, size = 2, o: { color?: number; rough?: number; key?: string; normal?: number } = {}) {
    const key = o.key ?? `${name}|${size}|${o.color ?? ""}`;
    let m = this.mats.get(key);
    if (!m) {
      const [d, n, r] = ["d", "n", "r"].map((k) => {
        const t = this.texture(`/textures/${name}_${k}.webp`, k === "d");
        t.repeat.set(1 / size, 1 / size);
        return t;
      });
      m = new THREE.MeshStandardMaterial({ map: d, normalMap: n, roughnessMap: r, color: o.color ?? 0xffffff, roughness: o.rough ?? 1 });
      m.normalScale.setScalar(o.normal ?? 1);
      this.mats.set(key, m);
    }
    return m;
  }

  flat(color: number, rough = 0.7, metal = 0) {
    const key = `flat${color}|${rough}|${metal}`;
    let m = this.mats.get(key);
    if (!m) this.mats.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })));
    return m;
  }

  model(name: string) {
    let p = this.models.get(name);
    if (!p) {
      const url = `/models/props/${name}.glb`;
      const prepare = (root: THREE.Object3D) => {
        root.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = o.receiveShadow = true;
            const m = o.material as THREE.MeshStandardMaterial;
            for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t) t.anisotropy = Math.min(4, this.aniso);
            // cut-out foliage: the MSAA target can feather the leaf edges instead of stair-stepping them
            if (m.alphaTest > 0 && this.aniso > 2) m.alphaToCoverage = true;
            if (m.transparent) {
              // glass panes and flames: real transparency, no opaque shadow
              o.castShadow = false;
              m.depthWrite = false;
              if (/flame/i.test(m.name)) {
                m.blending = THREE.AdditiveBlending;
                m.emissiveIntensity = 2;
              }
            }
          }
        });
        return root;
      };
      p = this.gltf
        .loadAsync(url)
        .then((g) => prepare(g.scene))
        .catch(() => {
          this.missing.add(url);
          return prepare(standInProp(name));
        });
      this.models.set(name, p);
    }
    return p;
  }
}

/** Gathers static geometry and emits one mesh per material. */
export class Builder {
  private bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  base = new THREE.Matrix4();

  /** Move the local frame; everything added afterwards is relative to it. */
  at(x = 0, y = 0, z = 0, ry = 0) {
    this.base.makeRotationY(ry).setPosition(x, y, z);
    return this;
  }

  add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, r: [number, number, number] = [0, 0, 0], uv: "metres" | "swap" | "keep" = "metres") {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (uv !== "keep") {
      const p = g.attributes.position,
        n = g.attributes.normal;
      const u = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)),
          ay = Math.abs(n.getY(i)),
          az = Math.abs(n.getZ(i));
        const [a, b] = ay > ax && ay > az ? [p.getX(i), -p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
        // a small offset per part keeps neighbours from repeating in step
        const o = x * 0.37 + z * 0.73;
        u[i * 2] = (uv === "swap" ? b : a) + o;
        u[i * 2 + 1] = (uv === "swap" ? a : b) + o * 0.3;
      }
      g.setAttribute("uv", new THREE.BufferAttribute(u, 2));
    }
    this.m.makeRotationFromEuler(new THREE.Euler(...r)).setPosition(x, y, z).premultiply(this.base);
    g = g.applyMatrix4(this.m);
    const bin = this.bins.get(mat);
    if (bin) bin.push(g);
    else this.bins.set(mat, [g]);
    return this;
  }

  box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, uv: "metres" | "swap" | "keep" = "metres", r: [number, number, number] = [0, 0, 0]) {
    return this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, r, uv);
  }

  finish(parent: THREE.Object3D, cast = true) {
    for (const [mat, list] of this.bins) {
      const g = mergeGeometries(list);
      const mesh = new THREE.Mesh(g, mat);
      const glassy = mat.userData.glass;
      mesh.castShadow = cast && !glassy;
      mesh.receiveShadow = !glassy;
      parent.add(mesh);
    }
    this.bins.clear();
  }
}

/** A hand-painted looking sign. */
export function signTexture(text: string, o: { bg: string; fg: string; w?: number; h?: number; font?: string; sub?: string }) {
  const w = o.w ?? 1024,
    h = o.h ?? 160;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = o.bg;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${i % 2 ? "255,255,255" : "0,0,0"},${Math.random() * 0.05})`;
    g.fillRect(Math.random() * w, Math.random() * h, Math.random() * 160, 1 + Math.random() * 3);
  }
  g.fillStyle = o.fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = h * (o.sub ? 0.42 : 0.62);
  const fam = o.font ?? '"Young Serif", serif';
  do g.font = `${size}px ${fam}`;
  while (g.measureText(text).width > w * 0.92 && (size -= 4) > 10);
  g.fillText(text, w / 2, h * (o.sub ? 0.4 : 0.54));
  if (o.sub) {
    let ss = h * 0.15;
    do g.font = `${ss}px ${fam}`;
    while (g.measureText(o.sub).width > w * 0.9 && (ss -= 2) > 8);
    g.fillText(o.sub, w / 2, h * 0.75);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
