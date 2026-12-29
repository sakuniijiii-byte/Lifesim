/**
 * Procedural stand-ins for scanned textures that are not on disk.
 *
 * The shipped repository does not carry the Poly Haven scans, skies and photographs
 * the world was built with. Rather than render a black town, every missing image is
 * replaced by a tileable, hand-made surface in the same family: bricks stay bricks,
 * slates stay slates. Everything here is plain pixel maths so it can be unit tested
 * without a browser; `toCanvas` is the only DOM touch.
 */

export interface Pix {
  w: number;
  h: number;
  /** RGBA, row-major, top row first. */
  data: Uint8ClampedArray<ArrayBuffer>;
}

type RGB = [number, number, number];
const hex = (c: number): RGB => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => t * t * (3 - 2 * t);
const hash2 = (x: number, y: number, seed: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Periodic value noise: n×n pixels over cx×cy cells, so the result tiles seamlessly. */
export function tileNoise(n: number, cx: number, cy: number, seed: number): Float32Array {
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * cy,
      yi = Math.floor(fy),
      v = smooth(fy - yi);
    const y0 = yi % cy,
      y1 = (yi + 1) % cy;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * cx,
        xi = Math.floor(fx),
        u = smooth(fx - xi);
      const x0 = xi % cx,
        x1 = (xi + 1) % cx;
      const a = hash2(x0, y0, seed),
        b = hash2(x1, y0, seed),
        c = hash2(x0, y1, seed),
        d = hash2(x1, y1, seed);
      out[y * n + x] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
  }
  return out;
}

/** Several octaves of tileable noise, normalised to 0..1. `aniso` < 1 stretches the grain along x. */
export function fbm(n: number, seed: number, base = 4, octaves = 4, aniso = 1): Float32Array {
  const out = new Float32Array(n * n);
  let amp = 1,
    total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = base << o;
    const layer = tileNoise(n, Math.max(1, Math.round(cells * aniso)), cells, seed + o * 17);
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/* ------------------------------- surfaces -------------------------------- */

interface Surface {
  n: number;
  rgb: Float32Array;
  /** 0 = deep groove, 1 = proud face. Drives the normal and roughness maps. */
  h: Float32Array;
}

const N = 256;

/** Colour and relief for a scan we do not have, chosen by its Poly Haven name. */
function surface(name: string): Surface {
  const n = N;
  const rgb = new Float32Array(n * n * 3);
  const h = new Float32Array(n * n);
  const grain = fbm(n, 1, 4, 4);
  const fine = tileNoise(n, 64, 64, 9);
  const put = (i: number, c: RGB, k: number, hh: number) => {
    rgb[i * 3] = clamp01(c[0] * k);
    rgb[i * 3 + 1] = clamp01(c[1] * k);
    rgb[i * 3 + 2] = clamp01(c[2] * k);
    h[i] = clamp01(hh);
  };
  const each = (f: (x: number, y: number, i: number) => void) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f(x, y, y * n + x);
  };

  if (/brick/.test(name)) {
    const dark = name.includes("001");
    const brick = hex(dark ? 0x76473b : 0xad6850),
      mortar = hex(dark ? 0x8c847a : 0xd3cbbd);
    const bh = 16,
      bw = 32,
      m = 2;
    each((x, y, i) => {
      const row = Math.floor(y / bh);
      const xx = (x + (row % 2) * (bw / 2)) % n;
      const col = Math.floor(xx / bw);
      const bx = xx % bw,
        by = y % bh;
      const inBrick = bx >= m && by >= m;
      const tone = 0.82 + hash2(col, row, 3) * 0.3;
      if (inBrick) put(i, brick, tone * (0.9 + grain[i] * 0.2), 0.78 + fine[i] * 0.22);
      else put(i, mortar, 0.9 + fine[i] * 0.2, 0.12 + fine[i] * 0.12);
    });
  } else if (/castle|stone/.test(name)) {
    const stone = hex(0xcac4b8),
      joint = hex(0x9c958a);
    const bh = 32,
      bw = 64,
      m = 3;
    each((x, y, i) => {
      const row = Math.floor(y / bh);
      const xx = (x + (row % 2) * (bw / 2)) % n;
      const col = Math.floor(xx / bw);
      const bx = xx % bw,
        by = y % bh;
      if (bx >= m && by >= m) put(i, stone, (0.8 + hash2(col, row, 5) * 0.28) * (0.9 + grain[i] * 0.2), 0.7 + grain[i] * 0.3);
      else put(i, joint, 0.9 + fine[i] * 0.2, 0.15 + fine[i] * 0.1);
    });
  } else if (/plank|wood/.test(name)) {
    const base = hex(name.startsWith("blue") ? 0x7c9fae : name.startsWith("white") ? 0xe9e5dd : name.startsWith("dark") ? 0x5b4333 : 0xa29383);
    const streak = tileNoise(n, 3, 48, 21);
    const bh = 32,
      m = 2;
    each((x, y, i) => {
      const board = Math.floor(y / bh);
      const by = y % bh;
      const tone = 0.9 + hash2(board, 0, 7) * 0.2;
      const g = 0.85 + streak[i] * 0.3;
      if (by < m) put(i, base, 0.55, 0.2);
      else put(i, base, tone * g, 0.65 + streak[i] * 0.3 + (fine[i] - 0.5) * 0.08);
    });
  } else if (/clay/.test(name)) {
    const clay = hex(0xb46b4c);
    const tw = 32,
      th = 32;
    each((x, y, i) => {
      const row = Math.floor(y / th);
      const xx = (x + (row % 2) * (tw / 2)) % n;
      const u = (xx % tw) / tw,
        v = (y % th) / th;
      const barrel = Math.sin(u * Math.PI);
      const lip = v < 0.1 ? v / 0.1 : 1;
      const tone = 0.85 + hash2(Math.floor(xx / tw), row, 11) * 0.25;
      put(i, clay, tone * (0.75 + barrel * 0.3) * lip * (0.92 + grain[i] * 0.16), barrel * 0.9 * lip);
    });
  } else if (/slate|roof|tile/.test(name)) {
    const slate = hex(name.includes("slates") ? 0x5c5f67 : 0x6e727a);
    const tw = 64,
      th = 32,
      m = 3;
    each((x, y, i) => {
      const row = Math.floor(y / th);
      const xx = (x + (row % 2) * (tw / 2)) % n;
      const col = Math.floor(xx / tw);
      const bx = xx % tw,
        by = y % th;
      const edge = bx < m || by < m;
      const tone = 0.8 + hash2(col, row, 13) * 0.35;
      if (edge) put(i, slate, 0.45, 0.25);
      else put(i, slate, tone * (0.9 + grain[i] * 0.2), 0.75 + grain[i] * 0.25);
    });
  } else if (/asphalt/.test(name)) {
    const tar = hex(0x5d5e61);
    each((x, y, i) => put(i, tar, 0.75 + fine[i] * 0.45 + (grain[i] - 0.5) * 0.15, 0.4 + fine[i] * 0.6));
  } else if (/herringbone/.test(name)) {
    const brick = hex(0xc0aa90),
      joint = hex(0x8f8376);
    const w = 32,
      m = 2;
    each((x, y, i) => {
      const cx = Math.floor(x / w),
        cy = Math.floor(y / w);
      const s = (((cx + cy) % 4) + 4) % 4;
      let ox: number, oy: number, u: number, v: number;
      if (s < 2) {
        ox = cx - s;
        oy = cy;
        u = x / w - ox;
        v = y / w - oy;
      } else {
        ox = cx - 2;
        oy = cy - (s - 2);
        u = y / w - oy;
        v = x / w - ox;
      }
      const mm = m / w;
      const inBrick = u > mm && u < 2 - mm && v > mm && v < 1 - mm;
      const tone = 0.82 + hash2(ox, oy, 17) * 0.3;
      if (inBrick) put(i, brick, tone * (0.92 + grain[i] * 0.16), 0.78 + fine[i] * 0.2);
      else put(i, joint, 0.9 + fine[i] * 0.2, 0.15);
    });
  } else if (/paver/.test(name)) {
    const paver = hex(0xb8b3a9),
      joint = hex(0x8a857c);
    const w = 64,
      m = 3;
    each((x, y, i) => {
      const bx = x % w,
        by = y % w;
      if (bx < m || by < m) put(i, joint, 0.9 + fine[i] * 0.2, 0.15);
      else put(i, paver, (0.85 + hash2(Math.floor(x / w), Math.floor(y / w), 19) * 0.25) * (0.92 + grain[i] * 0.16), 0.75 + grain[i] * 0.25);
    });
  } else if (/sand/.test(name)) {
    const sand = hex(0xdac9a6);
    each((x, y, i) => {
      const ripple = Math.sin((y / n) * Math.PI * 2 * 9 + grain[i] * 4) * 0.5 + 0.5;
      const hh = ripple * 0.5 + fine[i] * 0.3 + grain[i] * 0.2;
      put(i, sand, 0.86 + hh * 0.2, hh);
    });
  } else if (/grass|terrain|rock/.test(name)) {
    const green = hex(name.startsWith("aerial") ? 0x6c7a46 : 0x78875c),
      earth = hex(name.startsWith("aerial") ? 0x7f6b4d : 0x8a8a82);
    const patch = fbm(n, 31, 2, 3);
    each((x, y, i) => {
      const k = smooth(clamp01((patch[i] - 0.35) * 2.2));
      put(i, mix(earth, green, k), 0.8 + fine[i] * 0.35 + (grain[i] - 0.5) * 0.2, 0.3 + grain[i] * 0.5 + fine[i] * 0.2);
    });
  } else if (/concrete/.test(name)) {
    const conc = hex(0x9b9892);
    each((x, y, i) => put(i, conc, 0.88 + grain[i] * 0.2 + (fine[i] - 0.5) * 0.1, 0.5 + grain[i] * 0.3 + fine[i] * 0.2));
  } else {
    // plaster and anything else: a soft, slightly uneven render
    const plaster = hex(name.startsWith("painted") ? 0xe7ddc9 : 0xebe7df);
    each((x, y, i) => put(i, plaster, 0.93 + grain[i] * 0.1 + (fine[i] - 0.5) * 0.04, 0.5 + grain[i] * 0.4 + fine[i] * 0.1));
  }
  return { n, rgb, h };
}

const surfaces = new Map<string, Surface>();
const surfaceFor = (name: string) => {
  let s = surfaces.get(name);
  if (!s) surfaces.set(name, (s = surface(name)));
  return s;
};

function pix(w: number, h: number): Pix {
  return { w, h, data: new Uint8ClampedArray(new ArrayBuffer(w * h * 4)) };
}

function diffuse(S: Surface): Pix {
  const p = pix(S.n, S.n);
  for (let i = 0; i < S.n * S.n; i++) {
    p.data[i * 4] = S.rgb[i * 3] * 255;
    p.data[i * 4 + 1] = S.rgb[i * 3 + 1] * 255;
    p.data[i * 4 + 2] = S.rgb[i * 3 + 2] * 255;
    p.data[i * 4 + 3] = 255;
  }
  return p;
}

/** Tangent-space normals from the height field (OpenGL convention, green up). */
export function normalFromHeight(h: Float32Array, n: number, strength: number): Pix {
  const p = pix(n, n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = (h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)]) * strength;
      const dy = (h[((y + n - 1) % n) * n + x] - h[((y + 1) % n) * n + x]) * strength;
      const len = Math.hypot(dx, dy, 1);
      p.data[i * 4] = (-dx / len) * 127.5 + 127.5;
      p.data[i * 4 + 1] = (-dy / len) * 127.5 + 127.5;
      p.data[i * 4 + 2] = (1 / len) * 127.5 + 127.5;
      p.data[i * 4 + 3] = 255;
    }
  return p;
}

function roughness(S: Surface): Pix {
  const p = pix(S.n, S.n);
  for (let i = 0; i < S.n * S.n; i++) {
    const r = clamp01(0.5 + (1 - S.h[i]) * 0.4) * 255;
    p.data[i * 4] = p.data[i * 4 + 1] = p.data[i * 4 + 2] = r;
    p.data[i * 4 + 3] = 255;
  }
  return p;
}

/* --------------------------------- skies --------------------------------- */

const SKIES: Record<string, { top: number; hor: number; low: number; sun?: [u: number, v: number, size: number, glow: number] }> = {
  day: { top: 0x2d6cb4, hor: 0xd6e5ef, low: 0x7d94a5, sun: [0.6, 0.67, 1, 0xfff1cf] },
  sunset: { top: 0x2b3d72, hor: 0xf3a868, low: 0x4a4557, sun: [0.6, 0.545, 0.9, 0xffb46e] },
  dusk: { top: 0x151c3c, hor: 0x6f5077, low: 0x191a27, sun: [0.6, 0.5, 0.4, 0xd38c72] },
  night: { top: 0x04070f, hor: 0x0c1a2d, low: 0x04060a },
};

/** Equirectangular sky; v = 0.5 is the horizon, matching the sky shader's mapping. */
function sky(kind: string): Pix {
  const w = 1024,
    h = 512;
  const p = pix(w, h);
  const K = SKIES[kind] ?? SKIES.day;
  const top = hex(K.top),
    hor = hex(K.hor),
    low = hex(K.low);
  const sun = K.sun;
  const glow = sun ? hex(sun[3]) : null;
  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1);
    let base: RGB;
    if (v >= 0.5) base = mix(hor, top, Math.pow((v - 0.5) * 2, 0.6));
    else base = mix(hor, low, Math.pow((0.5 - v) * 2, 0.5));
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const u = x / w;
      let c: RGB = [base[0], base[1], base[2]];
      if (sun && glow) {
        let du = u - sun[0];
        if (du > 0.5) du -= 1;
        if (du < -0.5) du += 1;
        const d = Math.hypot(du * 2, v - sun[1]);
        const halo = Math.exp(-d * 9) * 0.55 * sun[2];
        const disc = clamp01((0.014 - d) / 0.004);
        c = [c[0] + glow[0] * halo + disc, c[1] + glow[1] * halo + disc, c[2] + glow[2] * halo + disc];
      }
      if (kind === "night" && v > 0.5) {
        const r = hash2(x, y, 41);
        if (r > 0.9975) {
          const b = 0.45 + hash2(y, x, 43) * 0.55;
          c = [c[0] + b, c[1] + b, c[2] + b];
        }
      }
      p.data[i] = clamp01(c[0]) * 255;
      p.data[i + 1] = clamp01(c[1]) * 255;
      p.data[i + 2] = clamp01(c[2]) * 255;
      p.data[i + 3] = 255;
    }
  }
  return p;
}

function waterNormals(): Pix {
  const n = 256;
  const a = fbm(n, 61, 4, 5),
    b = fbm(n, 67, 6, 4);
  const h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = a[i] * 0.6 + b[i] * 0.4;
  return normalFromHeight(h, n, 1.8);
}

/* -------------------------------- photographs ------------------------------- */

/** Lit interiors seen through glass, and the little framed pictures on the walls. */
function photo(name: string): Pix {
  const w = 256,
    h = 256;
  const p = pix(w, h);
  const noise = tileNoise(w, 16, 16, 71);
  const fill = (x0: number, y0: number, x1: number, y1: number, c: RGB, k = 1) => {
    for (let y = Math.max(0, Math.floor(y0 * h)); y < Math.min(h, Math.floor(y1 * h)); y++)
      for (let x = Math.max(0, Math.floor(x0 * w)); x < Math.min(w, Math.floor(x1 * w)); x++) {
        const i = (y * w + x) * 4;
        p.data[i] = clamp01(c[0] * k) * 255;
        p.data[i + 1] = clamp01(c[1] * k) * 255;
        p.data[i + 2] = clamp01(c[2] * k) * 255;
        p.data[i + 3] = 255;
      }
  };
  const gradient = (y0: number, y1: number, a: RGB, b: RGB) => {
    for (let y = Math.floor(y0 * h); y < Math.floor(y1 * h); y++) {
      const t = (y / h - y0) / (y1 - y0);
      const c = mix(a, b, t);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const k = 0.96 + noise[y * w + x] * 0.08;
        p.data[i] = clamp01(c[0] * k) * 255;
        p.data[i + 1] = clamp01(c[1] * k) * 255;
        p.data[i + 2] = clamp01(c[2] * k) * 255;
        p.data[i + 3] = 255;
      }
    }
  };
  if (name.startsWith("pic_")) {
    gradient(0, 0.55, hex(0x9fc0dc), hex(0xe2ebee));
    gradient(0.55, 1, hex(0x4e7488), hex(0x2f4f5e));
    if (name === "pic_light") {
      fill(0.6, 0.62, 0.9, 0.78, hex(0x3a4a3c));
      fill(0.7, 0.22, 0.76, 0.64, hex(0xf2efe6));
      fill(0.69, 0.18, 0.77, 0.26, hex(0xb8382a));
    } else if (name === "pic_coast") {
      fill(0, 0.8, 1, 1, hex(0xd8c7a2));
      fill(0.1, 0.7, 0.3, 0.82, hex(0x5a5a58));
      fill(0.55, 0.74, 0.7, 0.82, hex(0x6a6760));
    } else if (name === "pic_pier") {
      fill(0.15, 0.58, 0.95, 0.62, hex(0x3b2a1e));
      for (let k = 0; k < 7; k++) fill(0.18 + k * 0.12, 0.62, 0.2 + k * 0.12, 0.8, hex(0x3b2a1e));
      fill(0.3, 0.84, 0.42, 0.9, hex(0xb8463a));
      fill(0.6, 0.86, 0.7, 0.91, hex(0xe8e2d2));
    } else {
      const houses = [0xf3dba0, 0xa9c3cf, 0xf0c3ae, 0xb4c7a6, 0xe9dfc8, 0xc9c9cc];
      houses.forEach((c, k) => {
        fill(k / 6, 0.42, (k + 1) / 6 - 0.01, 0.8, hex(c));
        fill(k / 6, 0.36, (k + 1) / 6 - 0.01, 0.43, hex(0x5b5e66));
      });
      fill(0, 0.8, 1, 1, hex(0x8f8d86));
    }
    return p;
  }
  // a warm room: lamp glow up top, furniture in silhouette below
  const warm = name === "cafe" ? hex(0xf7c88a) : name === "tools" || name === "workshop" ? hex(0xd9c9a8) : hex(0xf1c58e);
  gradient(0, 0.62, warm, mix(warm, hex(0x5a3b24), 0.55));
  gradient(0.62, 1, hex(0x4a3222), hex(0x2a1c14));
  for (let k = 0; k < 5; k++) {
    const x = 0.08 + k * 0.19,
      hh = 0.12 + hash2(k, 1, name.length) * 0.22;
    fill(x, 0.62 - hh, x + 0.11, 0.64, mix(hex(0x6a4a30), warm, 0.25));
  }
  // the lamp itself
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x / w - 0.5, y / h - 0.3) * 2.2;
      const g = Math.exp(-d * d * 6);
      const i = (y * w + x) * 4;
      p.data[i] = clamp01(p.data[i] / 255 + g * 0.6) * 255;
      p.data[i + 1] = clamp01(p.data[i + 1] / 255 + g * 0.45) * 255;
      p.data[i + 2] = clamp01(p.data[i + 2] / 255 + g * 0.2) * 255;
    }
  return p;
}

/* --------------------------------- entry --------------------------------- */

/** Pixels for a texture URL the server did not have, or null if we have no idea what it was. */
export function standInPixels(url: string): Pix | null {
  let m: RegExpMatchArray | null;
  if ((m = url.match(/\/sky\/(\w+)\.\w+$/))) return sky(m[1]);
  if (/waternormals/.test(url)) return waterNormals();
  if ((m = url.match(/\/textures\/(.+)_([dnr])\.\w+$/))) {
    const S = surfaceFor(m[1]);
    return m[2] === "d" ? diffuse(S) : m[2] === "n" ? normalFromHeight(S.h, S.n, 2.4) : roughness(S);
  }
  if ((m = url.match(/\/photos\/(\w+)\.\w+$/))) return photo(m[1]);
  return null;
}

export function toCanvas(p: Pix): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = p.w;
  c.height = p.h;
  c.getContext("2d")!.putImageData(new ImageData(p.data, p.w, p.h), 0, 0);
  return c;
}
