/**
 * Checks that every file the world asks for is on disk and usable: the scanned props load through
 * the real glTF path under Node (textures skipped), have sane sizes and triangle counts, and the
 * cut-out foliage still carries its alpha; the surfaces, skies and photographs exist.
 *
 *   npm run check:assets
 */
import * as fs from "node:fs";
import * as THREE from "three";
import { GLTFLoader, type GLTFLoaderPlugin } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const ROOT = new URL("..", import.meta.url).pathname;
const PUB = ROOT + "public";
const src = (f: string) => fs.readFileSync(`${ROOT}src/game/engine/${f}`, "utf8");
const world = src("world.ts");
const engine = src("engine.ts");

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// No image decoding in Node: a texture plugin in front of the built-ins answers every texture with null.
const noTextures: GLTFLoaderPlugin = { name: "CHECK_NO_TEXTURES", loadTexture: () => Promise.resolve(null) };
(loader as unknown as { pluginCallbacks: (() => GLTFLoaderPlugin)[] }).pluginCallbacks.unshift(() => noTextures);

let failures = 0;
const fail = (msg: string) => {
  failures++;
  console.log("  FAIL " + msg);
};

/* ----------------------------- what the world asks for ----------------------------- */
const props = new Set<string>();
for (const m of world.matchAll(/\b(?:put|H|C)\(\s*(?:"([\w]+)"|[^,]*?\?\s*"([\w]+)"\s*:\s*"([\w]+)")/g)) for (const n of m.slice(1)) if (n) props.add(n);
const surfaces = new Set<string>();
for (const m of world.matchAll(/pbr\("([\w]+)"/g)) surfaces.add(m[1]);
const files = new Set<string>();
for (const m of (world + engine).matchAll(/\/(textures|photos|sky)\/([\w]+\.(?:webp|jpg))/g)) files.add(`/${m[1]}/${m[2]}`);
for (const m of world.matchAll(/(?:glass|picture)\("([\w]+)"/g)) files.add(`/photos/${m[1]}.webp`);
for (const n of ["day", "sunset", "dusk", "night"]) files.add(`/sky/${n}.webp`);
for (const n of surfaces) for (const k of ["d", "n", "r"]) files.add(`/textures/${n}_${k}.webp`);

/* ----------------------------------- plain files ----------------------------------- */
console.log(`${files.size} surface, sky and photo files`);
let bytes = 0;
for (const f of [...files].sort()) {
  const p = PUB + f;
  if (!fs.existsSync(p)) fail(`${f} is missing`);
  else bytes += fs.statSync(p).size;
}
console.log(`  ${(bytes / 1048576).toFixed(1)} MB`);

/* -------------------------------------- props -------------------------------------- */
const CUTOUT = new Set(["shrub_03", "potted_plant_02"]);
console.log(`${props.size} props`);
const box = new THREE.Box3();
const size = new THREE.Vector3();
let propBytes = 0;
for (const name of [...props].sort()) {
  const p = `${PUB}/models/props/${name}.glb`;
  if (!fs.existsSync(p)) {
    fail(`${name}: no file`);
    continue;
  }
  const buf = fs.readFileSync(p);
  propBytes += buf.length;
  try {
    const gltf = await new Promise<{ scene: THREE.Group }>((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", res, rej));
    let tris = 0,
      cutout = false,
      nan = false;
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = o.geometry as THREE.BufferGeometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      const m = o.material as THREE.MeshStandardMaterial;
      if (m.alphaTest > 0) cutout = true;
      const a = g.attributes.position.array as ArrayLike<number>;
      for (let i = 0; i < a.length; i += 97) if (!Number.isFinite(a[i])) nan = true;
    });
    box.setFromObject(gltf.scene).getSize(size);
    const longest = Math.max(size.x, size.y, size.z);
    const line = `${name.padEnd(28)} ${String(Math.round(tris)).padStart(6)} tris  ${longest.toFixed(2).padStart(6)} m  ${String(Math.round(buf.length / 1024)).padStart(5)} KB`;
    console.log("  " + line);
    if (tris === 0) fail(`${name}: no geometry`);
    if (tris > 40000) fail(`${name}: ${tris} triangles is more than a prop should need`);
    if (!(longest > 0.05 && longest < 80)) fail(`${name}: size ${longest} m is not plausible`);
    if (nan) fail(`${name}: NaN in positions`);
    if (CUTOUT.has(name) && !cutout) fail(`${name}: lost its alpha cut-out`);
  } catch (e) {
    fail(`${name}: ${(e as Error).message}`);
  }
}
console.log(`  ${(propBytes / 1048576).toFixed(1)} MB`);

console.log(failures ? `\n${failures} failure(s)` : "\nall assets present and loadable");
process.exit(failures ? 1 : 0);
