// Procedural PBR texture factory. Everything in the game is textured from here at load time:
// albedo (sRGB), tangent-space normal maps, packed AO/Roughness/Metalness, and emissive maps.
import * as THREE from 'three';
import { fbm, ridged, worley, makeRng, clamp, lerp, smoothstep } from './util.js';

let maxAniso = 8;
export function setMaxAnisotropy(a) {
  maxAniso = a;
}

// ---------- Precomputed tileable noise fields (fast sampling) ----------
const FIELD = 256;
const fields = {};

function buildField(fn) {
  const f = new Float32Array(FIELD * FIELD);
  for (let y = 0; y < FIELD; y++) {
    for (let x = 0; x < FIELD; x++) {
      f[y * FIELD + x] = fn(x / FIELD, y / FIELD);
    }
  }
  return f;
}

export function initNoiseFields() {
  if (fields.a) return;
  fields.a = buildField((u, v) => fbm(u, v, 4, 5, 11));
  fields.b = buildField((u, v) => fbm(u, v, 8, 4, 23));
  fields.r = buildField((u, v) => ridged(u, v, 4, 4, 37));
  fields.w = buildField((u, v) => {
    const w = worley(u, v, 10, 5);
    return clamp(w.f2 - w.f1, 0, 1);
  });
  fields.c = buildField((u, v) => worley(u, v, 16, 9).f1);
  // high frequency grain
  const rng = makeRng(99);
  const g = new Float32Array(FIELD * FIELD);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  fields.g = g;
}

// bilinear wrap sample of a field; scale should be an integer to keep tiling
export function S(name, u, v, scale = 1, ox = 0, oy = 0) {
  const f = fields[name];
  let x = (u * scale + ox) * FIELD;
  let y = (v * scale + oy) * FIELD;
  x = ((x % FIELD) + FIELD) % FIELD;
  y = ((y % FIELD) + FIELD) % FIELD;
  const x0 = x | 0;
  const y0 = y | 0;
  const x1 = (x0 + 1) % FIELD;
  const y1 = (y0 + 1) % FIELD;
  const fx = x - x0;
  const fy = y - y0;
  const a = f[y0 * FIELD + x0];
  const b = f[y0 * FIELD + x1];
  const c = f[y1 * FIELD + x0];
  const d = f[y1 * FIELD + x1];
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

// ---------- Generic generator ----------
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finishTex(canvas, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * pixelFn(u, v, o) must fill o.r,o.g,o.b (0..1 sRGB albedo), o.h (height 0..1),
 * o.rough, o.metal, o.ao, optional o.er,o.eg,o.eb (emissive), o.a (alpha)
 */
export function generateSet(size, pixelFn, opts = {}) {
  const { normalStrength = 2.0, emissive = false, alpha = false, w = size, h = size } = opts;
  const cA = makeCanvas(w, h);
  const cN = makeCanvas(w, h);
  const cO = makeCanvas(w, h);
  const cE = emissive ? makeCanvas(w, h) : null;
  const dA = cA.getContext('2d').createImageData(w, h);
  const dN = cN.getContext('2d').createImageData(w, h);
  const dO = cO.getContext('2d').createImageData(w, h);
  const dE = cE ? cE.getContext('2d').createImageData(w, h) : null;
  const height = new Float32Array(w * h);
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 0.8, metal: 0, ao: 1, er: 0, eg: 0, eb: 0, a: 1 };
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      o.h = 0.5;
      o.rough = 0.8;
      o.metal = 0;
      o.ao = 1;
      o.er = o.eg = o.eb = 0;
      o.a = 1;
      pixelFn(u, v, o, x, y);
      const i = (y * w + x) * 4;
      dA.data[i] = clamp(o.r, 0, 1) * 255;
      dA.data[i + 1] = clamp(o.g, 0, 1) * 255;
      dA.data[i + 2] = clamp(o.b, 0, 1) * 255;
      dA.data[i + 3] = alpha ? clamp(o.a, 0, 1) * 255 : 255;
      dO.data[i] = clamp(o.ao, 0, 1) * 255;
      dO.data[i + 1] = clamp(o.rough, 0.02, 1) * 255;
      dO.data[i + 2] = clamp(o.metal, 0, 1) * 255;
      dO.data[i + 3] = 255;
      if (dE) {
        dE.data[i] = clamp(o.er, 0, 1) * 255;
        dE.data[i + 1] = clamp(o.eg, 0, 1) * 255;
        dE.data[i + 2] = clamp(o.eb, 0, 1) * 255;
        dE.data[i + 3] = 255;
      }
      height[y * w + x] = o.h;
    }
  }
  // normals from height (wrapping)
  const s = normalStrength * (w / 256);
  for (let y = 0; y < h; y++) {
    const ym = ((y - 1 + h) % h) * w;
    const yp = ((y + 1) % h) * w;
    const yc = y * w;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const dx = (height[yc + xp] - height[yc + xm]) * s;
      const dy = (height[yp + x] - height[ym + x]) * s;
      let nx = -dx;
      let ny = dy;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const i = (yc + x) * 4;
      dN.data[i] = (nx * 0.5 + 0.5) * 255;
      dN.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      dN.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      dN.data[i + 3] = 255;
    }
  }
  cA.getContext('2d').putImageData(dA, 0, 0);
  cN.getContext('2d').putImageData(dN, 0, 0);
  cO.getContext('2d').putImageData(dO, 0, 0);
  if (dE) cE.getContext('2d').putImageData(dE, 0, 0);
  const set = {
    map: finishTex(cA, true),
    normalMap: finishTex(cN, false),
    orm: finishTex(cO, false),
    emissiveMap: cE ? finishTex(cE, true) : null,
    canvas: cA,
  };
  return set;
}

// ---------- Helpers ----------
const mix3 = (o, c1, c2, t) => {
  o.r = lerp(c1[0], c2[0], t);
  o.g = lerp(c1[1], c2[1], t);
  o.b = lerp(c1[2], c2[2], t);
};
const hex = (h) => {
  const c = new THREE.Color(h);
  // THREE.Color stores linear for hex input when color management on; convert back to sRGB for canvas
  c.convertLinearToSRGB();
  return [c.r, c.g, c.b];
};

// ---------- Texture library ----------
export const TEX = {};

export function buildTextureLibrary(onStep) {
  initNoiseFields();
  const steps = [
    ['concrete', () => concrete()],
    ['concreteDark', () => concrete([0.36, 0.35, 0.34], 7)],
    ['roof', () => roofMembrane()],
    ['gravel', () => gravelRoof()],
    ['metal', () => paintedMetal(hex(0x8a9099))],
    ['metalDark', () => paintedMetal(hex(0x3a3f46))],
    ['metalRed', () => paintedMetal(hex(0xb8322a))],
    ['metalYellow', () => paintedMetal(hex(0xe8b021))],
    ['metalBlue', () => paintedMetal(hex(0x2a5d9e))],
    ['metalWhite', () => paintedMetal(hex(0xe4e6e8))],
    ['metalGreen', () => paintedMetal(hex(0x3d7a4c))],
    ['brushed', () => brushedMetal()],
    ['rust', () => rustyMetal()],
    ['wood', () => woodPlanks()],
    ['woodDark', () => woodPlanks([0.32, 0.2, 0.12], 3)],
    ['stone', () => stoneBricks()],
    ['stoneTiles', () => stoneTiles()],
    ['rock', () => rock()],
    ['grass', () => grass()],
    ['tiles', () => tiles(hex(0xf1f3f4), hex(0xa9b4bd))],
    ['poolTiles', () => tiles(hex(0x5fc3e8), hex(0x2b86b8), 8)],
    ['asphalt', () => asphalt()],
    ['facade', () => facade('glass')],
    ['facadeBrick', () => facade('brick')],
    ['facadeWhite', () => facade('white')],
    ['rope', () => rope()],
    ['fabric', () => fabric()],
    ['rubber', () => rubber()],
    ['hazard', () => hazard()],
    ['water', () => waterNormal()],
    ['jellyMicro', () => jellyMicro()],
    ['leaves', () => leaves()],
    ['grille', () => grille()],
    ['carbon', () => carbon()],
    ['plaster', () => plaster()],
    ['bark', () => bark()],
    ['sand', () => sand()],
    ['corrugated', () => corrugated()],
  ];
  return { steps, run: (i) => (TEX[steps[i][0]] = steps[i][1]()) };
}

function concrete(base = [0.6, 0.59, 0.57], seed = 0) {
  return generateSet(512, (u, v, o) => {
    const big = S('a', u, v, 1, seed * 0.13, 0);
    const mid = S('b', u, v, 2, 0.3, seed * 0.1);
    const pores = S('g', u, v, 2);
    const fine = S('g', u, v, 1, 0.5, 0.5);
    const crack = smoothstep(0.86, 0.95, S('r', u, v, 1, 0.21, seed * 0.07));
    const stain = smoothstep(0.55, 0.75, big) * 0.18;
    const drip = smoothstep(0.6, 0.85, S('a', u * 4, v * 0.25, 1, 0.7, 0.1)) * 0.08;
    const t = (mid - 0.5) * 0.18 + (fine - 0.5) * 0.06 - stain - drip - crack * 0.25;
    o.r = base[0] + t;
    o.g = base[1] + t;
    o.b = base[2] + t * 0.95;
    const pore = pores > 0.93 ? -0.25 : 0;
    o.h = 0.5 + (mid - 0.5) * 0.3 + pore - crack * 0.5 + (fine - 0.5) * 0.08;
    o.rough = 0.82 + (fine - 0.5) * 0.12 + stain * 0.3;
    o.ao = 1 - crack * 0.6 - (pore < 0 ? 0.2 : 0);
  }, { normalStrength: 2.5 });
}

function roofMembrane() {
  return generateSet(512, (u, v, o) => {
    const grain = S('g', u, v, 2);
    const blot = S('a', u, v, 1);
    const seamU = Math.abs(((u * 2) % 1) - 0.5);
    const seam = smoothstep(0.485, 0.5, seamU);
    const patch = smoothstep(0.62, 0.7, S('b', u, v, 1, 0.4, 0.2));
    const base = 0.22 + (blot - 0.5) * 0.08 + (grain - 0.5) * 0.05 + patch * 0.05;
    o.r = base;
    o.g = base * 1.01;
    o.b = base * 1.05;
    o.h = 0.5 + seam * 0.25 + (grain - 0.5) * 0.12 + patch * 0.06;
    o.rough = 0.75 - patch * 0.15 + (grain - 0.5) * 0.1;
    o.ao = 1 - seam * 0.25;
  }, { normalStrength: 3 });
}

function gravelRoof() {
  return generateSet(512, (u, v, o) => {
    const c = S('c', u, v, 2);
    const w = S('w', u, v, 2);
    const tint = S('g', u, v, 1);
    const stone = smoothstep(0.0, 0.35, c);
    const base = lerp(0.62, 0.32, stone) + (tint - 0.5) * 0.2;
    o.r = base * 1.02;
    o.g = base;
    o.b = base * 0.96;
    o.h = 1 - stone;
    o.rough = 0.9;
    o.ao = lerp(1, 0.55, smoothstep(0.1, 0.0, w));
  }, { normalStrength: 4 });
}

function paintedMetal(col) {
  return generateSet(512, (u, v, o) => {
    const peel = S('b', u, v, 1);
    const scratchA = S('g', u * 1, v * 0.02 + u * 0.1, 1);
    const scratch = smoothstep(0.985, 1.0, scratchA) * smoothstep(0.4, 0.6, S('a', u, v, 1, 0.3));
    const rustMask = smoothstep(0.68, 0.82, S('a', u, v, 1, 0.71, 0.33) + (S('g', u, v, 2) - 0.5) * 0.2);
    const drip = smoothstep(0.7, 0.9, S('a', u * 6, v * 0.3, 1, 0.1)) * 0.6;
    const dirt = (S('a', u, v, 2) - 0.5) * 0.1;
    const op = (S('g', u, v, 2) - 0.5) * 0.02; // orange peel
    o.r = col[0] + dirt;
    o.g = col[1] + dirt;
    o.b = col[2] + dirt;
    o.rough = 0.42 + (peel - 0.5) * 0.15;
    o.metal = 0.05;
    o.h = 0.55 + op + (peel - 0.5) * 0.04;
    const rust = Math.max(rustMask, drip * rustMask * 2) * 0.85;
    if (rust > 0) {
      const rc = [0.42, 0.2, 0.09];
      o.r = lerp(o.r, rc[0] + (peel - 0.5) * 0.15, rust);
      o.g = lerp(o.g, rc[1] + (peel - 0.5) * 0.08, rust);
      o.b = lerp(o.b, rc[2], rust);
      o.rough = lerp(o.rough, 0.92, rust);
      o.h -= rust * 0.12;
    }
    if (scratch > 0.01) {
      o.r = lerp(o.r, 0.75, scratch);
      o.g = lerp(o.g, 0.76, scratch);
      o.b = lerp(o.b, 0.78, scratch);
      o.metal = lerp(o.metal, 1, scratch);
      o.rough = lerp(o.rough, 0.3, scratch);
      o.h -= scratch * 0.15;
    }
  }, { normalStrength: 2 });
}

function brushedMetal() {
  return generateSet(512, (u, v, o) => {
    const streak = S('g', u * 0.02, v, 1, 0, 0) * 0.5 + S('b', u * 0.05, v * 4, 1) * 0.5;
    const smudge = S('a', u, v, 1);
    const c = 0.66 + (streak - 0.5) * 0.12 + (smudge - 0.5) * 0.06;
    o.r = c;
    o.g = c * 1.005;
    o.b = c * 1.02;
    o.metal = 1;
    o.rough = 0.28 + (streak - 0.5) * 0.1 + smoothstep(0.6, 0.8, smudge) * 0.2;
    o.h = 0.5 + (streak - 0.5) * 0.08;
  }, { normalStrength: 1 });
}

function rustyMetal() {
  return generateSet(512, (u, v, o) => {
    const a = S('a', u, v, 1);
    const b = S('b', u, v, 2);
    const g = S('g', u, v, 2);
    const flake = smoothstep(0.45, 0.6, a + (g - 0.5) * 0.3);
    o.r = lerp(0.36, 0.5, b) * (0.85 + g * 0.3);
    o.g = lerp(0.16, 0.25, b) * (0.85 + g * 0.3);
    o.b = lerp(0.07, 0.1, b);
    o.r = lerp(o.r, 0.32, 1 - flake);
    o.g = lerp(o.g, 0.3, 1 - flake);
    o.b = lerp(o.b, 0.3, 1 - flake);
    o.metal = lerp(0.6, 0.1, flake);
    o.rough = lerp(0.5, 0.95, flake);
    o.h = 0.5 + flake * 0.2 + (g - 0.5) * 0.15;
  }, { normalStrength: 3 });
}

function woodPlanks(base = [0.55, 0.38, 0.22], seed = 1) {
  return generateSet(512, (u, v, o) => {
    const planks = 4;
    const pi = Math.floor(v * planks);
    const pv = (v * planks) % 1;
    const offset = ((pi * 0.37 + seed * 0.11) % 1);
    const pu = (u + offset) % 1;
    const endJoint = Math.abs(((pu * 2) % 1) - 0.5) > 0.495 ? 1 : 0;
    const shade = ((pi * 7919 + seed) % 13) / 13;
    const grain = S('g', pu * 0.03, pv * 0.25 + pi * 0.21, 1) * 0.4 + S('b', pu * 0.25, pv + pi * 0.3, 1) * 0.6;
    const rings = Math.sin((S('a', pu * 0.5, pv, 1, pi * 0.2) * 30 + pv * 6) * 3.14) * 0.5 + 0.5;
    const gap = smoothstep(0.035, 0.0, Math.min(pv, 1 - pv));
    const t = (grain - 0.5) * 0.25 + (rings - 0.5) * 0.1 + (shade - 0.5) * 0.18;
    o.r = base[0] * (1 + t);
    o.g = base[1] * (1 + t);
    o.b = base[2] * (1 + t);
    if (gap > 0 || endJoint) {
      const k = Math.max(gap, endJoint * 0.8);
      o.r *= 1 - k * 0.7;
      o.g *= 1 - k * 0.7;
      o.b *= 1 - k * 0.7;
    }
    o.h = 0.6 + (grain - 0.5) * 0.12 - gap * 0.5 - endJoint * 0.3;
    o.rough = 0.72 + (grain - 0.5) * 0.15;
    o.ao = 1 - gap * 0.5;
  }, { normalStrength: 3 });
}

function stoneBricks() {
  return generateSet(512, (u, v, o) => {
    const rows = 6;
    const ri = Math.floor(v * rows);
    const rv = (v * rows) % 1;
    const cols = 3;
    const off = ri % 2 ? 0.5 : 0;
    const cu = (u * cols + off) % cols;
    const ci = Math.floor(cu);
    const lu = cu - ci;
    const id = (ri * 31 + ci * 17) % 23;
    const edge = Math.min(lu * 3, (1 - lu) * 3, rv, 1 - rv) * 1.0;
    const mortar = smoothstep(0.06, 0.02, edge);
    const bevel = smoothstep(0.0, 0.18, edge);
    const n = S('a', u, v, 2, id * 0.1);
    const g = S('g', u, v, 2);
    const chip = smoothstep(0.75, 0.85, S('r', u, v, 2, 0.2, id * 0.07));
    const shade = (id / 23 - 0.5) * 0.12;
    const base = [0.78 + shade, 0.72 + shade, 0.62 + shade];
    o.r = base[0] + (n - 0.5) * 0.18 + (g - 0.5) * 0.05;
    o.g = base[1] + (n - 0.5) * 0.18 + (g - 0.5) * 0.05;
    o.b = base[2] + (n - 0.5) * 0.15 + (g - 0.5) * 0.05;
    const moss = smoothstep(0.55, 0.75, S('a', u, v, 1, 0.5) + mortar * 0.3) * (1 - bevel * 0.5);
    o.r = lerp(o.r, 0.28, moss * 0.8);
    o.g = lerp(o.g, 0.42, moss * 0.8);
    o.b = lerp(o.b, 0.16, moss * 0.8);
    if (mortar > 0) {
      o.r = lerp(o.r, 0.45, mortar);
      o.g = lerp(o.g, 0.42, mortar);
      o.b = lerp(o.b, 0.38, mortar);
    }
    o.h = bevel * 0.7 + (n - 0.5) * 0.2 - chip * 0.2 + 0.1;
    o.rough = 0.85 - moss * 0.1;
    o.ao = lerp(0.55, 1, bevel);
  }, { normalStrength: 4 });
}

function stoneTiles() {
  return generateSet(512, (u, v, o) => {
    const n = 4;
    const iu = Math.floor(u * n);
    const iv = Math.floor(v * n);
    const lu = (u * n) % 1;
    const lv = (v * n) % 1;
    const edge = Math.min(lu, 1 - lu, lv, 1 - lv);
    const grout = smoothstep(0.03, 0.012, edge);
    const id = (iu * 13 + iv * 7) % 11;
    const n1 = S('a', u, v, 2, id * 0.13);
    const crack = smoothstep(0.88, 0.95, S('r', u, v, 2, id * 0.2));
    const shade = (id / 11 - 0.5) * 0.1;
    o.r = 0.8 + shade + (n1 - 0.5) * 0.15;
    o.g = 0.76 + shade + (n1 - 0.5) * 0.15;
    o.b = 0.68 + shade + (n1 - 0.5) * 0.12;
    o.r = lerp(o.r, 0.4, grout);
    o.g = lerp(o.g, 0.38, grout);
    o.b = lerp(o.b, 0.34, grout);
    o.r -= crack * 0.2;
    o.g -= crack * 0.2;
    o.b -= crack * 0.2;
    o.h = 0.6 - grout * 0.5 + (n1 - 0.5) * 0.1 - crack * 0.3;
    o.rough = 0.7 + (n1 - 0.5) * 0.2;
    o.ao = 1 - grout * 0.4;
  }, { normalStrength: 3 });
}

function rock() {
  return generateSet(512, (u, v, o) => {
    const a = S('a', u, v, 1);
    const r = S('r', u, v, 1, 0.3);
    const b = S('b', u, v, 2);
    const strata = Math.sin((v * 14 + a * 3) * Math.PI) * 0.5 + 0.5;
    const t = (a - 0.5) * 0.3 + (strata - 0.5) * 0.12 + (b - 0.5) * 0.1;
    o.r = 0.52 + t;
    o.g = 0.46 + t * 0.95;
    o.b = 0.4 + t * 0.85;
    const crack = smoothstep(0.82, 0.95, r);
    o.r -= crack * 0.25;
    o.g -= crack * 0.25;
    o.b -= crack * 0.25;
    o.h = a * 0.6 + strata * 0.15 - crack * 0.4 + b * 0.2;
    o.rough = 0.88;
    o.ao = 1 - crack * 0.5;
  }, { normalStrength: 5 });
}

function grass() {
  return generateSet(512, (u, v, o) => {
    const a = S('a', u, v, 1);
    const b = S('b', u, v, 2);
    const g = S('g', u, v, 4);
    const g2 = S('g', u, v, 2, 0.31, 0.77);
    const blade = Math.pow(g, 3);
    const dry = smoothstep(0.6, 0.8, a);
    o.r = lerp(0.24, 0.5, dry) * (0.7 + blade * 0.6) + (b - 0.5) * 0.05;
    o.g = lerp(0.48, 0.52, dry) * (0.7 + blade * 0.6) + (b - 0.5) * 0.08;
    o.b = lerp(0.12, 0.2, dry) * (0.7 + blade * 0.6);
    if (g2 > 0.996) {
      // tiny flowers
      o.r = 1;
      o.g = 0.95;
      o.b = 0.6;
    }
    o.h = blade * 0.6 + b * 0.4;
    o.rough = 0.92;
    o.ao = 0.7 + blade * 0.3;
  }, { normalStrength: 3 });
}

function tiles(c1, c2, n = 6) {
  return generateSet(512, (u, v, o) => {
    const lu = (u * n) % 1;
    const lv = (v * n) % 1;
    const edge = Math.min(lu, 1 - lu, lv, 1 - lv);
    const grout = smoothstep(0.035, 0.015, edge);
    const id = (Math.floor(u * n) * 7 + Math.floor(v * n) * 3) % 5;
    const n1 = S('a', u, v, 2);
    const t = (id / 5 - 0.5) * 0.05 + (n1 - 0.5) * 0.05;
    o.r = c1[0] + t;
    o.g = c1[1] + t;
    o.b = c1[2] + t;
    o.r = lerp(o.r, c2[0], grout);
    o.g = lerp(o.g, c2[1], grout);
    o.b = lerp(o.b, c2[2], grout);
    o.h = 0.6 - grout * 0.4;
    o.rough = lerp(0.18, 0.7, grout) + (n1 - 0.5) * 0.08;
    o.ao = 1 - grout * 0.3;
  }, { normalStrength: 2 });
}

function asphalt() {
  return generateSet(512, (u, v, o) => {
    const c = S('c', u, v, 4);
    const g = S('g', u, v, 2);
    const a = S('a', u, v, 1);
    const stone = smoothstep(0.25, 0.0, c);
    const base = 0.2 + stone * 0.12 + (g - 0.5) * 0.06 + (a - 0.5) * 0.06;
    o.r = base;
    o.g = base;
    o.b = base * 1.03;
    const crack = smoothstep(0.9, 0.97, S('r', u, v, 1, 0.66));
    o.r -= crack * 0.1;
    o.g -= crack * 0.1;
    o.b -= crack * 0.1;
    o.h = 0.5 + stone * 0.3 - crack * 0.4;
    o.rough = 0.88 - smoothstep(0.65, 0.8, a) * 0.3;
  }, { normalStrength: 3 });
}

// Building facade: a 1024 texture representing 8 windows wide x 8 floors.
function facade(kind) {
  const rng = makeRng(kind === 'glass' ? 5 : kind === 'brick' ? 9 : 13);
  const cols = 8;
  const rows = 8;
  const lit = [];
  const blinds = [];
  for (let i = 0; i < cols * rows; i++) {
    lit.push(rng() < 0.22 ? rng.range(0.4, 1) : 0);
    blinds.push(rng() < 0.35 ? rng.range(0.2, 0.9) : 0);
  }
  const warm = [[1.0, 0.75, 0.45], [1.0, 0.85, 0.6], [0.8, 0.9, 1.0]];
  const litCol = lit.map(() => rng.pick(warm));
  return generateSet(1024, (u, v, o) => {
    const cu = u * cols;
    const cv = v * rows;
    const ci = Math.floor(cu);
    const ri = Math.floor(cv);
    const lu = cu - ci;
    const lv = cv - ri;
    const idx = ri * cols + ci;
    const g = S('g', u, v, 4);
    const n = S('a', u, v, 1);
    let frameX, frameTop, frameBot;
    if (kind === 'glass') {
      frameX = 0.04;
      frameTop = 0.06;
      frameBot = 0.18;
    } else {
      frameX = 0.18;
      frameTop = 0.14;
      frameBot = 0.3;
    }
    const inWin = lu > frameX && lu < 1 - frameX && lv > frameTop && lv < 1 - frameBot;
    // note v=0 is top of image (canvas), floors read top-down
    if (inWin) {
      const mull = Math.abs(lu - 0.5) < 0.008 && kind !== 'glass' ? 1 : 0;
      const winV = (lv - frameTop) / (1 - frameBot - frameTop);
      const b = blinds[idx];
      const blindCover = winV < b ? 1 : 0;
      const refl = 0.08 + (n - 0.5) * 0.04 + (1 - winV) * 0.04;
      if (kind === 'glass') {
        o.r = refl * 0.7;
        o.g = refl * 0.85;
        o.b = refl * 1.1 + 0.05;
      } else {
        o.r = refl * 0.8;
        o.g = refl * 0.9;
        o.b = refl * 1.05;
      }
      o.rough = 0.06;
      o.metal = 0.3;
      o.h = 0.4;
      if (blindCover) {
        const slat = Math.sin(winV * 120) * 0.5 + 0.5;
        o.r = o.g = o.b = 0.55 + slat * 0.15;
        o.rough = 0.6;
        o.metal = 0;
      }
      const L = lit[idx];
      if (L > 0) {
        const c = litCol[idx];
        const k = L * (blindCover ? 0.5 : 0.85);
        o.er = c[0] * k;
        o.eg = c[1] * k;
        o.eb = c[2] * k;
        // interior depth hint
        const inner = smoothstep(0.0, 0.3, Math.min(lu - frameX, 1 - frameX - lu, winV, 1 - winV));
        o.er *= 0.6 + inner * 0.4;
        o.eg *= 0.6 + inner * 0.4;
        o.eb *= 0.6 + inner * 0.4;
      }
      if (mull) {
        o.r = o.g = o.b = 0.2;
        o.rough = 0.5;
        o.metal = 0.6;
        o.er = o.eg = o.eb = 0;
        o.h = 0.7;
      }
    } else {
      // frame / wall
      const ledge = lv > 1 - frameBot + 0.02 && lv < 1 - frameBot + 0.07;
      if (kind === 'glass') {
        o.r = 0.32 + (g - 0.5) * 0.04;
        o.g = 0.34 + (g - 0.5) * 0.04;
        o.b = 0.37 + (g - 0.5) * 0.04;
        o.metal = 0.7;
        o.rough = 0.35;
        o.h = 0.7;
      } else if (kind === 'brick') {
        const bv = (lv * 10) % 1;
        const bu = (lu * 4 + (Math.floor(lv * 10) % 2) * 0.5) % 1;
        const mortar = bv < 0.12 || bu < 0.05 ? 1 : 0;
        const tone = ((Math.floor(lv * 10) * 7 + Math.floor(lu * 4 + 0.5) * 3 + ci * 5) % 7) / 7;
        o.r = mortar ? 0.6 : 0.55 + tone * 0.12 + (n - 0.5) * 0.1;
        o.g = mortar ? 0.57 : 0.26 + tone * 0.06 + (n - 0.5) * 0.05;
        o.b = mortar ? 0.52 : 0.18 + tone * 0.04;
        o.rough = 0.88;
        o.h = mortar ? 0.4 : 0.75 + (g - 0.5) * 0.1;
      } else {
        o.r = 0.86 + (n - 0.5) * 0.08;
        o.g = 0.84 + (n - 0.5) * 0.08;
        o.b = 0.8 + (n - 0.5) * 0.08;
        o.rough = 0.8;
        o.h = 0.7 + (g - 0.5) * 0.05;
      }
      if (ledge) {
        o.h = 0.95;
        o.r *= 1.08;
        o.g *= 1.08;
        o.b *= 1.08;
      }
      // dirt streaks under windows
      const streak = smoothstep(0.55, 0.8, S('a', u * 8, v * 0.5, 1, 0.3)) * 0.12;
      o.r -= streak;
      o.g -= streak;
      o.b -= streak;
      o.ao = 0.9;
    }
  }, { normalStrength: 2, emissive: true });
}

function rope() {
  return generateSet(256, (u, v, o) => {
    const strands = 6;
    const d1 = ((u * strands + v * 4) % 1);
    const d2 = ((u * strands - v * 4 + 10) % 1);
    const s1 = Math.sin(d1 * Math.PI);
    const s2 = Math.sin(d2 * Math.PI);
    const braid = Math.max(s1 * (Math.floor(v * 8) % 2 ? 1 : 0.7), s2 * (Math.floor(v * 8) % 2 ? 0.7 : 1));
    const fib = S('g', u, v, 4);
    o.r = 0.95 * (0.6 + braid * 0.4) + (fib - 0.5) * 0.05;
    o.g = 0.95 * (0.6 + braid * 0.4) + (fib - 0.5) * 0.05;
    o.b = 0.95 * (0.6 + braid * 0.4) + (fib - 0.5) * 0.05;
    o.h = braid * 0.8 + fib * 0.2;
    o.rough = 0.7;
    o.ao = 0.6 + braid * 0.4;
  }, { normalStrength: 4 });
}

function fabric() {
  return generateSet(256, (u, v, o) => {
    const n = 64;
    const wu = Math.sin(u * n * Math.PI * 2) * 0.5 + 0.5;
    const wv = Math.sin(v * n * Math.PI * 2) * 0.5 + 0.5;
    const over = (Math.floor(u * n) + Math.floor(v * n)) % 2;
    const weave = over ? wu : wv;
    const g = S('g', u, v, 2);
    const c = 0.85 + weave * 0.15 + (g - 0.5) * 0.06;
    o.r = o.g = o.b = c;
    o.h = weave * 0.7 + g * 0.3;
    o.rough = 0.9;
    o.ao = 0.75 + weave * 0.25;
  }, { normalStrength: 2 });
}

function rubber() {
  return generateSet(256, (u, v, o) => {
    const g = S('g', u, v, 2);
    const a = S('a', u, v, 1);
    const tread = Math.abs(((u * 12 + (Math.floor(v * 12) % 2) * 0.5) % 1) - 0.5) < 0.18 && Math.abs(((v * 12) % 1) - 0.5) < 0.3 ? 1 : 0;
    o.r = o.g = o.b = 0.08 + (g - 0.5) * 0.03 + (a - 0.5) * 0.03;
    o.h = tread * 0.6 + g * 0.1;
    o.rough = 0.85;
  }, { normalStrength: 3 });
}

function hazard() {
  return generateSet(256, (u, v, o) => {
    const s = ((u + v) * 4) % 1;
    const y = s < 0.5;
    const wear = smoothstep(0.62, 0.78, S('a', u, v, 1) + (S('g', u, v, 2) - 0.5) * 0.3);
    if (y) {
      o.r = 0.95;
      o.g = 0.72;
      o.b = 0.05;
    } else {
      o.r = o.g = o.b = 0.06;
    }
    o.r = lerp(o.r, 0.5, wear);
    o.g = lerp(o.g, 0.5, wear);
    o.b = lerp(o.b, 0.52, wear);
    o.metal = wear * 0.8;
    o.rough = lerp(0.5, 0.35, wear);
    o.h = 0.5 - wear * 0.1;
  }, { normalStrength: 1.5 });
}

function waterNormal() {
  return generateSet(512, (u, v, o) => {
    const h = S('a', u, v, 2) * 0.5 + S('b', u, v, 2, 0.3, 0.6) * 0.35 + S('a', u, v, 4, 0.5, 0.1) * 0.15;
    o.r = o.g = o.b = h;
    o.h = h;
  }, { normalStrength: 6 });
}

function jellyMicro() {
  return generateSet(256, (u, v, o) => {
    const h = S('b', u, v, 2) * 0.7 + S('g', u, v, 1) * 0.08 + S('c', u, v, 1) * 0.22;
    o.r = o.g = o.b = 1;
    o.h = h;
    o.rough = 0.2 + (h - 0.5) * 0.1;
  }, { normalStrength: 0.8 });
}

function grille() {
  return generateSet(256, (u, v, o) => {
    const n = 16;
    const lu = (u * n) % 1;
    const lv = (v * n) % 1;
    const bar = Math.min(Math.abs(lu - 0.5), Math.abs(lv - 0.5));
    const solid = bar < 0.12;
    o.r = o.g = o.b = solid ? 0.45 : 0.02;
    o.a = solid ? 1 : 0;
    o.metal = 0.9;
    o.rough = 0.4;
    o.h = solid ? 0.8 : 0;
  }, { normalStrength: 2, alpha: true });
}

function carbon() {
  return generateSet(256, (u, v, o) => {
    const n = 32;
    const iu = Math.floor(u * n);
    const iv = Math.floor(v * n);
    const lu = (u * n) % 1;
    const lv = (v * n) % 1;
    const diag = (iu + iv) % 2;
    const w = diag ? Math.sin(lu * Math.PI) : Math.sin(lv * Math.PI);
    o.r = o.g = o.b = 0.06 + w * 0.08;
    o.h = w;
    o.rough = 0.3;
    o.metal = 0.2;
  }, { normalStrength: 2 });
}

function plaster() {
  return generateSet(512, (u, v, o) => {
    const a = S('a', u, v, 1);
    const g = S('g', u, v, 2);
    const b = S('b', u, v, 2);
    const stain = smoothstep(0.62, 0.8, S('a', u * 2, v * 0.5, 1, 0.2)) * 0.15;
    o.r = 0.92 + (a - 0.5) * 0.08 - stain;
    o.g = 0.88 + (a - 0.5) * 0.08 - stain;
    o.b = 0.8 + (a - 0.5) * 0.08 - stain * 1.2;
    o.h = b * 0.4 + g * 0.1;
    o.rough = 0.9;
  }, { normalStrength: 2 });
}

function bark() {
  return generateSet(256, (u, v, o) => {
    const r = S('r', u * 4, v * 0.5, 1);
    const a = S('a', u, v, 2);
    const c = 0.3 + r * 0.15 + (a - 0.5) * 0.1;
    o.r = c * 1.15;
    o.g = c * 0.85;
    o.b = c * 0.6;
    o.h = r;
    o.rough = 0.95;
    o.ao = 0.6 + r * 0.4;
  }, { normalStrength: 5 });
}

function corrugated() {
  return generateSet(512, (u, v, o) => {
    const waves = 16;
    const p = (u * waves) % 1;
    // trapezoidal corrugation profile
    const prof = smoothstep(0.1, 0.25, p) - smoothstep(0.6, 0.75, p);
    const dirt = S('a', u, v, 1);
    const g = S('g', u, v, 2);
    const drip = smoothstep(0.62, 0.9, S('a', u * 8, v * 0.35, 1, 0.4)) * smoothstep(0.2, 0.9, 1 - v);
    const rust = smoothstep(0.7, 0.85, S('b', u, v, 1, 0.6) + (g - 0.5) * 0.3);
    const dent = (S('a', u, v, 2, 0.11, 0.51) - 0.5) * 0.15;
    const c = 0.92 + (dirt - 0.5) * 0.12 - drip * 0.25;
    o.r = c;
    o.g = c;
    o.b = c;
    o.rough = 0.45 + (g - 0.5) * 0.1 + drip * 0.2;
    o.metal = 0.15;
    o.h = prof * 0.8 + dent + 0.1;
    o.ao = 0.8 + prof * 0.2;
    if (rust > 0.01) {
      o.r = lerp(o.r, 0.55, rust * 0.8);
      o.g = lerp(o.g, 0.3, rust * 0.8);
      o.b = lerp(o.b, 0.16, rust * 0.8);
      o.rough = lerp(o.rough, 0.9, rust);
    }
  }, { normalStrength: 5 });
}

function sand() {
  return generateSet(256, (u, v, o) => {
    const g = S('g', u, v, 4);
    const a = S('a', u, v, 1);
    const ripple = Math.sin((u * 10 + a * 2) * Math.PI * 2) * 0.5 + 0.5;
    o.r = 0.86 + (g - 0.5) * 0.1;
    o.g = 0.76 + (g - 0.5) * 0.1;
    o.b = 0.58 + (g - 0.5) * 0.08;
    o.h = ripple * 0.3 + g * 0.2;
    o.rough = 0.95;
  }, { normalStrength: 2 });
}

// Leaf card atlas with alpha (drawn with canvas paths for crisp shapes)
function leaves() {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const n = makeCanvas(size, size);
  const nctx = n.getContext('2d');
  nctx.fillStyle = 'rgb(128,128,255)';
  nctx.fillRect(0, 0, size, size);
  const rng = makeRng(42);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 160; i++) {
    const x = rng.range(40, size - 40);
    const y = rng.range(40, size - 40);
    const dx = x - size / 2;
    const dy = y - size / 2;
    if (dx * dx + dy * dy > (size * 0.46) ** 2) continue;
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(30, 55);
    const wid = len * rng.range(0.35, 0.5);
    const g = rng.range(0.32, 0.6);
    const col = `rgb(${Math.floor(60 * g + 30)},${Math.floor(180 * g + 40)},${Math.floor(40 * g + 10)})`;
    for (const [cx, col2] of [[ctx, col], [nctx, null]]) {
      cx.save();
      cx.translate(x, y);
      cx.rotate(ang);
      cx.beginPath();
      cx.moveTo(0, 0);
      cx.quadraticCurveTo(len * 0.5, -wid, len, 0);
      cx.quadraticCurveTo(len * 0.5, wid, 0, 0);
      if (col2) {
        const grd = cx.createLinearGradient(0, -wid, 0, wid);
        grd.addColorStop(0, col2);
        grd.addColorStop(0.5, `rgb(${Math.floor(90 * g + 40)},${Math.floor(200 * g + 50)},${Math.floor(60 * g + 20)})`);
        grd.addColorStop(1, col2);
        cx.fillStyle = grd;
        cx.fill();
        cx.strokeStyle = 'rgba(30,60,20,0.5)';
        cx.lineWidth = 1.5;
        cx.beginPath();
        cx.moveTo(0, 0);
        cx.lineTo(len, 0);
        cx.stroke();
      } else {
        const grd = cx.createLinearGradient(0, -wid, 0, wid);
        grd.addColorStop(0, 'rgb(128,60,230)');
        grd.addColorStop(0.5, 'rgb(128,128,255)');
        grd.addColorStop(1, 'rgb(128,196,230)');
        cx.fillStyle = grd;
        cx.fill();
      }
      cx.restore();
    }
  }
  // small twigs
  ctx.strokeStyle = 'rgba(80,55,30,0.9)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2);
    const a = rng.range(0, Math.PI * 2);
    ctx.lineTo(size / 2 + Math.cos(a) * size * 0.35, size / 2 + Math.sin(a) * size * 0.35);
    ctx.stroke();
  }
  const map = finishTex(c, true, false);
  const normalMap = finishTex(n, false, false);
  return { map, normalMap, orm: null };
}

// ---------- Canvas art: billboards, signs, logos ----------
export function billboardTexture(kind) {
  const w = 1024;
  const h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const designs = {
    cola: () => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#d7192e');
      g.addColorStop(1, '#7a0717');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.12})`;
        ctx.beginPath();
        ctx.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 22, 0, 7);
        ctx.fill();
      }
      // bottle
      ctx.fillStyle = '#3a0a0a';
      ctx.beginPath();
      ctx.roundRect(760, 70, 140, 380, 50);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(760, 220, 140, 90);
      ctx.fillStyle = '#d7192e';
      ctx.font = 'bold 44px Arial Black, Arial';
      ctx.fillText('SQ!', 790, 282);
      ctx.fillStyle = '#ccc';
      ctx.fillRect(800, 40, 60, 40);
      ctx.fillStyle = '#fff';
      ctx.font = 'italic 900 120px Arial Black, Arial';
      ctx.fillText('SQUISH', 60, 220);
      ctx.fillText('COLA', 60, 340);
      ctx.font = 'bold 40px Arial';
      ctx.fillText('Taste the wobble.', 64, 420);
    },
    boing: () => {
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(300, 260, 10, 300, 260, 400);
      g.addColorStop(0, '#9dff3a');
      g.addColorStop(1, '#0a2a00');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d6ff00';
      ctx.lineWidth = 18;
      ctx.beginPath();
      for (let x = 0; x < w; x += 10) ctx.lineTo(x, 380 + Math.sin(x * 0.03) * 40);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'italic 900 150px Arial Black, Arial';
      ctx.fillText('BOING!', 260, 240);
      ctx.font = 'bold 44px Arial';
      ctx.fillStyle = '#d6ff00';
      ctx.fillText('ENERGY DRINK  •  +200% BOUNCE', 270, 320);
    },
    burger: () => {
      ctx.fillStyle = '#ffb703';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fb8500';
      for (let i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo(250, 256);
        ctx.arc(250, 256, 600, (i / 12) * Math.PI * 2, ((i + 0.5) / 12) * Math.PI * 2);
        ctx.fill();
      }
      // burger
      ctx.fillStyle = '#c96f2a';
      ctx.beginPath();
      ctx.ellipse(250, 200, 160, 90, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#4caf50';
      ctx.fillRect(90, 200, 320, 25);
      ctx.fillStyle = '#5b2e14';
      ctx.fillRect(100, 225, 300, 45);
      ctx.fillStyle = '#ffd60a';
      ctx.fillRect(95, 268, 310, 16);
      ctx.fillStyle = '#c96f2a';
      ctx.beginPath();
      ctx.roundRect(100, 284, 300, 50, 20);
      ctx.fill();
      ctx.fillStyle = '#7a0717';
      ctx.font = '900 110px Arial Black, Arial';
      ctx.fillText('JIGGLE', 470, 220);
      ctx.fillText('BURGER', 470, 330);
      ctx.font = 'bold 40px Arial';
      ctx.fillText('NOW 30% MORE GELATIN', 474, 400);
    },
    goop: () => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2b2d42');
      g.addColorStop(1, '#8d99ae');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#8338ec';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(120 + i * 160, 430 + Math.sin(i) * 30, 90, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.font = '900 130px Arial Black, Arial';
      ctx.fillText('GOOP & CO.', 70, 200);
      ctx.font = 'bold 46px Arial';
      ctx.fillStyle = '#edf2f4';
      ctx.fillText('Industrial-grade jelly since 1897', 74, 280);
    },
    hook: () => {
      ctx.fillStyle = '#023047';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffb703';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(150, 0);
      ctx.lineTo(150, 260);
      ctx.arc(110, 260, 40, 0, Math.PI, false);
      ctx.stroke();
      ctx.fillStyle = '#ffb703';
      ctx.font = '900 120px Arial Black, Arial';
      ctx.fillText('HOOKWORKS', 250, 230);
      ctx.fillStyle = '#8ecae6';
      ctx.font = 'bold 44px Arial';
      ctx.fillText('Swing responsibly™', 256, 310);
    },
  };
  (designs[kind] || designs.cola)();
  // subtle print grain and weathering
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 14;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  return finishTex(c, true, false);
}

export function labelTexture(text, opts = {}) {
  const { w = 512, h = 128, bg = '#1b1b1b', fg = '#ffffff', font = '900 80px Arial Black, Arial', border = null } = opts;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }
  ctx.fillStyle = fg;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 4);
  return finishTex(c, true, false);
}

export function neonTexture(text, color) {
  const w = 1024;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.font = 'italic 900 150px Arial Black, Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 40;
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2);
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#fff';
  ctx.fillText(text, w / 2, h / 2);
  return finishTex(c, true, false);
}

// soft round sprite for particles
export function spriteTexture(kind = 'soft') {
  const s = 128;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  if (kind === 'soft') {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  } else if (kind === 'smoke') {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const dx = x / s - 0.5;
        const dy = y / s - 0.5;
        const d = Math.sqrt(dx * dx + dy * dy) * 2;
        const n = S('a', x / s, y / s, 1) * 0.7 + S('b', x / s, y / s, 1) * 0.3;
        const a = clamp((1 - d) * 1.4, 0, 1) * clamp(n * 1.6 - 0.3, 0, 1);
        const i = (y * s + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  } else if (kind === 'flash') {
    ctx.translate(s / 2, s / 2);
    for (let i = 0; i < 7; i++) {
      ctx.rotate((Math.PI * 2) / 7 + Math.random() * 0.2);
      const g = ctx.createLinearGradient(0, 0, s / 2, 0);
      g.addColorStop(0, 'rgba(255,255,230,1)');
      g.addColorStop(1, 'rgba(255,200,80,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(s / 2 * (0.7 + Math.random() * 0.3), 0);
      ctx.lineTo(0, 6);
      ctx.fill();
    }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s / 4);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, s / 4, 0, 7);
    ctx.fill();
  } else if (kind === 'ring') {
    const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Decal atlas: 0 bullet hole, 1 scorch, 2 splat A, 3 splat B (2x2)
export function decalAtlas() {
  const s = 512;
  const c = makeCanvas(s, s);
  const ctx = c.getContext('2d');
  const h = s / 2;
  // bullet hole
  {
    const cx = h / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.45);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.18, 'rgba(10,10,10,1)');
    g.addColorStop(0.3, 'rgba(40,38,36,0.9)');
    g.addColorStop(0.6, 'rgba(60,55,50,0.35)');
    g.addColorStop(1, 'rgba(60,55,50,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, h, h);
    ctx.strokeStyle = 'rgba(20,20,20,0.6)';
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * 7;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12);
      ctx.lineTo(cx + Math.cos(a) * (30 + Math.random() * 40), cy + Math.sin(a) * (30 + Math.random() * 40));
      ctx.stroke();
    }
  }
  // scorch
  {
    const cx = h + h / 2;
    const cy = h / 2;
    for (let i = 0; i < 30; i++) {
      const r = Math.random() * h * 0.3;
      const a = Math.random() * 7;
      const g = ctx.createRadialGradient(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0, cx + Math.cos(a) * r, cy + Math.sin(a) * r, h * 0.25);
      g.addColorStop(0, 'rgba(0,0,0,0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(h, 0, h, h);
    }
  }
  // splats (white, tinted per instance)
  const splat = (ox, oy, seed) => {
    const rng = makeRng(seed);
    const cx = ox + h / 2;
    const cy = oy + h / 2;
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.beginPath();
    ctx.arc(cx, cy, h * 0.22, 0, 7);
    ctx.fill();
    for (let i = 0; i < 14; i++) {
      const a = rng() * 7;
      const d = h * rng.range(0.15, 0.38);
      const r = h * rng.range(0.03, 0.09);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0, 7);
      ctx.fill();
      ctx.lineWidth = r * 1.2;
      ctx.strokeStyle = 'rgba(255,255,255,1)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      ctx.stroke();
    }
  };
  splat(0, h, 3);
  splat(h, h, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
