/** Everything you hear is synthesised: surf, gulls, footsteps, and a slow piano. */
export class Sound {
  private ctx?: AudioContext;
  private master!: GainNode;
  private sea!: GainNode;
  private room!: BiquadFilterNode;
  private verb!: ConvolverNode;
  private nextNote = 0;
  private step = 0;
  private nextGull = 6;
  muted = false;
  /** 0 calm, 1 aching */
  mood = 0;

  start() {
    if (this.ctx) return void this.ctx.resume();
    const C = window.AudioContext;
    if (!C) return;
    const c = (this.ctx = new C());
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.75;
    this.master.connect(c.destination);
    this.verb = c.createConvolver();
    const ir = c.createBuffer(2, c.sampleRate * 3.2, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.8);
    }
    this.verb.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.5;
    this.verb.connect(wet).connect(this.master);

    const n = c.createBuffer(1, c.sampleRate * 6, c.sampleRate);
    const d = n.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) d[i] = (b = b * 0.985 + (Math.random() * 2 - 1) * 0.06) * 3;
    this.room = c.createBiquadFilter();
    this.room.type = "lowpass";
    this.room.frequency.value = 1600;
    this.sea = c.createGain();
    this.sea.gain.value = 0.2;
    for (const [rate, lfo] of [
      [1, 0.09],
      [1.4, 0.067],
    ]) {
      const s = c.createBufferSource();
      s.buffer = n;
      s.loop = true;
      s.playbackRate.value = rate;
      const g = c.createGain();
      g.gain.value = 0.55;
      const o = c.createOscillator();
      o.frequency.value = lfo;
      const og = c.createGain();
      og.gain.value = 0.4;
      o.connect(og).connect(g.gain);
      o.start();
      s.connect(g).connect(this.room);
      s.start();
    }
    this.room.connect(this.sea).connect(this.master);
    this.nextNote = c.currentTime + 1;
  }

  mute(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.75, this.ctx.currentTime, 0.1);
  }

  private tone(f: number, at: number, len: number, vol: number) {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    for (const [m, v] of [
      [1, 1],
      [2.001, 0.32],
      [3.003, 0.1],
      [4.01, 0.04],
    ]) {
      const o = c.createOscillator();
      o.frequency.value = f * m;
      const k = c.createGain();
      k.gain.value = v;
      o.connect(k).connect(g);
      o.start(at);
      o.stop(at + len);
    }
    g.connect(this.verb);
    g.connect(this.master);
  }

  update(dt: number, o: { indoors: boolean; nearSea: number; night: boolean; playing: boolean }) {
    const c = this.ctx;
    if (!c || c.state !== "running") return;
    this.sea.gain.setTargetAtTime(o.indoors ? 0.05 : 0.1 + o.nearSea * 0.22, c.currentTime, 0.5);
    this.room.frequency.setTargetAtTime(o.indoors ? 350 : 1700, c.currentTime, 0.4);
    this.nextGull -= dt;
    if (this.nextGull < 0) {
      this.nextGull = 7 + Math.random() * 18;
      if (!o.indoors && !o.night) this.gull();
    }
    // I – vi – IV – V in D, with gaps you could walk through
    const chords = [
      [146.8, 220, 370, 440],
      [123.5, 185, 293.7, 440],
      [98, 196, 293.7, 493.9],
      [110, 220, 329.6, 554.4],
      [98, 185, 293.7, 440],
      [123.5, 220, 293.7, 370],
    ];
    if (c.currentTime > this.nextNote - 0.2) {
      const ch = chords[Math.floor(this.step / 6) % chords.length];
      const i = this.step % 6;
      const at = Math.max(c.currentTime + 0.02, this.nextNote);
      if (i === 0) this.tone(ch[0], at, 6, 0.09);
      if (i === 1 || Math.random() < 0.55) this.tone(ch[1 + ((i + Math.floor(Math.random() * 2)) % 3)] * (Math.random() < 0.18 ? 2 : 1), at + 0.02, 4.2, 0.035 + Math.random() * 0.025);
      this.step++;
      this.nextNote = at + (o.night ? 0.95 : 0.78) + Math.random() * 0.06 + (this.step % 36 === 0 ? 7 : 0);
    }
  }

  private gull() {
    const c = this.ctx!;
    const n = 2 + Math.floor(Math.random() * 3);
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.verb);
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * 0.34;
      const o = c.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(950, t);
      o.frequency.linearRampToValueAtTime(1500, t + 0.07);
      o.frequency.exponentialRampToValueAtTime(820, t + 0.28);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.035, t + 0.05);
      g.gain.linearRampToValueAtTime(0, t + 0.3);
      o.connect(g).connect(pan);
      o.start(t);
      o.stop(t + 0.32);
    }
  }

  private noise(f: number, len: number, vol: number, q = 1) {
    const c = this.ctx;
    if (!c) return;
    const b = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const s = c.createBufferSource();
    s.buffer = b;
    const fl = c.createBiquadFilter();
    fl.type = "bandpass";
    fl.frequency.value = f;
    fl.Q.value = q;
    const g = c.createGain();
    g.gain.value = vol;
    s.connect(fl).connect(g).connect(this.master);
    s.start();
  }
  foot(surface: "wood" | "stone" | "soft") {
    this.noise(surface === "wood" ? 260 : surface === "stone" ? 900 : 1500, surface === "soft" ? 0.12 : 0.07, surface === "soft" ? 0.1 : 0.22, surface === "wood" ? 3 : 1);
  }
  tick() {
    if (this.ctx) this.tone(660, this.ctx.currentTime, 0.25, 0.03);
  }
  good() {
    if (this.ctx) [587, 740, 880].forEach((f, i) => this.tone(f, this.ctx!.currentTime + i * 0.09, 1.4, 0.05));
  }
  bad() {
    if (this.ctx) this.tone(155, this.ctx.currentTime, 0.7, 0.07);
  }
  door() {
    this.noise(180, 0.22, 0.7, 2);
  }
}
