/**
 * Loads every avatar in public/models/people through the real Person/Dog code path under Node
 * (textures are skipped) and checks rig contract, size, blink travel and that animation produces no NaNs.
 *
 *   npm run check:people
 */
import * as fs from "node:fs";
import * as THREE from "three";
import { GLTFLoader, type GLTFLoaderPlugin } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { Dog, Person, makeClips, type ClipSet } from "../src/game/engine/people";
import type { Assets } from "../src/game/engine/build";

const PUB = new URL("../public", import.meta.url).pathname;
const FEMALE = new Set(["nora", "amara", "vivian", "ped1", "ped4", "player_f"]);
const PEOPLE = ["walt", "nora", "marcus", "amara", "vivian", "eli", "ped1", "ped2", "ped3", "ped4", "player_m", "player_f"];

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// No image decoding in Node: a texture plugin in front of the built-ins answers every texture with null.
const noTextures: GLTFLoaderPlugin = { name: "CHECK_NO_TEXTURES", loadTexture: () => Promise.resolve(null) };
(loader as unknown as { pluginCallbacks: (() => GLTFLoaderPlugin)[] }).pluginCallbacks.unshift(() => noTextures);

const A = {
  missing: new Set<string>(),
  gltf: {
    loadAsync: (url: string) =>
      new Promise((res, rej) => {
        const buf = fs.readFileSync(PUB + url);
        loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", res, rej);
      }),
  },
} as unknown as Assets;

/** private state of Person worth asserting on */
interface Peek {
  acts: Map<string, THREE.AnimationAction>;
  lids: { o: THREE.Object3D; p: THREE.Vector3; d: THREE.Vector3 }[];
  blink: number;
  jaw?: THREE.Object3D;
}

const readClips = (f: string) => makeClips(JSON.parse(fs.readFileSync(`${PUB}/models/people/${f}`, "utf8")) as ClipSet);
const cm = readClips("anim_m.json");
const cf = readClips("anim_f.json");
const v = () => new THREE.Vector3();
let failures = 0;

for (const name of PEOPLE) {
  const female = FEMALE.has(name);
  const p = await Person.load(A, name, female ? cf : cm, female);
  const inner = p as unknown as Peek;
  const tracks = [...inner.acts.entries()].map(([k, a]) => `${k}:${a.getClip().tracks.length}`).join(" ");
  const lid = inner.lids[0];
  const lidRel = () => (lid && p.head ? lid.o.getWorldPosition(v()).sub(p.head.getWorldPosition(v())) : v());

  p.play("walk", 1);
  p.speaking = true;
  for (let i = 0; i < 10; i++) p.update(1 / 60);
  p.group.updateMatrixWorld(true);
  const open = lidRel();
  inner.blink = -0.001; // a blink starts
  for (let i = 0; i < 4; i++) p.update(1 / 60); // ~fully closed
  p.group.updateMatrixWorld(true);
  const shut = lidRel();
  const travel = shut.distanceTo(open) * 1000;
  const down = open.y > shut.y;
  let nan = 0;
  p.group.traverse((o) => {
    if (o.matrixWorld.elements.some((e) => Number.isNaN(e))) nan++;
  });

  const ok = !p.standIn && !!p.head && !!inner.jaw && p.height > 1 && p.height < 2.1 && inner.lids.length === 4 && travel > 5 && down && nan === 0;
  if (!ok) failures++;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${name.padEnd(9)} height=${p.height.toFixed(2)} jaw=${!!inner.jaw} lids=${inner.lids.length} blink=${travel.toFixed(0)}mm${down ? "" : " (upwards!)"} nan=${nan}  ${tracks}`,
  );
}

const dog = await Dog.load(A);
const box = new THREE.Box3().setFromObject(dog.group);
dog.speed = 2;
for (let i = 0; i < 10; i++) dog.update(1 / 60);
const bones = Object.keys((dog as unknown as { bones: object }).bones).length;
const dogOk = A.missing.size === 0 && bones > 20 && Math.abs(box.max.y - box.min.y - 0.52) < 0.01;
if (!dogOk) failures++;
console.log(`${dogOk ? "ok  " : "FAIL"} dog       height=${(box.max.y - box.min.y).toFixed(2)} bones=${bones}`);

if (A.missing.size) console.log("fell back to stand-ins for:", [...A.missing].join(", "));
if (failures) {
  console.log(`${failures} avatar(s) failed`);
  process.exit(1);
}
console.log("all 13 avatars load through the real code path");
