import { Engine, type Interactable, type Quality, type Shot } from "./engine/engine";
import { LIGHT } from "./engine/layout";
import { ENDINGS, LETTERS, PEOPLE, epilogue, finale, talkTo, type Api, type Choice, type EndingId, type Fx, type LetterId, type Line } from "./story";
import { DAY_NAMES, DEBT, LAST_DAY, clamp, newGame, npcSpot, objectives, type GameState, type Need, type NpcId, type Objective, type RelId, type Skill, type Zone } from "./state";
import { localSave, localStats, recordLocalEnding, writeLocalSave } from "./local";

export interface MiniGame {
  kind: "cafe" | "joinery" | "fishing" | "relay";
  title: string;
  hint: string;
  rounds: number;
  /** size of the sweet spot, 0..1 */
  width: number;
  speed: number;
}
export interface Dialog {
  who: string;
  role: string;
  text: string;
  choices: { label: string; locked: string | null; i: number }[] | null;
  /** changes with every line, so the UI can restart its reveal */
  key: number;
}
export interface Stats {
  found: string[];
  total: number;
  tally: Record<string, number>;
}
export interface Ui {
  screen: "loading" | "title" | "play" | "ending";
  progress: number;
  error: string | null;
  /** Number of art files the server did not have; the town is drawn with stand-ins for them. */
  missing: number;
  s: GameState | null;
  prompt: string | null;
  dialog: Dialog | null;
  letter: LetterId | null;
  journal: boolean;
  paused: boolean;
  mini: MiniGame | null;
  toasts: { id: number; t: string }[];
  fade: boolean;
  card: { title: string; sub: string } | null;
  marker: { x: number; y: number; dist: number; edge: boolean } | null;
  goal: Objective | null;
  ending: { id: EndingId; lines: string[]; stats: Stats | null } | null;
  save: GameState | null;
  stats: Stats | null;
  muted: boolean;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Game minutes that pass per real second. */
const PACE = 1.5;

export class Game implements Api {
  engine!: Engine;
  s!: GameState;
  ui: Ui = {
    screen: "loading",
    progress: 0,
    error: null,
    missing: 0,
    s: null,
    prompt: null,
    dialog: null,
    letter: null,
    journal: false,
    paused: false,
    mini: null,
    toasts: [],
    fade: true,
    card: null,
    marker: null,
    goal: null,
    ending: null,
    save: null,
    stats: null,
    muted: false,
  };
  private subs = new Set<() => void>();
  private lines: Line[] = [];
  private choices: Choice[] | null = null;
  private npc: NpcId | null = null;
  private near: Interactable | null = null;
  private afterTalk: (() => void) | null = null;
  private afterMini: ((score: number) => void) | null = null;
  private busy = false;
  private tick = 0;
  private saveT = 0;
  private ids = 0;
  private playerId = "";
  private over = false;

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  get = () => this.ui;
  private set(p: Partial<Ui>) {
    this.ui = { ...this.ui, ...p };
    this.subs.forEach((f) => f());
  }
  private sync() {
    if (!this.s) return;
    const goal = this.goal();
    this.engine.target = this.where(goal);
    this.set({ s: { ...this.s, needs: { ...this.s.needs }, items: { ...this.s.items }, rel: { ...this.s.rel }, flags: { ...this.s.flags }, skills: { ...this.s.skills } }, goal });
  }

  /* -------------------------------- start-up ----------------------------- */
  async boot(canvas: HTMLCanvasElement, quality: Quality) {
    let id = localStorage.getItem("saltmere-id");
    if (!id) localStorage.setItem("saltmere-id", (id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("")));
    this.playerId = id;
    try {
      this.engine = new Engine(canvas, quality);
    } catch {
      this.set({ error: "This game needs WebGL 2. Try another browser, or turn on hardware acceleration." });
      return;
    }
    const e = this.engine;
    e.sound.muted = localStorage.getItem("saltmere-muted") === "1";
    this.set({ muted: e.sound.muted });
    e.onNear = (i) => {
      this.near = i;
      this.set({ prompt: i?.label ?? null });
    };
    e.onMarker = (marker) => {
      const o = this.ui.marker;
      if (!marker && !o) return;
      if (marker && o && Math.abs(marker.x - o.x) < 0.0015 && Math.abs(marker.y - o.y) < 0.0015 && Math.round(o.dist) === Math.round(marker.dist)) return;
      this.set({ marker });
    };
    e.onFrame = (dt) => this.frame(dt);
    e.interactables = () => this.spots();
    void this.refresh();
    try {
      await e.load((progress) => this.set({ progress }));
    } catch (err) {
      console.error(err);
      this.set({ error: "Some of the town failed to load. Check your connection and reload the page." });
      return;
    }
    if (e.disposed) return;
    e.cine(TITLE_SHOTS);
    e.setLight(false);
    this.set({ screen: "title", fade: false, missing: e.missing.length });
  }

  dispose() {
    this.over = true;
    this.engine?.dispose();
  }

  /** Local copy first so the title screen is right at once; the server, when it answers, wins. */
  private async refresh() {
    this.set({ save: localSave(), stats: localStats() });
    try {
      const [a, b] = await Promise.all([fetch(`/api/save?player=${this.playerId}`), fetch(`/api/endings?player=${this.playerId}`)]);
      if (a.ok) {
        const save = ((await a.json()) as { state: GameState | null }).state;
        this.set({ save });
        writeLocalSave(save);
      }
      if (b.ok) this.set({ stats: (await b.json()) as Stats });
    } catch {
      /* offline: play on with the local copy */
    }
  }

  async start(name: string, look: "m" | "f") {
    this.engine.sound.start();
    this.s = newGame(name, look);
    this.set({ fade: true });
    await wait(700);
    this.enter();
    await this.card("Monday", "The 09:15 from the city, forty minutes late");
    this.save();
  }

  async resume() {
    const save = this.ui.save;
    if (!save) return;
    this.engine.sound.start();
    this.s = structuredClone(save);
    this.set({ fade: true });
    await wait(700);
    this.enter();
    await this.card(DAY_NAMES[this.s.day - 1], "Saltmere");
  }

  private enter() {
    this.over = false;
    const e = this.engine;
    e.begin(this.s);
    this.lights();
    this.lines = [];
    this.choices = null;
    this.npc = null;
    this.set({ screen: "play", ending: null, dialog: null, letter: null, journal: false, paused: false, mini: null, toasts: [] });
    this.freeze();
    this.sync();
  }
  private lights() {
    this.engine.setFestival(this.s.day === LAST_DAY && this.s.min >= 17.5 * 60);
  }

  private async card(title: string, sub: string) {
    this.busy = true;
    this.set({ fade: true, card: { title, sub } });
    this.freeze();
    await wait(2300);
    this.set({ fade: false, card: null });
    this.busy = false;
    this.freeze();
  }

  toTitle = async () => {
    this.save();
    this.set({ fade: true });
    await wait(600);
    this.engine.state = null;
    for (const p of Object.values(this.engine.players)) p.group.visible = false;
    this.engine.setLight(false);
    this.engine.setFestival(false);
    this.engine.talk(null);
    this.engine.cine(TITLE_SHOTS);
    this.set({ screen: "title", s: null, ending: null, dialog: null, paused: false, journal: false, fade: false, marker: null });
    await this.refresh();
  };

  private save() {
    if (!this.s || this.over || this.ui.screen !== "play") return;
    this.saveT = 0;
    writeLocalSave(this.s);
    void fetch("/api/save", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ player: this.playerId, state: this.s }) }).catch(() => {});
  }

  /* ---------------------------------- clock ------------------------------ */
  private freeze() {
    const u = this.ui;
    this.engine.frozen = this.busy || !!u.dialog || !!u.letter || u.journal || u.paused || !!u.mini || u.screen !== "play";
  }

  private frame(dt: number) {
    if (this.ui.screen !== "play" || this.engine.frozen || this.over) return;
    this.s.min += dt * PACE;
    this.decay(dt * PACE, 1);
    this.tick += dt;
    this.saveT += dt;
    if (this.saveT > 45) this.save();
    if (this.tick > 0.5) {
      this.tick = 0;
      this.lights();
      this.sync();
      this.check();
    }
  }

  private decay(min: number, k: number) {
    const n = this.s.needs;
    const run = this.engine.move.run && Math.hypot(this.engine.move.x, this.engine.move.y) > 0.1 ? 1.6 : 1;
    n.hunger = clamp(n.hunger - min * 0.055 * k);
    n.hygiene = clamp(n.hygiene - min * 0.04 * k);
    n.mood = clamp(n.mood - min * (n.hygiene < 20 || n.hunger < 15 ? 0.06 : 0.018) * k);
    n.energy = clamp(n.energy - min * (n.hunger <= 1 ? 0.12 : n.mood < 15 ? 0.06 : 0.036) * run * k);
  }

  private check() {
    const s = this.s;
    if (s.day === LAST_DAY && s.min >= 22.5 * 60 && !s.flags.finale) return void this.night();
    if (s.needs.energy <= 0) return void this.collapse(false);
    if (s.min >= 25 * 60) return void this.collapse(true);
  }

  private async collapse(late: boolean) {
    if (this.busy) return;
    this.busy = true;
    this.freeze();
    this.set({ fade: true, prompt: null });
    await wait(900);
    const s = this.s;
    s.faints++;
    if (s.faints >= 3) {
      this.busy = false;
      return this.ending("burnout");
    }
    const lost = Math.min(s.money, 20);
    s.money -= lost;
    this.nextDay(late ? 8 * 60 : 9.5 * 60, 58);
    s.needs.mood = clamp(s.needs.mood - 15);
    s.needs.hunger = Math.max(35, s.needs.hunger);
    this.engine.warp("town", 38, 5.4, 0);
    this.busy = false;
    await this.card(DAY_NAMES[s.day - 1], late ? "You fell asleep on the harbour wall. Somebody carried you in." : "You wake at the surgery, with a blanket you don't recognise");
    this.toast(`Lost £${lost}. ${3 - s.faints === 1 ? "Your body won't forgive this a third time." : "Eat, and sleep before one in the morning."}`);
    this.save();
    if (s.day === LAST_DAY) this.toast("Lantern Night is tonight");
  }

  private nextDay(min: number, energy: number) {
    const s = this.s;
    s.day = Math.min(LAST_DAY, s.day + 1);
    s.min = min;
    s.needs.energy = energy;
    s.needs.hunger = clamp(s.needs.hunger - 20);
    s.needs.hygiene = clamp(s.needs.hygiene - 12);
    this.lights();
  }

  private async sleep() {
    const s = this.s;
    if (s.day === LAST_DAY) {
      s.min = Math.max(s.min, 18.5 * 60);
      this.need("energy", 40);
      this.lights();
      await this.card("Sunday evening", "You can hear them coming down the hill");
      this.sync();
      return;
    }
    const late = s.min > 23.5 * 60 || s.min < 5 * 60;
    this.busy = true;
    this.set({ fade: true });
    await wait(800);
    this.nextDay(late ? 8.5 * 60 : 7 * 60, s.needs.hunger > 20 ? (late ? 84 : 100) : 70);
    this.need("mood", 8);
    this.engine.warp("home", 497.6, -1.6, 0);
    this.busy = false;
    const left = LAST_DAY - s.day;
    await this.card(DAY_NAMES[s.day - 1], left ? `${left} ${left === 1 ? "day" : "days"} until Lantern Night` : "Lantern Night");
    this.sync();
    this.save();
  }

  /* ------------------------------ story effects -------------------------- */
  rel(id: RelId, n: number) {
    const before = this.s.rel[id];
    this.s.rel[id] = clamp(before + n);
    const who = id === "biscuit" ? "Biscuit" : PEOPLE[id].name.replace("Dr. ", "").split(" ")[0];
    if (Math.abs(n) >= 3) this.toast(n > 0 ? `${who} feels closer to you` : `${who} pulls away`);
    if (before < 40 && this.s.rel[id] >= 40 && id !== "vivian") this.toast(`${who} is on your side now`);
  }
  flag(k: string, v = 1) {
    this.s.flags[k] = v;
  }
  money(n: number) {
    this.s.money = Math.max(0, Math.round(this.s.money + n));
    this.toast(`${n > 0 ? "+" : "−"}£${Math.abs(Math.round(n))}`);
  }
  need(k: Need, n: number) {
    this.s.needs[k] = clamp(this.s.needs[k] + n);
  }
  skill(k: Skill, n: number) {
    const b = Math.floor(this.s.skills[k]);
    this.s.skills[k] = Math.min(5, this.s.skills[k] + n);
    if (Math.floor(this.s.skills[k]) > b) this.toast(`${k === "craft" ? "Craft" : k === "charm" ? "Charm" : "Sea sense"} is now ${Math.floor(this.s.skills[k])}`);
  }
  item(k: "groceries" | "fish" | "pastry", n: number) {
    this.s.items[k] = Math.max(0, this.s.items[k] + n);
  }
  pass(min: number) {
    this.s.min += min;
    this.decay(min, 0.6);
    this.lights();
  }
  toast(t: string) {
    const id = ++this.ids;
    this.set({ toasts: [...this.ui.toasts.slice(-3), { id, t }] });
    setTimeout(() => this.set({ toasts: this.ui.toasts.filter((x) => x.id !== id) }), 4200);
  }
  letter(id: LetterId) {
    this.flag(id);
    if (id === "letter1") this.flag("biscuit");
    this.set({ letter: id });
    this.engine.sound.good();
    this.freeze();
  }
  closeLetter = () => {
    this.set({ letter: null });
    this.freeze();
    if (this.lines.length || this.choices) this.advance();
    else this.sync();
  };
  openLetter = (id: LetterId) => this.set({ letter: id, journal: false });

  job(kind: "cafe" | "joinery" | "surgery") {
    const s = this.s;
    const today = "work" + s.day + (kind === "cafe" ? "c" : kind === "joinery" ? "j" : "s");
    this.flag(today);
    const pay = async (k: number) => {
      const hard = s.needs.mood < 20 ? 1.25 : 1;
      this.busy = true;
      this.freeze();
      this.set({ fade: true });
      await wait(700);
      if (kind === "cafe") {
        this.pass(240);
        this.need("energy", -24 * hard);
        this.money(70 + Math.round(k * (10 + s.skills.charm * 5)));
        this.rel("nora", 2 + Math.round(k * 4));
        this.skill("charm", 0.5 + k * 0.4);
        this.need("hunger", 14);
      } else if (kind === "joinery") {
        this.pass(240);
        this.need("energy", -30 * hard);
        this.need("hygiene", -18);
        this.money(80 + Math.round(k * (6 + s.skills.craft * 4)));
        this.rel("marcus", 3 + Math.round(k * 4));
        this.skill("craft", 0.65 + k * 0.45);
      } else {
        this.pass(120);
        this.need("energy", -13 * hard);
        this.money(40 + Math.round(s.skills.charm * 3));
        this.rel("amara", 6);
        this.rel((["walt", "eli", "nora", "marcus"] as const)[s.day % 4], 3);
        this.skill("charm", 0.4);
      }
      await wait(500);
      this.busy = false;
      this.set({ fade: false });
      this.freeze();
      this.sync();
      this.save();
      this.check();
    };
    this.afterTalk = () => {
      if (kind === "surgery") {
        void pay(1);
        return;
      }
      this.mini(
        kind === "cafe"
          ? { kind, title: "Pour to the line", hint: "Stop the pour inside the band.", rounds: 4, width: 0.15 + s.skills.charm * 0.018, speed: 0.75 }
          : { kind, title: "Strike true", hint: "Bring the mallet down inside the band.", rounds: 4, width: 0.14 + s.skills.craft * 0.018, speed: 0.95 },
        pay,
      );
    };
  }

  private mini(m: MiniGame, done: (score: number) => void) {
    this.afterMini = done;
    this.set({ mini: m });
    this.freeze();
  }
  finishMini = (score: number) => {
    const f = this.afterMini;
    this.afterMini = null;
    this.set({ mini: null });
    this.freeze();
    f?.(score);
  };
  hit = (ok: boolean) => (ok ? this.engine.sound.good() : this.engine.sound.bad());

  /* -------------------------------- dialogue ----------------------------- */
  private play(lines: Line[], npc: NpcId | null = null) {
    this.lines = [...lines];
    this.choices = null;
    this.npc = npc;
    this.engine.talk(npc);
    this.advance();
  }

  private fill = (t: string) => t.replaceAll("{name}", this.s.name);

  advance = (): void => {
    if (this.choices || this.ui.letter) return;
    const l = this.lines.shift();
    if (!l) return this.endTalk();
    if ("do" in l) {
      l.do(this);
      if (this.over || this.ui.letter) return void this.set({ dialog: null });
      return this.advance();
    }
    if ("choice" in l) {
      const vis = l.choice.filter((c) => !c.if || c.if(this.s));
      this.choices = vis;
      const d = this.ui.dialog;
      this.engine.hush();
      this.set({
        dialog: {
          who: d?.who ?? "",
          role: d?.role ?? "",
          text: d?.text ?? "",
          key: d?.key ?? 0,
          choices: vis.map((c, i) => ({ label: this.fill(c.t), locked: c.ok && !c.ok(this.s) ? (c.lock ?? "Unavailable") : null, i })),
        },
      });
      this.freeze();
      return;
    }
    const [who, text] = l;
    const person = PEOPLE[who as NpcId];
    this.engine.speak(who);
    this.set({ dialog: { who: person?.name ?? (who === "me" ? this.s.name : ""), role: person?.role ?? "", text: this.fill(text), choices: null, key: ++this.ids }, prompt: null });
    this.freeze();
    // go straight on to the choices when they follow
    const next = this.lines[0];
    if (next && "choice" in next) this.advance();
  };

  choose = (i: number) => {
    const c = this.choices?.[i];
    if (!c || (c.ok && !c.ok(this.s))) return;
    this.choices = null;
    this.engine.sound.tick();
    const then = typeof c.then === "function" ? c.then(this.s) : c.then;
    if (then) this.lines.unshift(...then);
    c.fx?.(this);
    if (this.over) return;
    this.sync();
    if (this.ui.letter) return void this.set({ dialog: null });
    this.advance();
  };

  private endTalk() {
    this.engine.talk(null);
    this.engine.hush();
    this.npc = null;
    this.set({ dialog: null });
    this.freeze();
    this.sync();
    const f = this.afterTalk;
    this.afterTalk = null;
    if (f) f();
    else {
      this.save();
      this.check();
    }
  }

  private menu(text: string, choice: Choice[]) {
    this.play([["", text], { choice: [...choice, { t: "Leave it" }] }]);
  }

  /* ---------------------------------- goals ------------------------------ */
  private goal() {
    const all = objectives(this.s).filter((o) => !o.done);
    // debts and dates are standing reminders; story leads take the arrow first
    const story = all.filter((o) => o.id !== "debt");
    if (this.s.day === LAST_DAY && this.s.min >= 18 * 60) return all.find((o) => o.id === "night") ?? null;
    return story.find((o) => o.id !== "night") ?? all[0] ?? null;
  }
  private where(o: Objective | null): { x: number; z: number; zone: Zone } | null {
    if (!o) return null;
    if (o.at) return { zone: o.at[0], x: o.at[1], z: o.at[2] };
    if (o.npc) {
      const p = npcSpot(o.npc, this.s);
      if (!p) return null;
      return { zone: p.zone, x: p.x, z: p.zone === "cafe" ? p.z + 1.7 : p.z };
    }
    return null;
  }

  /* ------------------------------ things to do --------------------------- */
  private spots(): Interactable[] {
    const s = this.s,
      f = s.flags,
      h = s.min / 60;
    const L: Interactable[] = [];
    const add = (id: string, label: string, zone: Zone, x: number, z: number, r = 1.4) => L.push({ id, label, zone, x, z, r });
    for (const id of Object.keys(PEOPLE) as NpcId[]) {
      const p = this.engine.npcs[id];
      if (p.group.visible && p.zone === s.zone) add("npc_" + id, `Talk to ${PEOPLE[id].name.replace("Dr. ", "").split(" ")[0]}`, s.zone, p.group.position.x, p.group.position.z, s.zone === "cafe" ? 2.4 : 1.9);
    }
    const d = this.engine.dog.group;
    if (d.visible && f.metWalt) add("dog", "Pet Biscuit", s.zone, d.position.x, d.position.z, 1.1);
    if (s.zone === "town") {
      add("home", f.metWalt ? "Go inside" : "Locked. Walt has the key", "town", -46, 0.8);
      add("cafe", h >= 7 && h < 17 ? "Enter the café" : "The café is shut", "town", 0, 4.2);
      add("stores", h >= 8 && h < 19 ? "Quay Stores" : "Quay Stores is shut", "town", 18.4, 4.2);
      add("office", "Harbour office", "town", 17.5, 18.2);
      add("tower", f.key ? "Climb the lighthouse" : "Lighthouse door", "town", 80, 34.4, 1.5);
      add("fish", "Fish off the end of the pier", "town", 9, 71, 2);
      add("bus", "Bus timetable", "town", 53, 15.7, 1.3);
      add("comb", "Search the tideline", "town", -58, 36, 3);
      add("swim", "Swim", "town", -47, 40, 2.4);
      add("board", "Read the hoarding", "town", 67.5, 25.6, 1.8);
      for (const x of [-24, -11, 24, 37]) add("bench" + x, "Sit and look at the water", "town", x, 20.7, 1.2);
      if (s.day === LAST_DAY && h >= 18.5) add("night", "Join them at the head of the pier", "town", 9, 19.6, 2.6);
    } else if (s.zone === "home") {
      add("out", "Go outside", "home", 500, 4);
      add("table", f.letter1 ? "Mum's letter" : "Read the letter on the table", "home", 502.7, 1.3, 1.6);
      add("bed", s.day === LAST_DAY ? "Rest until evening" : "Sleep", "home", 496.8, -2.4, 1.7);
      add("shower", "Take a shower", "home", 503.4, -2.7);
      add("stove", "Cook", "home", 504.9, -1.2, 1.3);
      add("desk", "Desk", "home", 495.7, 1.8, 1.4);
      add("sofa", "Sofa", "home", 498.6, 2.4, 1.3);
      add("shelf", "Bookshelf", "home", 500.9, -3.3, 1.2);
      add("bowl", "Fill Biscuit's bowl", "home", 501.6, 3.6, 0.9);
    } else if (s.zone === "cafe") add("out", "Go outside", "cafe", 600, 4.3);
    else {
      add("down", "Go down", "lamp", 77.75, 37.5, 1.3);
      add("log", "The watch log", "lamp", 80, 35.2, 1.3);
      add("lens", f.lampFixed ? "The light" : "Work on the light", "lamp", 82.3, 37.5, 1.3);
    }
    return L;
  }

  private async go(zone: Zone, x: number, z: number, yaw: number) {
    this.busy = true;
    this.freeze();
    this.engine.sound.door();
    this.set({ fade: true, prompt: null });
    await wait(420);
    this.engine.warp(zone, x, z, yaw);
    this.sync();
    await wait(160);
    this.set({ fade: false });
    this.busy = false;
    this.freeze();
    this.save();
  }

  private async skip(min: number, f: () => void) {
    this.busy = true;
    this.freeze();
    this.set({ fade: true });
    await wait(550);
    this.pass(min);
    f();
    await wait(250);
    this.busy = false;
    this.set({ fade: false });
    this.freeze();
    this.sync();
    this.check();
  }
  private later(min: number, f: () => void): Fx {
    return () => (this.afterTalk = () => void this.skip(min, f));
  }

  interact = () => {
    const n = this.near;
    if (!n || this.engine.frozen) return;
    const s = this.s,
      f = s.flags,
      h = s.min / 60;
    this.engine.sound.tick();
    if (n.id.startsWith("npc_")) {
      const id = n.id.slice(4) as NpcId;
      return this.play(talkTo(id, s).lines, id);
    }
    if (n.id.startsWith("bench")) {
      this.engine.sound.good();
      return void this.skip(30, () => (this.need("mood", 9), this.need("energy", 5), this.toast("You let half an hour go by")));
    }
    switch (n.id) {
      case "dog":
        this.engine.dog.happy = 3;
        this.need("mood", f["pet" + s.day] ? 1 : 8);
        if (!f["pet" + s.day]) this.rel("biscuit", 6);
        this.flag("pet" + s.day);
        this.sync();
        return;
      case "home":
        if (f.metWalt) void this.go("home", 500, 2.5, Math.PI);
        return;
      case "cafe":
        if (h >= 7 && h < 17) void this.go("cafe", 600.6, 2.4, Math.PI);
        return;
      case "out":
        return void this.go("town", s.zone === "home" ? -46 : 0, s.zone === "home" ? 1.4 : 4.7, 0);
      case "tower":
        if (f.key) return void this.go("lamp", 78, 36.4, -0.5);
        return this.play([["", "The door is painted shut at the edges. Somebody has padlocked it, and then, by the look of it, tried not to think about it."]]);
      case "down":
        return void this.go("town", 80, 34, Math.PI);
      case "log":
        if (f.logbook) return this.openLetter("logbook"), this.freeze();
        return this.letter("logbook");
      case "lens":
        return this.lamp();
      case "table":
        if (f.letter1) return this.openLetter("letter1"), this.freeze();
        return this.letter("letter1");
      case "bed":
        return this.menu(s.day === LAST_DAY ? "It's Sunday. You could lie down until they start coming down the hill." : h < 17 ? "The day isn't done with you yet." : "Clean sheets. Somebody must have changed them.", [
          { t: s.day === LAST_DAY ? "Rest until evening" : "Sleep until morning", fx: () => (this.afterTalk = () => void this.sleep()) },
          { t: "Nap for an hour", if: () => s.day < LAST_DAY, fx: this.later(60, () => this.need("energy", 16)) },
        ]);
      case "shower":
        return void this.skip(20, () => (this.need("hygiene", 100), this.need("mood", 5), this.toast("The hot tap still sticks")));
      case "stove":
        return this.menu(`Groceries: ${s.items.groceries}. Fish: ${s.items.fish}.`, [
          { t: "Soup and toast", lock: "No groceries. Quay Stores is open 08:00–19:00", ok: () => s.items.groceries > 0, fx: this.later(35, () => (this.item("groceries", -1), this.need("hunger", 55), this.need("mood", 4))) },
          { t: "Pan-fried fish with butter", if: () => s.items.fish > 0, fx: this.later(40, () => (this.item("fish", -1), this.need("hunger", 62), this.need("mood", 9), this.rel("biscuit", 3))) },
          { t: "Just tea", fx: this.later(10, () => (this.need("mood", 4), this.need("energy", 4))) },
        ]);
      case "desk":
        return this.menu("Mum's desk. The bill, the tape player, a photograph of two kids and a boat.", [
          { t: `Pay the loan (£${DEBT})`, if: () => f.letter1 && !f.debtPaid, lock: `You have £${s.money}`, ok: () => s.money >= DEBT, fx: () => (this.money(-DEBT), this.flag("debtPaid"), this.need("mood", 20)), then: [["", "You write the cheque in one go, without lifting the pen. The house creaks, the way it does. It's your creak now."]] },
          { t: "Play Danny's tape", if: () => f.hasTape, fx: (g) => (g.letter("tape"), !f.heard && (this.flag("heard"), g.need("mood", 12))) },
          { t: "Study a sea chart (1½ h)", if: () => !f["study" + s.day], fx: this.later(90, () => (this.flag("study" + s.day), this.skill("sea", 0.7), this.need("energy", -5))) },
          { t: "Read Marcus's joinery manual (1½ h)", if: () => f.metMarcus && !f["study" + s.day], fx: this.later(90, () => (this.flag("study" + s.day), this.skill("craft", 0.6), this.need("energy", -5))) },
        ]);
      case "sofa":
        return void this.skip(60, () => (this.need("mood", 10), this.need("energy", 8), this.toast("Something with a detective in it. You didn't follow the plot.")));
      case "shelf":
        return void this.skip(45, () => (this.need("mood", 7), this.toast(["Her pencil notes are in all the margins. She disagreed with everyone.", "A pressed sea-pink falls out at page ninety.", "You read the last chapter first, like she did."][s.day % 3])));
      case "bowl":
        if (f["fed" + s.day]) return void this.toast("He's already eaten. He denies it.");
        this.flag("fed" + s.day);
        this.engine.dog.happy = 5;
        this.rel("biscuit", 8);
        return this.sync();
      case "stores":
        if (h < 8 || h >= 19) return;
        return this.menu("Mind the step. Tins on the left, bait on the right, gossip at the till.", [
          { t: "Groceries for one meal (£6)", lock: "Not enough money", ok: () => s.money >= 6, fx: () => (this.money(-6), this.item("groceries", 1)) },
          { t: "Groceries for three meals (£16)", lock: "Not enough money", ok: () => s.money >= 16, fx: () => (this.money(-16), this.item("groceries", 3)) },
          { t: "Cheese roll, eaten on the spot (£4)", lock: "Not enough money", ok: () => s.money >= 4, fx: () => (this.money(-4), this.need("hunger", 26)) },
        ]);
      case "office":
        return this.office();
      case "fish":
        return this.fish();
      case "bus":
        return this.menu(s.day < 2 ? "Saltmere to the city. Last bus 21:40. You only just got here." : "Last bus 21:40. It's never full.", [
          {
            t: "Leave Saltmere",
            if: () => s.day >= 2,
            then: [
              ["", "If you get on, that's the end of the week. Whatever you haven't done stays undone."],
              { choice: [{ t: "Get on the bus", fx: (g) => g.ending("bus") }, { t: "Not yet" }] },
            ],
          },
        ]);
      case "comb": {
        if (f["comb" + s.day]) return void this.toast("The tide hasn't brought anything new");
        this.flag("comb" + s.day);
        const got = 4 + Math.round(Math.random() * 6 + s.skills.sea * 3);
        return void this.skip(40, () => (this.money(got), this.need("mood", 6), this.need("energy", -4), this.toast(["Sea glass, and a coin older than the harbour", "A brass cleat, worth something to somebody", "Three good floats and one bad one"][s.day % 3])));
      }
      case "swim":
        return void this.skip(30, () => (this.need("mood", 16), this.need("hygiene", 14), this.need("energy", -12), this.skill("sea", 0.2), this.toast("It's so cold that you laugh out loud")));
      case "board":
        return this.play([["", "“Saltmere Marina Residences.” In the artist's impression the sun is setting in the north, and there's no lighthouse. Someone has drawn it back in, in biro. The handwriting on the label is ten years old at most."]]);
      case "night":
        return void this.night();
    }
  };

  private office() {
    const s = this.s,
      f = s.flags,
      h = s.min / 60;
    if (f.ledger) return this.openLetter("ledger"), this.freeze();
    if (h >= 7 && h < 18) return this.play([["walt", "Can I help you? No? Then mind the rope."]]);
    if (!f.logbook) return this.play([["", "Dark. Through the glass there's a kettle, a barometer, and forty years of green ledgers, all with their spines facing out."]]);
    this.menu("Dark. The door's on the latch. It's always been on the latch. The ledger for that autumn is on the third shelf.", [
      { t: "Go in and read it", fx: (g) => g.letter("ledger") },
    ]);
  }

  private fish() {
    const s = this.s;
    if (s.needs.energy < 8) return this.toast("You're too tired to hold the rod");
    this.mini({ kind: "fishing", title: "Wait for the bite", hint: "Strike when the line is inside the band.", rounds: 3, width: 0.13 + s.skills.sea * 0.025, speed: 1.05 }, (k) => {
      void this.skip(60, () => {
        const n = Math.round(k * 3);
        this.item("fish", n);
        this.need("energy", -7);
        this.need("mood", 5);
        this.skill("sea", 0.25 + n * 0.12);
        this.toast(n ? `${n} ${n === 1 ? "mackerel" : "mackerel, still silver"}. Nora buys them at £14 each.` : "Nothing but weed, and an hour of quiet");
      });
    });
  }

  private lamp() {
    const s = this.s,
      f = s.flags;
    if (f.lampFixed) return this.play([["", "The new relay sits there looking like nothing much. Everything's ready. It ought to wait for Lantern Night."]]);
    if (!f.logbook) return this.play([["", "Eleven years of salt and dead flies. The great lens is grey as a cataract. There's a book lying open on the sill."]]);
    if (!f.lensClean)
      return this.menu("Two hundred and eight prisms. Each one lifts out, if you know the knack.", [
        {
          t: "Clean the lens (3 h)",
          lock: s.skills.craft < 1 ? "Needs Craft 1. Work with Marcus, or read his manual" : "You're too tired",
          ok: () => s.skills.craft >= 1 && s.needs.energy >= 22,
          fx: this.later(180, () => (this.flag("lensClean"), this.need("energy", -20), this.need("mood", 15), this.need("hygiene", -20), this.skill("craft", 0.4), this.toast("The lens is clean. It throws rainbows all over the floor."))),
        },
      ]);
    if (!f.relay) return this.play([["", "The old relay comes away in your hand, black on one side. So this is what it was. It's the size of a matchbox."]]);
    this.menu("The new relay, and a diagram in your mother's handwriting. She'd drawn it out for somebody. She'd labelled every wire.", [
      {
        t: "Fit the relay (3 h)",
        lock: s.skills.craft < 3 ? `Needs Craft 3. You have ${Math.floor(s.skills.craft)}` : "Marcus said not to fit it tired",
        ok: () => s.skills.craft >= 3 && s.needs.energy >= 24,
        fx: () =>
          (this.afterTalk = () =>
            this.mini({ kind: "relay", title: "Steady hands", hint: "Seat each wire inside the band. Two of three will hold.", rounds: 3, width: 0.13 + s.skills.craft * 0.02, speed: 0.8 }, (k) => {
              const ok = k > 0.6;
              void this.skip(ok ? 180 : 60, () => {
                this.need("energy", ok ? -20 : -8);
                if (ok) {
                  this.flag("lampFixed");
                  this.need("mood", 25);
                  this.rel("eli", 10);
                  this.toast("It clicks. It holds. The light is ready.");
                } else this.toast("It arced and tripped. Nothing's broken. Try again.");
              });
            })),
      },
    ]);
  }

  private async night() {
    if (this.busy) return;
    const s = this.s;
    s.flags.finale = 1;
    if (s.zone !== "town" || Math.hypot(s.pos[0] - 9, s.pos[1] - 19.6) > 6) {
      await this.go("town", 9, 18.6, 0);
    }
    s.min = Math.max(s.min, 20.2 * 60);
    this.lights();
    this.play(finale(s));
  }

  /* -------------------------------- endings ------------------------------ */
  ending(id: EndingId) {
    if (this.over) return;
    this.over = true;
    this.lines = [];
    this.choices = null;
    const s = this.s;
    void (async () => {
      this.set({ fade: true, dialog: null, prompt: null, marker: null, goal: null });
      await wait(1100);
      const e = ENDINGS[id];
      this.engine.talk(null);
      this.engine.begin(s);
      for (const p of Object.values(this.engine.players)) p.group.visible = false;
      s.day = id === "sold" || id === "bus" || id === "burnout" || id === "ordinary" || id === "adrift" ? Math.min(6, s.day) : 7;
      s.min = e.hour * 60;
      this.engine.setLight(!!e.lit);
      this.engine.setFestival(["safeharbour", "keeper", "hat", "onenight", "justice"].includes(id));
      this.engine.cine(VIEWS[e.view]);
      this.set({ screen: "ending", s: null, fade: false, ending: { id, lines: epilogue(id, s), stats: null } });
      this.engine.sound.good();
      const local = recordLocalEnding(id);
      this.set({ stats: local, save: null, ending: this.ui.ending && { ...this.ui.ending, stats: local } });
      try {
        const r = await fetch("/api/endings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ player: this.playerId, ending: id, day: s.day, money: s.money }) });
        if (r.ok) {
          const stats = (await r.json()) as Stats;
          this.set({ stats, ending: this.ui.ending && { ...this.ui.ending, stats } });
        }
      } catch {
        /* the ending still counts locally */
      }
    })();
  }

  /* --------------------------------- input ------------------------------- */
  steer = (x: number, y: number, run: boolean) => {
    if (this.engine) this.engine.move = { x, y, run };
  };
  look = (dx: number, dy: number) => {
    const e = this.engine;
    if (!e) return;
    e.yaw -= dx * 0.0052;
    e.pitch = Math.min(1.15, Math.max(-0.28, e.pitch + dy * 0.0038));
  };
  zoomBy = (d: number) => {
    if (this.engine) this.engine.zoom = Math.min(7, Math.max(1.6, this.engine.zoom + d * 0.004));
  };

  /* --------------------------------- panels ------------------------------ */
  toggleJournal = () => {
    if (this.ui.screen !== "play" || this.ui.dialog || this.ui.mini || this.ui.letter || this.busy) return;
    this.sync();
    this.set({ journal: !this.ui.journal, paused: false });
    this.freeze();
  };
  togglePause = () => {
    if (this.ui.screen !== "play") return;
    if (this.ui.letter) return this.closeLetter();
    if (this.ui.journal) return this.toggleJournal();
    if (this.ui.dialog || this.ui.mini || this.busy) return;
    this.set({ paused: !this.ui.paused });
    this.freeze();
    if (this.ui.paused) this.save();
  };
  toggleMute = () => {
    const m = !this.ui.muted;
    this.engine.sound.mute(m);
    localStorage.setItem("saltmere-muted", m ? "1" : "0");
    this.set({ muted: m });
  };
}

export { LETTERS };

/* -------------------------------- cameras -------------------------------- */
const T = LIGHT.top;
const TITLE_SHOTS: Shot[] = [
  { a: [38, 5.5, 58], b: [27, 4.6, 54], look: [0, 4.5, 4], look2: [-2, 4.5, 4], dur: 26 },
  { a: [30, 2.6, 21], b: [22, 2.4, 20.5], look: [-6, 2.8, 5], dur: 20 },
  { a: [50, 7, 48], b: [58, 9, 54], look: [80, 10, 36], dur: 22 },
];
const VIEWS: Record<"lamp" | "front" | "pier" | "bus" | "beach" | "home", Shot[]> = {
  lamp: [
    { a: [44, 6, 62], b: [38, 7, 66], look: [80, T - 2, 37], look2: [84, T - 2, 40], dur: 24 },
    { a: [18, 3.2, 27.5], b: [16, 3.4, 29], look: [80, T - 4, 37], dur: 22 },
  ],
  front: [
    { a: [15, 2.4, 15.5], b: [11, 2.2, 13.5], look: [0, 2.7, 3], dur: 22 },
    { a: [22, 4, 38], b: [14, 4.5, 42], look: [0, 4, 6], dur: 22 },
  ],
  pier: [
    { a: [9, 1.8, 30], b: [9, 1.9, 44], look: [9, 1.5, 74], dur: 26 },
    { a: [26, 3, 66], b: [22, 3.4, 60], look: [9, 1.6, 50], dur: 22 },
  ],
  bus: [
    { a: [47, 1.9, 11], b: [36, 2.2, 11], look: [0, 3.5, 12], dur: 24 },
    { a: [60, 5, 17], b: [54, 5.5, 20], look: [0, 3, 14], dur: 22 },
  ],
  beach: [
    { a: [-62, 1.4, 34], b: [-54, 1.5, 33], look: [10, 5, 30], look2: [80, 13, 37], dur: 26 },
    { a: [-48, 2.4, 46], b: [-44, 2.6, 50], look: [80, 9, 37], dur: 22 },
  ],
  home: [
    { a: [-40, 1.9, 9], b: [-43, 1.8, 7.5], look: [-47, 1.9, 0], dur: 22 },
    { a: [-56, 5, 16], b: [-52, 5.4, 18], look: [-40, 3.5, 0], dur: 22 },
  ],
};
