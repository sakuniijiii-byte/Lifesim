import * as THREE from "three";
import { Water } from "three/examples/jsm/objects/Water.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { GameState, NpcId, Zone } from "../state";
import { npcSpot } from "../state";
import { Assets } from "./build";
import { Dog, Person, makeClips, type ClipSet } from "./people";
import { LIGHT, ROOMS, blocked, canStand, groundY } from "./layout";
import { buildWorld, type World } from "./world";
import { Sound } from "./audio";

export type Quality = "low" | "medium" | "high";
export interface Interactable {
  id: string;
  label: string;
  zone: Zone;
  x: number;
  z: number;
  r: number;
}
export interface Shot {
  a: [number, number, number];
  b?: [number, number, number];
  look: [number, number, number];
  look2?: [number, number, number];
  dur: number;
}

const NPCS: NpcId[] = ["walt", "nora", "marcus", "amara", "vivian", "eli"];
const FEMALE = new Set(["nora", "amara", "vivian", "ped1", "ped4", "player_f"]);
const lerp = THREE.MathUtils.lerp;
const V = () => new THREE.Vector3();

/** Hours at which each sky is at full strength, blended linearly between. */
const SKY: [number, [number, number, number, number]][] = [
  [0, [0, 0, 0, 1]],
  [4.8, [0, 0, 0, 1]],
  [5.8, [0, 0, 1, 0]],
  [6.8, [0, 1, 0, 0]],
  [9, [1, 0, 0, 0]],
  [16.6, [1, 0, 0, 0]],
  [18.9, [0, 1, 0, 0]],
  [20, [0, 0.1, 0.9, 0]],
  [21.2, [0, 0, 0.12, 0.88]],
  [22, [0, 0, 0, 1]],
  [24, [0, 0, 0, 1]],
];

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, 1, 0.08, 1400);
  sound = new Sound();
  world!: World;
  players: Partial<Record<"m" | "f", Person>> = {};
  npcs = {} as Record<NpcId, Person>;
  peds: { p: Person; z: number; dir: number; speed: number }[] = [];
  dog!: Dog;

  /** movement input, x right, y forward */
  move = { x: 0, y: 0, run: false };
  yaw = Math.PI;
  pitch = 0.16;
  zoom = 3.6;
  pos = V();
  zone: Zone = "town";
  sitting = false;
  frozen = true;
  state: GameState | null = null;
  /** clock shown when no game is running */
  idleHour = 18.7;
  interactables: () => Interactable[] = () => [];
  onNear: (i: Interactable | null) => void = () => {};
  onFrame: (dt: number) => void = () => {};
  target: { x: number; z: number; zone: Zone; y?: number } | null = null;
  onMarker: (m: { x: number; y: number; dist: number; edge: boolean } | null) => void = () => {};

  /** Asset files that were not on the server and are drawn with stand-ins. */
  missing: string[] = [];
  readonly canStand = canStand;
  private composer!: EffectComposer;
  private water?: Water;
  private flatSea?: THREE.Mesh;
  private sky!: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private skyScene = new THREE.Scene();
  private pmrem: THREE.PMREMGenerator;
  private env?: THREE.WebGLRenderTarget;
  private envAt = -99;
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private fill = new THREE.HemisphereLight(0xbcd3ea, 0x6b5f4d, 0.35);
  private points: THREE.PointLight[] = [];
  private clock = new THREE.Clock();
  private raf = 0;
  private camPos = V();
  private camLook = V();
  private dist = 3.6;
  private near: string | null = null;
  private talking: { p: Person; t: number } | null = null;
  private shots: Shot[] | null = null;
  private shotT = 0;
  private shotI = 0;
  private lit = false;
  private festival = false;
  private stepT = 0;
  private marker!: THREE.Mesh;
  private speed = 0;
  private ready = false;
  private resizeObs?: ResizeObserver;
  private dead = false;

  constructor(
    public canvas: HTMLCanvasElement,
    public quality: Quality,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio, quality === "high" ? 1.75 : quality === "medium" ? 1.25 : 0.85));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.pmrem = new THREE.PMREMGenerator(r);
  }

  async load(progress: (k: number) => void) {
    const q = this.quality;
    const detail = q === "high" ? 2 : q === "medium" ? 1 : 0;
    const A = new Assets(q === "low" ? 2 : 8);
    A.manager.onProgress = (_u, a, b) => progress(Math.min(0.97, (a / b) * Math.min(1, b / 120)));
    await Promise.allSettled([document.fonts.load('40px "Young Serif"'), document.fonts.load('40px "Figtree Variable"')]);
    if (this.dead) return;

    this.buildSky(A);
    this.buildSea(A);
    this.scene.add(this.sun, this.sun.target, this.fill);
    const s = this.sun.shadow;
    s.mapSize.setScalar(q === "high" ? 3072 : q === "medium" ? 2048 : 1024);
    const e = q === "high" ? 34 : 28;
    Object.assign(s.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 190 });
    s.bias = -0.0004;
    s.normalBias = 0.035;
    this.sun.castShadow = true;
    for (let i = 0; i < 4; i++) {
      const p = new THREE.PointLight(0xffb56b, 0, 15, 1.7);
      this.points.push(p);
      this.scene.add(p);
    }
    this.scene.fog = new THREE.FogExp2(0xbfd0dc, 0.0032);

    const clipP = Promise.all(
      (["m", "f"] as const).map((g) => {
        const url = `/models/people/anim_${g}.json`;
        return fetch(url)
          .then((r) => (r.ok ? (r.json() as Promise<ClipSet>) : Promise.reject(new Error(r.statusText))))
          .then(makeClips)
          .catch(() => {
            A.missing.add(url);
            return null;
          });
      }),
    );
    const people = clipP.then(async ([cm, cf]) => {
      const get = (n: string) => Person.load(A, n, FEMALE.has(n) ? cf : cm, FEMALE.has(n));
      const names = [...NPCS, "ped1", "ped2", "ped3", "ped4", "player_m", "player_f"];
      const all = await Promise.all(names.map(get));
      all.forEach((p, i) => {
        this.scene.add(p.group);
        const n = names[i];
        if (i < NPCS.length) this.npcs[n as NpcId] = p;
        else if (n === "player_m") this.players.m = p;
        else if (n === "player_f") this.players.f = p;
        else {
          const k = i - NPCS.length;
          const z = [7.2, 16.9, 7.3, 17.2][k];
          p.group.position.set([-30, 26, 40, -8][k], groundY("town", 0, z), z);
          this.peds.push({ p, z, dir: k % 2 ? 1 : -1, speed: 1.15 + k * 0.08 });
        }
      });
    });
    const [world, , dog] = await Promise.all([buildWorld(this.scene, A, detail as 0 | 1 | 2), people, Dog.load(A)]);
    await A.settled();
    if (this.dead) return;
    this.world = world;
    this.dog = dog;
    this.missing = [...A.missing].sort();
    if (this.missing.length) console.warn(`[saltmere] ${this.missing.length} asset file(s) are missing from /public; using procedural stand-ins. See README.md.`, this.missing);
    this.scene.add(dog.group);
    for (const p of Object.values(this.players)) p.group.visible = false;

    this.marker = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffce70, transparent: true, opacity: 0.8 }));
    this.marker.rotation.x = Math.PI / 2;
    this.marker.visible = false;
    this.scene.add(this.marker);

    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q === "low" ? 0 : 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (q === "high") {
      const ao = new GTAOPass(this.scene, this.camera, 4, 4);
      ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 12 });
      ao.blendIntensity = 0.85;
      // the beam is light, not a surface: keep it out of the occlusion pass
      const render = ao.render.bind(ao);
      ao.render = (...a: Parameters<typeof render>) => {
        const v = this.world.beam.visible;
        this.world.beam.visible = false;
        render(...a);
        this.world.beam.visible = v;
      };
      this.composer.addPass(ao);
    }
    if (q !== "low") this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.7, 1.0));
    this.composer.addPass(new OutputPass());
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.canvas.parentElement!);
    this.resize();
    this.placeNpcs(true);
    this.daylight(true);
    if (this.renderer.extensions.has("KHR_parallel_shader_compile")) await this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    if (this.dead) return;
    this.ready = true;
    progress(1);
    this.clock.start();
    const loop = () => {
      if (this.dead) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(Math.min(0.06, Math.max(0, this.clock.getDelta())));
    };
    loop();
  }

  /** True once `dispose` has run; a disposed engine never renders again. */
  get disposed() {
    return this.dead;
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect();
    this.sound.mute(true);
    this.composer?.dispose();
    this.env?.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }

  private resize() {
    const p = this.canvas.parentElement!;
    const w = Math.max(2, p.clientWidth),
      h = Math.max(2, p.clientHeight);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /* ------------------------------ sky and sea --------------------------- */
  private buildSky(A: Assets) {
    const t = ["day", "sunset", "dusk", "night"].map((n) => {
      const x = A.texture(`/sky/${n}.webp`);
      x.generateMipmaps = false;
      x.minFilter = THREE.LinearFilter;
      return x;
    });
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { a: { value: t[0] }, b: { value: t[1] }, c: { value: t[2] }, d: { value: t[3] }, w: { value: new THREE.Vector4(1, 0, 0, 0) }, az: { value: 0 }, u0: { value: new THREE.Vector4(SUN_U.day, SUN_U.sunset, SUN_U.dusk, SUN_U.night) }, gain: { value: 1 } },
      vertexShader: "varying vec3 v; void main(){ v = position; vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }",
      fragmentShader: `uniform sampler2D a,b,c,d; uniform vec4 w,u0; uniform float az, gain; varying vec3 v;
        // the skies are 8-bit: only the sun and moon reach white, so push white back above 1 for bloom and the environment map
        vec3 s(sampler2D t, float u, float y){ vec3 q = textureLod(t, vec2(fract(u), y), 0.).rgb; return q*(1. + 2.2*pow(max(q.r,max(q.g,q.b)),12.)); }
        void main(){ vec3 n = normalize(v); float u = atan(n.z,n.x)*0.15915494; float y = asin(clamp(n.y,-1.,1.))*0.31830989+0.5;
          vec3 o = vec3(0.);
          if(w.x>0.) o += w.x*s(a,u-az+u0.x,y)*1.05;
          if(w.y>0.) o += w.y*s(b,u-az+u0.y,y);
          if(w.z>0.) o += w.z*s(c,u-az+u0.z,y)*0.72;
          if(w.w>0.) o += w.w*s(d,u+u0.w,y)*0.32;
          gl_FragColor = vec4(o*gain,1.); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), m);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    this.skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), m));
  }

  private buildSea(A: Assets) {
    const n = A.texture("/textures/waternormals.jpg", false);
    const g = new THREE.PlaneGeometry(2600, 1300);
    if (this.quality === "low") {
      n.repeat.set(180, 90);
      const m = new THREE.MeshStandardMaterial({ color: 0x1e4a5c, roughness: 0.12, metalness: 0.35, normalMap: n, envMapIntensity: 1.3 });
      m.normalScale.set(0.5, 0.5);
      this.flatSea = new THREE.Mesh(g, m);
      this.flatSea.rotation.x = -Math.PI / 2;
      this.flatSea.position.set(200, -1.55, 650);
      this.scene.add(this.flatSea);
      return;
    }
    const size = this.quality === "high" ? 768 : 384;
    this.water = new Water(g, { textureWidth: size, textureHeight: size, waterNormals: n, sunColor: 0xffffff, waterColor: 0x0d3444, distortionScale: 2.6, fog: true });
    this.water.material.uniforms.size.value = 2.4;
    // less mirror, more depth: the stock Fresnel term makes the sea look like foil
    this.water.material.fragmentShader = this.water.material.fragmentShader.replace("float rf0 = 0.3;", "float rf0 = 0.05;").replace("vec3( 0.1 )", "vec3( 0.012 )");
    if (this.quality === "medium") {
      // the reflection is a second render of the town: every other frame is plenty
      const mirror = this.water.onBeforeRender;
      let n = 0;
      this.water.onBeforeRender = (...a) => {
        if (n++ % 2 === 0) mirror.apply(this.water, a);
      };
    }
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(200, -1.55, 650);
    this.scene.add(this.water);
  }

  hour() {
    return this.state ? (this.state.min / 60) % 24 : this.idleHour;
  }

  /** Sun, sky, fog, lamps: everything that follows the clock. */
  private daylight(force = false) {
    const h = this.hour();
    let i = 0;
    while (i < SKY.length - 2 && SKY[i + 1][0] <= h) i++;
    const t = THREE.MathUtils.clamp((h - SKY[i][0]) / (SKY[i + 1][0] - SKY[i][0]), 0, 1);
    const w = SKY[i][1].map((a, k) => lerp(a, SKY[i + 1][1][k], t)) as [number, number, number, number];
    const u = this.sky.material.uniforms;
    u.w.value.set(...w);
    const a = ((h - 6) / 13.7) * Math.PI;
    const up = Math.sin(a);
    const day = THREE.MathUtils.clamp(up * 5 + 0.1, 0, 1);
    const night = h < 5.6 || h > 20.2;
    const dir = night ? V().set(-0.45, 0.75, 0.5).normalize() : V().set(Math.cos(a) * 0.8, Math.max(0.07, up * 0.95), 0.6).normalize();
    u.az.value = Math.atan2(0.6, Math.cos(THREE.MathUtils.clamp(a, 0, Math.PI)) * 0.8) / (Math.PI * 2);
    const indoors = this.zone === "home" || this.zone === "cafe";
    const warm = 1 - THREE.MathUtils.smoothstep(up, 0.05, 0.55);
    this.sun.color.setRGB(1, lerp(0.95, 0.6, warm), lerp(0.87, 0.32, warm));
    this.sun.intensity = lerp(3.6, 2.5, warm) * day;
    if (night) {
      this.sun.color.set(0x8fb0e6);
      this.sun.intensity = 0.42 * THREE.MathUtils.clamp(Math.min(Math.abs(h - 20.2), Math.abs(h - 5.6)) * 1.5, 0, 1);
    }
    const c = this.zone === "town" || this.zone === "lamp" ? (this.shots ? this.camLook : this.pos) : this.pos;
    const snap = 1;
    this.sun.target.position.set(Math.round(c.x / snap) * snap, 0, Math.round(c.z / snap) * snap);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 95);
    this.fill.intensity = (indoors ? 0.7 : 0.32) * lerp(0.35, 1, day);
    const fogDay = new THREE.Color(0xb9cddb),
      fogSet = new THREE.Color(0xc79a8c),
      fogDusk = new THREE.Color(0x5a5877),
      fogNight = new THREE.Color(0x0c1420);
    const f = this.scene.fog as THREE.FogExp2;
    f.color.setRGB(0, 0, 0);
    [fogDay, fogSet, fogDusk, fogNight].forEach((k, n) => {
      f.color.r += k.r * w[n];
      f.color.g += k.g * w[n];
      f.color.b += k.b * w[n];
    });
    f.density = 0.0021 + w[1] * 0.0008 + w[2] * 0.0008;
    if (this.water) {
      const m = this.water.material.uniforms;
      m.sunDirection.value.copy(dir);
      m.sunColor.value.copy(this.sun.color).multiplyScalar(night ? 0.12 : 0.75 * day);
      m.waterColor.value.set(0x0d3a4a).multiplyScalar(lerp(0.12, 1, day));
    }
    if (force || Math.abs(h - this.envAt) > (this.quality === "low" ? 0.5 : 0.2)) {
      const rt = this.pmrem.fromScene(this.skyScene, 0, 0.1, 100);
      this.scene.environment = rt.texture;
      this.env?.dispose();
      this.env = rt;
      this.envAt = h;
    }
    const base = w[0] * 0.95 + w[1] * 0.85 + w[2] * 0.75 + w[3] * 0.85;
    this.scene.environmentIntensity = base * (indoors ? 0.6 : 1);
    this.renderer.toneMappingExposure = w[0] * 0.92 + w[1] * 1.0 + w[2] * 1.35 + w[3] * 1.5 + (indoors ? 0.3 : 0);

    // lamps come on as the light goes
    const dark = THREE.MathUtils.clamp(Math.max((h - 17.6) / 1.6, (7 - h) / 1.2), 0, 1);
    this.world.bulbs.emissiveIntensity = dark * 5;
    for (const g of this.world.windows) g.emissiveIntensity = (0.12 + dark * 1.15 * (h > 23 || h < 5 ? 0.3 : 1)) * (g.userData.glow as number);
    const spots = indoors
      ? this.zone === "home"
        ? [new THREE.Vector3(503.4, 1.8, 0.6), new THREE.Vector3(498.6, 2.1, 0), new THREE.Vector3(496.6, 1.3, -3.7), new THREE.Vector3(504, 2.1, -3)]
        : [new THREE.Vector3(600.6, 2.2, -1.5), new THREE.Vector3(596.8, 2.3, 2.2), new THREE.Vector3(604.4, 2.3, 2.3), new THREE.Vector3(600.6, 2.4, -3.6)]
      : [...this.world.lamps].sort((p, q) => p.distanceToSquared(this.camLook) - q.distanceToSquared(this.camLook)).slice(0, 4);
    this.points.forEach((p, k) => {
      p.position.copy(spots[k]);
      p.color.set(indoors ? 0xffdcb4 : 0xffb870);
      p.intensity = indoors ? lerp(3.2, 7, dark) : dark * 48;
      p.distance = indoors ? 9 : 17;
    });
    this.world.town.visible = !indoors;
    this.world.interior.home.visible = this.zone === "home";
    this.world.interior.cafe.visible = this.zone === "cafe";
    this.world.festival.visible = this.festival;
    this.world.flames.emissiveIntensity = lerp(1.2, 3.2, dark);
  }

  setLight(on: boolean) {
    this.lit = on;
  }
  setFestival(on: boolean) {
    this.festival = on;
  }

  /* ------------------------------ characters ---------------------------- */
  get player() {
    return this.players[this.state?.look ?? "m"]!;
  }

  begin(s: GameState) {
    this.state = s;
    this.shots = null;
    for (const [k, p] of Object.entries(this.players)) p.group.visible = k === s.look;
    this.warp(s.zone, s.pos[0], s.pos[1], s.zone === "town" && s.pos[0] > 45 ? -Math.PI / 2 : undefined);
    this.placeNpcs(true);
  }

  warp(zone: Zone, x: number, z: number, yaw?: number) {
    this.zone = zone;
    this.pos.set(x, groundY(zone, x, z), z);
    this.player.zone = zone;
    this.player.group.position.copy(this.pos);
    if (yaw !== undefined) {
      this.player.yaw = yaw;
      this.player.face(yaw, 1);
      this.yaw = yaw;
    }
    this.pitch = 0.14;
    this.sitting = false;
    this.camPos.set(0, -999, 0);
    if (this.state) {
      this.state.zone = zone;
      this.state.pos = [x, z];
    }
    this.dog.zone = zone === "lamp" ? "" : zone;
    this.dog.group.position.set(x + 0.9, this.pos.y, z + (zone === "town" ? 0.4 : -0.6));
    this.placeNpcs(true);
    this.envAt = -99;
  }

  private placeNpcs(teleport: boolean) {
    for (const id of NPCS) {
      const p = this.npcs[id];
      const spot = this.state ? npcSpot(id, this.state) : null;
      const g = p.group;
      if (!spot) {
        g.visible = false;
        p.path = [];
        p.zone = "";
        continue;
      }
      const from = g.position;
      const away = Math.hypot(from.x - spot.x, from.z - spot.z);
      if (teleport || !g.visible || p.zone !== spot.zone || (away > 1 && from.distanceTo(this.pos) > 55 && !p.path.length)) {
        g.visible = true;
        p.zone = spot.zone;
        p.path = [];
        g.position.set(spot.x, groundY(spot.zone, spot.x, spot.z), spot.z);
        p.yaw = spot.ry;
        p.face(spot.ry, 1);
      } else if (away > 0.6 && !p.path.length) {
        const line = (z: number) => (z < 11 ? 7.4 : 16.9);
        const pts: { x: number; z: number }[] = [];
        if (from.z > 24 && from.x > 0) pts.push({ x: 9, z: from.z }, { x: 9, z: 17 });
        else pts.push({ x: from.x, z: line(from.z) });
        if (spot.z > 24 && spot.x > 0) pts.push({ x: 9, z: 17 }, { x: 9, z: spot.z });
        else pts.push({ x: spot.x, z: line(spot.z) });
        pts.push({ x: spot.x, z: spot.z });
        p.path = pts;
      }
    }
  }

  private npcTick(dt: number) {
    this.placeNpcs(false);
    for (const id of NPCS) {
      const p = this.npcs[id];
      if (!p.group.visible) continue;
      const g = p.group.position;
      const spot = this.state && npcSpot(id, this.state);
      const talking = this.talking?.p === p;
      if (talking) {
        p.face(Math.atan2(this.pos.x - g.x, this.pos.z - g.z), dt * 6);
      } else if (p.path.length) {
        this.walk(p, p.path[0].x, p.path[0].z, 1.35, dt, () => p.path.shift());
      } else {
        p.play("idle");
        // glance at you as you pass
        const d = g.distanceTo(this.pos);
        const ry = spot && !(d < 3 && !this.shots) ? spot.ry : Math.atan2(this.pos.x - g.x, this.pos.z - g.z);
        p.face(ry, dt * 2.5);
      }
      if (g.distanceTo(this.camera.position) < 60) p.update(dt);
    }
    const h = this.hour();
    for (const w of this.peds) {
      const g = w.p.group;
      g.visible = h > 6.5 && h < 22.5;
      if (!g.visible) continue;
      const x = g.position.x;
      if (x < -68) w.dir = 1;
      if (x > 58) w.dir = -1;
      const block = this.zone === "town" && !this.shots && Math.hypot(this.pos.x - x, this.pos.z - w.z) < 1.2 && Math.sign(this.pos.x - x) === w.dir;
      if (block) w.p.play("idle");
      else {
        g.position.x += w.dir * w.speed * dt;
        g.position.y = groundY("town", x, g.position.z);
        w.p.face((w.dir * Math.PI) / 2, dt * 4);
        w.p.play("walk", w.speed / 1.35);
      }
      if (g.position.distanceTo(this.camera.position) < 70) w.p.update(dt);
    }
  }

  private walk(p: Person, x: number, z: number, speed: number, dt: number, done: () => void) {
    const g = p.group.position;
    const dx = x - g.x,
      dz = z - g.z,
      d = Math.hypot(dx, dz);
    if (d < 0.12) return done();
    const s = Math.min(d, speed * dt);
    g.x += (dx / d) * s;
    g.z += (dz / d) * s;
    g.y = groundY("town", g.x, g.z);
    p.face(Math.atan2(dx, dz), dt * 7);
    p.play("walk", speed / 1.4);
  }

  private dogTick(dt: number) {
    const d = this.dog,
      g = d.group.position;
    const f = this.state?.flags ?? {};
    const show = !!this.state && d.zone === this.zone;
    d.group.visible = show || (!!this.shots && !!this.state);
    if (!d.group.visible) return;
    const follow = !!f.biscuit;
    let tx = this.pos.x - Math.sin(this.player.yaw) * 1.1 + Math.cos(this.player.yaw) * 0.7,
      tz = this.pos.z - Math.cos(this.player.yaw) * 1.1 - Math.sin(this.player.yaw) * 0.7;
    if (!follow) [tx, tz] = this.zone === "home" ? [501.4, 2.9] : [-45, 1.5];
    const dx = tx - g.x,
      dz = tz - g.z,
      far = Math.hypot(dx, dz);
    if (!follow && far > 8) g.set(tx, 0, tz);
    const want = far > (follow ? 0.9 : 0.3) ? Math.min(4.2, far * 1.6) : 0;
    d.speed += (want - d.speed) * Math.min(1, dt * 6);
    if (far > 0.05 && d.speed > 0.1) {
      g.x += (dx / far) * d.speed * dt;
      g.z += (dz / far) * d.speed * dt;
      let q = (Math.atan2(dx, dz) - d.yaw) % (Math.PI * 2);
      if (q > Math.PI) q -= Math.PI * 2;
      if (q < -Math.PI) q += Math.PI * 2;
      d.yaw += q * Math.min(1, dt * 7);
      d.group.rotation.y = d.yaw;
    }
    g.y = groundY(this.zone, g.x, g.z);
    d.update(dt);
  }

  /* ---------------------------- camera direction ------------------------ */
  talk(id: NpcId | null) {
    if (this.talking) this.talking.p.speaking = false;
    this.talking = id ? { p: this.npcs[id], t: 0 } : null;
    if (id) this.npcs[id].path = [];
  }
  speak(id: string) {
    if (!this.talking) return;
    for (const n of NPCS) this.npcs[n].speaking = n === id;
    this.talking.p.play(this.npcs[id as NpcId] === this.talking.p ? (Math.random() < 0.5 ? "talk" : "talk2") : "idle", 1, 0.5);
  }
  hush() {
    for (const n of NPCS) this.npcs[n].speaking = false;
  }

  cine(shots: Shot[] | null) {
    this.shots = shots;
    this.shotT = 0;
    this.shotI = 0;
    if (shots) {
      this.zone = "town";
      this.onMarker(null);
    }
    this.envAt = -99;
  }

  private cam(dt: number) {
    const c = this.camera;
    const fov = (f: number) => {
      const want = c.aspect < 0.8 ? f * 1.25 : f;
      if (Math.abs(c.fov - want) > 0.05) {
        c.fov += (want - c.fov) * Math.min(1, dt * 5);
        c.updateProjectionMatrix();
      }
    };
    if (this.shots) {
      const s = this.shots[this.shotI];
      this.shotT += dt;
      const k = Math.min(1, this.shotT / s.dur);
      const e = k * k * (3 - 2 * k) * 0.4 + k * 0.6;
      const b = s.b ?? s.a,
        l2 = s.look2 ?? s.look;
      c.position.set(lerp(s.a[0], b[0], e), lerp(s.a[1], b[1], e), lerp(s.a[2], b[2], e));
      this.camLook.set(lerp(s.look[0], l2[0], e), lerp(s.look[1], l2[1], e), lerp(s.look[2], l2[2], e));
      c.lookAt(this.camLook);
      fov(42);
      if (k >= 1) {
        this.shotT = 0;
        this.shotI = (this.shotI + 1) % this.shots.length;
      }
      return;
    }
    const tight = this.zone === "home" || this.zone === "cafe";
    const eye = V().copy(this.pos);
    eye.y += this.sitting ? 1.15 : 1.52;
    const goal = V(),
      look = V();
    if (this.talking) {
      const head = this.talking.p.headPos(V());
      const d = V().subVectors(head, eye).setY(0);
      const far = d.length();
      d.normalize();
      const right = V().set(-d.z, 0, d.x);
      // over the shoulder, close enough to read a face
      goal.copy(head).addScaledVector(d, -Math.min(1.55, far + 0.35)).addScaledVector(right, 0.42);
      goal.y = head.y + 0.05;
      look.copy(head).addScaledVector(right, -0.12);
      look.y -= 0.2;
      fov(37);
    } else {
      const dir = V().set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      const shoulder = V().set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)).multiplyScalar(tight ? 0.38 : 0.36);
      const pivot = eye.clone().add(shoulder);
      const want = tight ? Math.min(this.zoom, 3.2) : this.zoom;
      let d = 0.4;
      for (; d < want; d += 0.12) if (blocked(this.zone, pivot.x + dir.x * d, pivot.y + dir.y * d, pivot.z + dir.z * d)) break;
      d = Math.max(0.35, Math.min(want, d) - 0.12);
      this.dist += (d - this.dist) * (d < this.dist ? 1 : Math.min(1, dt * 4));
      goal.copy(pivot).addScaledVector(dir, this.dist);
      look.copy(pivot).addScaledVector(dir, -2);
      fov(tight ? 60 : 52);
    }
    const snap = this.camPos.y < -900;
    const k = snap ? 1 : 1 - Math.exp(-dt * (this.talking ? 5 : 16));
    this.camPos.lerp(goal, k);
    this.camLook.lerp(look, k);
    c.position.copy(this.camPos);
    c.lookAt(this.camLook);
    this.player.group.visible = this.talking ? false : this.camPos.distanceTo(eye) > 0.75;
  }

  /* --------------------------------- frame ------------------------------ */
  private frame(dt: number) {
    if (!this.ready) return;
    this.onFrame(dt);
    const s = this.state;
    if (s && !this.shots) this.movePlayer(dt);
    this.cam(dt);
    this.npcTick(dt);
    this.dogTick(dt);
    this.daylight();
    this.sky.position.copy(this.camera.position);
    const now = performance.now() / 1000;
    if (this.water) this.water.material.uniforms.time.value = now * 0.42;
    if (this.flatSea) {
      const n = (this.flatSea.material as THREE.MeshStandardMaterial).normalMap!;
      n.offset.set(now * 0.01, now * 0.014);
    }
    this.world.boats.forEach((b, i) => {
      b.rotation.z = Math.sin(now * 0.8 + i * 2) * 0.035;
      b.rotation.x = Math.sin(now * 0.6 + i) * 0.02;
      b.position.y = -1.5 + Math.sin(now * 0.7 + i * 1.3) * 0.06;
    });
    // two flashes and a wait
    const w = this.world;
    const ph = now % 10;
    const on = this.lit && (ph < 1.6 || (ph > 2.6 && ph < 4.2));
    w.beam.visible = on;
    w.beam.rotation.y = -0.9 + ph * 0.42;
    w.lens.emissiveIntensity = this.lit ? (on ? 9 : 1.2) : 0;
    this.sound.update(dt, { indoors: this.zone === "home" || this.zone === "cafe", nearSea: THREE.MathUtils.clamp((this.pos.z - 4) / 26, 0, 1), night: this.hour() > 20.5 || this.hour() < 6, playing: !!s });
    this.composer.render(dt);
  }

  private movePlayer(dt: number) {
    const p = this.player;
    const m = this.move;
    let mag = Math.min(1, Math.hypot(m.x, m.y));
    if (this.frozen || this.talking) mag = 0;
    if (mag > 0.1) {
      this.sitting = false;
      const a = this.yaw + Math.atan2(-m.x, m.y);
      const tired = this.state!.needs.energy < 12;
      const top = m.run && !tired ? 4.3 : 2;
      this.speed += (top * mag - this.speed) * Math.min(1, dt * 8);
      const sx = Math.sin(a) * this.speed * dt,
        sz = Math.cos(a) * this.speed * dt;
      const { x, z } = this.pos;
      if (canStand(this.zone, x + sx, z + sz)) {
        this.pos.x += sx;
        this.pos.z += sz;
      } else if (canStand(this.zone, x + sx, z)) this.pos.x += sx;
      else if (canStand(this.zone, x, z + sz)) this.pos.z += sz;
      p.face(a, dt * 10);
      p.play(this.speed > 2.9 ? "run" : "walk", this.speed > 2.9 ? this.speed / 3.3 : this.speed / 1.4);
      this.stepT += this.speed * dt;
      if (this.stepT > (this.speed > 2.9 ? 1.25 : 0.74)) {
        this.stepT = 0;
        const wood = this.zone !== "town" || (this.pos.z > 23 && this.pos.x > 5 && this.pos.x < 13);
        this.sound.foot(wood ? "wood" : this.pos.x > 60 || (this.pos.x < -36 && this.pos.z > 17) ? "soft" : "stone");
      }
    } else {
      this.speed = 0;
      p.play(this.sitting ? "sit" : "idle");
      if (this.talking) p.face(Math.atan2(this.talking.p.group.position.x - this.pos.x, this.talking.p.group.position.z - this.pos.z), dt * 6);
    }
    const y = groundY(this.zone, this.pos.x, this.pos.z);
    this.pos.y += (y - this.pos.y) * Math.min(1, dt * 12);
    p.group.position.copy(this.pos);
    p.update(dt);
    this.state!.pos = [this.pos.x, this.pos.z];

    // what can I do here?
    let best: Interactable | null = null,
      bd = 1e9;
    if (!this.frozen && !this.talking)
      for (const i of this.interactables()) {
        if (i.zone !== this.zone) continue;
        const d = Math.hypot(i.x - this.pos.x, i.z - this.pos.z);
        const fx = (i.x - this.pos.x) / (d || 1),
          fz = (i.z - this.pos.z) / (d || 1);
        const facing = fx * Math.sin(p.yaw) + fz * Math.cos(p.yaw);
        const score = d / i.r - facing * 0.35 - (i.id.startsWith("npc_") ? 0.45 : 0);
        if (d < i.r && score < bd) {
          bd = score;
          best = i;
        }
      }
    const key = best ? best.id + best.label : null;
    if (key !== this.near) {
      this.near = key;
      this.onNear(best);
    }
    this.markerTick();
  }

  private markerTick() {
    const t = this.target;
    if (!t || this.frozen) {
      this.marker.visible = false;
      this.onMarker(null);
      return;
    }
    // point at the way out if the goal is somewhere else
    let { x, z } = t;
    if (t.zone !== this.zone) {
      if (this.zone === "home" || this.zone === "cafe") [x, z] = [ROOMS[this.zone].cx, 4];
      else if (this.zone === "lamp") [x, z] = [LIGHT.x - 2.3, LIGHT.z];
      else if (t.zone === "home") [x, z] = [-46, 0.8];
      else if (t.zone === "cafe") [x, z] = [0, 4.2];
      else if (t.zone === "lamp") [x, z] = [80, 34.4];
    }
    const y = groundY(this.zone, x, z);
    this.marker.visible = true;
    this.marker.position.set(x, y + 0.05, z);
    this.marker.scale.setScalar(1 + Math.sin(performance.now() / 320) * 0.12);
    const p = V().set(x, y + 2.15, z);
    const dist = Math.hypot(x - this.pos.x, z - this.pos.z);
    const v = p.clone().applyMatrix4(this.camera.matrixWorldInverse);
    p.project(this.camera);
    if (v.z > 0) {
      p.x = -p.x;
      p.y = -1;
    }
    const out = v.z > 0 || Math.abs(p.x) > 0.92 || Math.abs(p.y) > 0.86;
    if (v.z > 0) p.x = p.x > 0 ? 1 : -1;
    this.onMarker({ x: (THREE.MathUtils.clamp(p.x, -0.92, 0.92) + 1) / 2, y: (1 - THREE.MathUtils.clamp(p.y, out ? -0.35 : -0.7, out ? 0 : 0.75)) / 2, dist, edge: out });
  }
}

/** Where each sky texture keeps its sun (u across the equirect), and where the night sky's moon
 * has to sit so it hangs in the direction the moonlight comes from. */
const SUN_U = { day: 0.6, sunset: 0.6, dusk: 0.6, night: 0.233 };
