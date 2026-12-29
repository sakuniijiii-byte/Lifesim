import * as THREE from "three";
import type { Assets } from "./build";
import { Mannequin, standInDog } from "./standin-models";

type Clip = "idle" | "look" | "talk" | "talk2" | "sit" | "walk" | "run";
interface RawClip {
  d: number;
  n: number;
  t: [bone: string, kind: "q" | "p", b64: string][];
}
export type ClipSet = Record<Clip, RawClip>;

const safe = (n: string) => THREE.PropertyBinding.sanitizeNodeName(n);

/**
 * World-space bounds of an object that may contain skinned meshes. A SkinnedMesh measures itself through
 * its bone matrices, which are all zero until the skeleton has been updated once, so do that first.
 */
function measure(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) {
      o.skeleton.update();
      o.computeBoundingBox();
    }
  });
  return new THREE.Box3().setFromObject(root);
}

function decode(b64: string, scale: number) {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  const i16 = new Int16Array(u8.buffer);
  const out = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i++) out[i] = i16[i] / scale;
  return out;
}

/** Turn the compact motion-capture data into clips; root travel is removed so code drives movement. */
export function makeClips(raw: ClipSet) {
  const out = {} as Record<Clip, THREE.AnimationClip>;
  for (const [name, c] of Object.entries(raw) as [Clip, RawClip][]) {
    const times = Float32Array.from({ length: c.n }, (_, i) => (c.d * i) / (c.n - 1));
    const tracks: THREE.KeyframeTrack[] = [];
    for (const [bone, kind, b64] of c.t) {
      const v = decode(b64, kind === "q" ? 32767 : 8000);
      const w = kind === "q" ? 4 : 3;
      const t = v.length === w ? new Float32Array([0]) : times;
      if (kind === "q") tracks.push(new THREE.QuaternionKeyframeTrack(`${safe(bone)}.quaternion`, Array.from(t), Array.from(v)));
      else if (bone === "Bip01") {
        for (let i = 0; i < v.length; i += 3) {
          v[i] = 0;
          v[i + 2] = 0;
        }
        tracks.push(new THREE.VectorKeyframeTrack("Bip01.position", Array.from(t), Array.from(v)));
      }
    }
    out[name] = new THREE.AnimationClip(name, c.d, tracks);
  }
  return out;
}

export class Person {
  group = new THREE.Group();
  mixer!: THREE.AnimationMixer;
  private acts = new Map<Clip, THREE.AnimationAction>();
  private now: Clip | null = null;
  private jaw?: THREE.Object3D;
  private jaw0 = new THREE.Quaternion();
  /** eyelid bones: rest position and the travel that closes the lid */
  private lids: { o: THREE.Object3D; p: THREE.Vector3; d: THREE.Vector3 }[] = [];
  private blink = 2 + Math.random() * 3;
  private t = Math.random() * 50;
  /** Set when the scanned avatar is unavailable and a jointed stand-in is used instead. */
  private rig?: Mannequin;
  head?: THREE.Object3D;
  height = 1.75;
  speaking = false;
  /** walking path in world space */
  path: { x: number; z: number }[] = [];
  yaw = 0;
  zone = "town";

  static async load(A: Assets, file: string, clips: Record<Clip, THREE.AnimationClip> | null, female: boolean) {
    const p = new Person();
    const url = `/models/people/${file}.glb`;
    let root: THREE.Object3D | null = null;
    if (clips) root = await A.gltf.loadAsync(url).then((g) => g.scene, () => null);
    // Some library avatars name their biped Bip02; the motion data is written for Bip01.
    root?.traverse((o) => {
      if (o.name.startsWith("Bip02")) o.name = o.name.replace("Bip02", "Bip01");
    });
    const bip = root?.getObjectByName("Bip01");
    if (!root || !bip || !clips) {
      A.missing.add(url);
      p.rig = new Mannequin(file, female);
      root = p.rig.root;
      p.head = p.rig.head;
      p.height = p.rig.height;
      p.mixer = new THREE.AnimationMixer(root);
      p.group.add(root);
      p.play("idle");
      return p;
    }
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = false;
        const m = o.material as THREE.MeshStandardMaterial;
        m.envMapIntensity = 0.9;
        if (m.map) m.map.anisotropy = 8;
        if (m.normalMap) m.normalMap.anisotropy = 4;
        // skin: the scan's roughness map carries the detail; fall back to a fixed value without one
        if (m.name === "head" && !m.roughnessMap) m.roughness = 0.56;
        // hair cards, lashes and brows are alpha-tested; multisampling softens the cut edge
        if (m.alphaTest > 0) m.alphaToCoverage = true;
      }
    });
    const scale = bip.position.y / 0.9;
    p.height = measure(root).max.y;
    p.head = root.getObjectByName(safe("Bip01 Head"));
    p.jaw = root.getObjectByName(safe("Bip01 MJaw"));
    if (p.jaw) p.jaw0.copy(p.jaw.quaternion);
    // Both lid bones of an eye are children of the head, so the vector between them is the closing direction
    // whatever the rig's axis convention. The upper lid does most of the travel, the lower lid meets it.
    for (const side of ["R", "L"]) {
      const top = root.getObjectByName(safe(`Bip01 ${side}EyeBlinkTop`));
      const bottom = root.getObjectByName(safe(`Bip01 ${side}EyeBlinkBottom`));
      if (!top || !bottom || top.parent !== bottom.parent) continue;
      const gap = bottom.position.clone().sub(top.position);
      p.lids.push({ o: top, p: top.position.clone(), d: gap.clone().multiplyScalar(0.8) });
      p.lids.push({ o: bottom, p: bottom.position.clone(), d: gap.clone().multiplyScalar(-0.15) });
    }
    p.mixer = new THREE.AnimationMixer(root);
    for (const [k, c] of Object.entries(clips) as [Clip, THREE.AnimationClip][]) {
      const clip = c.clone();
      // drop tracks for helper bones this export does not carry (e.g. "Bip01 Footsteps")
      clip.tracks = clip.tracks.filter((t) => !!root.getObjectByName(t.name.slice(0, t.name.indexOf("."))));
      const pos = clip.tracks.find((t) => t.name === "Bip01.position");
      if (pos) pos.values = pos.values.map((v) => v * scale) as Float32Array;
      p.acts.set(k, p.mixer.clipAction(clip));
    }
    p.group.add(root);
    p.play("idle");
    p.mixer.update(Math.random() * 6);
    return p;
  }

  /** True when this is a stand-in figure rather than a scanned avatar. */
  get standIn() {
    return !!this.rig;
  }

  play(c: Clip, speed = 1, fade = 0.28) {
    if (this.rig) {
      this.rig.set(c, speed);
      this.now = c;
      return;
    }
    const a = this.acts.get(c) ?? this.acts.get("idle");
    if (!a) return;
    a.timeScale = speed;
    if (this.now === c) return;
    const old = this.now && this.acts.get(this.now);
    a.reset().setEffectiveWeight(1).play();
    a.timeScale = speed;
    if (old && old !== a) a.crossFadeFrom(old, fade, false);
    this.now = c;
  }

  face(yaw: number, k: number) {
    let d = (yaw - this.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    this.yaw += d * Math.min(1, k);
    this.group.rotation.y = this.yaw;
  }

  update(dt: number) {
    this.t += dt;
    if (this.rig) return this.rig.update(dt, this.speaking);
    this.mixer.update(dt);
    if (this.jaw) {
      const open = this.speaking ? Math.max(0, Math.sin(this.t * 11) * 0.5 + Math.sin(this.t * 17.3) * 0.5) * 0.13 : 0;
      this.jaw.quaternion.copy(this.jaw0).multiply(Q.setFromAxisAngle(Z, -open));
    }
    this.blink -= dt;
    if (this.blink < -BLINK) this.blink = 1.8 + Math.random() * 4;
    if (this.lids.length) {
      const k = this.blink < 0 ? Math.sin((-this.blink / BLINK) * Math.PI) : 0;
      for (const l of this.lids) l.o.position.copy(l.p).addScaledVector(l.d, k);
    }
  }

  headPos(out: THREE.Vector3) {
    return this.head ? this.head.getWorldPosition(out) : out.copy(this.group.position).setY(this.group.position.y + this.height * 0.92);
  }
}
const Q = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);
/** seconds a blink takes, closed at the midpoint */
const BLINK = 0.16;

/** Biscuit. The library dog has a skeleton but no clips, so his gait is procedural. */
export class Dog {
  group = new THREE.Group();
  private bones: Record<string, { o: THREE.Object3D; q: THREE.Quaternion }> = {};
  private t = 0;
  speed = 0;
  happy = 0;
  yaw = 0;
  zone = "town";
  static async load(A: Assets) {
    const d = new Dog();
    const url = "/models/people/dog.glb";
    const scene = await A.gltf.loadAsync(url).then(
      (g) => g.scene,
      () => {
        A.missing.add(url);
        return standInDog();
      },
    );
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = false;
        const m = o.material as THREE.MeshStandardMaterial;
        if (m.map) m.map.anisotropy = 8;
      }
      if (o.name.startsWith("beagle_")) d.bones[o.name.slice(7)] = { o, q: o.quaternion.clone() };
    });
    const b = measure(scene);
    scene.scale.setScalar(0.52 / Math.max(0.1, b.max.y - b.min.y));
    d.group.add(scene);
    return d;
  }
  private rot(n: string, a: number, axis = Z) {
    const b = this.bones[n];
    if (b) b.o.quaternion.copy(b.q).multiply(Q.setFromAxisAngle(axis, a));
  }
  update(dt: number) {
    const run = Math.min(1, this.speed / 2.5);
    this.t += dt * (3 + this.speed * 3.4);
    this.happy = Math.max(0, this.happy - dt);
    const s = Math.sin(this.t),
      c = Math.sin(this.t + Math.PI);
    const A = 0.5 * run;
    this.rot("L_Thigh", s * A);
    this.rot("R_Thigh", c * A);
    this.rot("L_UpperArm", c * A);
    this.rot("R_UpperArm", s * A);
    this.rot("L_Calf", Math.max(0, c) * A * 0.8);
    this.rot("R_Calf", Math.max(0, s) * A * 0.8);
    this.rot("L_Forearm", -Math.max(0, s) * A * 0.8);
    this.rot("R_Forearm", -Math.max(0, c) * A * 0.8);
    const wag = Math.sin(performance.now() * (this.happy ? 0.024 : 0.012)) * (this.happy ? 0.6 : 0.3);
    for (const n of ["Tail", "Tail1", "Tail2"]) this.rot(n, wag * 0.6, Y);
    this.rot("Neck1", Math.sin(this.t * 0.2) * 0.06);
  }
}
const Y = new THREE.Vector3(0, 1, 0);
