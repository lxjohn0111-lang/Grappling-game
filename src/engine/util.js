// Shared math helpers, seeded RNG and tileable noise used across the engine.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const smoothstep = (a, b, v) => {
  const t = invLerp(a, b, v);
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const sign = (v) => (v < 0 ? -1 : 1);

export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

// Mulberry32 seeded RNG
export function makeRng(seed = 1) {
  let s = seed >>> 0;
  const r = () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + r() * (b - a);
  r.int = (a, b) => Math.floor(a + r() * (b - a + 1));
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.chance = (p) => r() < p;
  return r;
}

// ---------- Tileable value noise ----------
const PERM = new Uint8Array(512);
(function initPerm() {
  const rng = makeRng(1337);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
})();

function hash2(x, y, seed) {
  return PERM[(PERM[(x + seed) & 255] + y) & 255] / 255;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// value noise in [0,1], tileable with period (integer lattice period)
export function vnoise(x, y, period = 256, seed = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  const u = fade(xf);
  const v = fade(yf);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

// fractal noise tileable over [0,1)^2 when sampled with u,v in [0,1)
export function fbm(u, v, baseFreq = 4, octaves = 5, seed = 0, gain = 0.5) {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(u * f, v * f, f, seed + o * 17);
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}

// ridged variant for cracks / veins
export function ridged(u, v, baseFreq = 4, octaves = 4, seed = 0) {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(vnoise(u * f, v * f, f, seed + o * 31) * 2 - 1);
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

// Worley / cellular noise, tileable; returns distance to nearest feature in [0..~1]
export function worley(u, v, cells = 8, seed = 0) {
  const x = u * cells;
  const y = v * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let best = 9;
  let best2 = 9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox;
      const cy = yi + oy;
      const wx = ((cx % cells) + cells) % cells;
      const wy = ((cy % cells) + cells) % cells;
      const px = cx + hash2(wx, wy, seed);
      const py = cy + hash2(wx, wy, seed + 101);
      const dx = px - x;
      const dy = py - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < best) {
        best2 = best;
        best = d;
      } else if (d < best2) best2 = d;
    }
  }
  return { f1: best, f2: best2 };
}

// 1D smooth noise for camera shake / aim drift
export function noise1(t, seed = 0) {
  const i = Math.floor(t);
  const f = t - i;
  const a = hash2(i & 255, seed & 255, 7);
  const b = hash2((i + 1) & 255, seed & 255, 7);
  return lerp(a, b, fade(f)) * 2 - 1;
}

// Critically-damped-ish spring helper for scalar or vector
export class Spring {
  constructor(stiffness = 120, damping = 12, value = 0) {
    this.k = stiffness;
    this.d = damping;
    this.x = value;
    this.v = 0;
    this.target = value;
  }
  update(dt) {
    const a = (this.target - this.x) * this.k - this.v * this.d;
    this.v += a * dt;
    this.x += this.v * dt;
    return this.x;
  }
  kick(v) {
    this.v += v;
  }
}

export class Spring3 {
  constructor(stiffness = 120, damping = 12) {
    this.k = stiffness;
    this.d = damping;
    this.x = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this._a = new THREE.Vector3();
  }
  update(dt) {
    this._a.copy(this.target).sub(this.x).multiplyScalar(this.k).addScaledVector(this.v, -this.d);
    this.v.addScaledVector(this._a, dt);
    this.x.addScaledVector(this.v, dt);
    return this.x;
  }
  kick(vx, vy, vz) {
    if (typeof vx === 'object') {
      this.v.add(vx);
      return;
    }
    this.v.x += vx;
    this.v.y += vy;
    this.v.z += vz;
  }
}

// Temp vector pools to avoid allocations in hot loops
export const V = Array.from({ length: 16 }, () => new THREE.Vector3());
export const Q = Array.from({ length: 4 }, () => new THREE.Quaternion());
export const M = Array.from({ length: 4 }, () => new THREE.Matrix4());

export function formatTime(s) {
  s = Math.max(0, Math.ceil(s));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

export function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

// Yield to the browser so the loading bar can repaint during heavy generation.
export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
