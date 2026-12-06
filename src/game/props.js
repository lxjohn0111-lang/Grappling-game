// Detailed procedural props. Each prop is authored in local space via builder push/pop.
import * as THREE from 'three';
import { MAT, boxGeo } from './materials.js';
import { billboardTexture, neonTexture, labelTexture, generateSet, S } from '../engine/textures.js';
import { makeRng } from '../engine/util.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const rng = makeRng(777);

// ---------- shared special materials ----------
let SPECIAL = null;
function special() {
  if (SPECIAL) return SPECIAL;
  SPECIAL = {};
  const solar = generateSet(256, (u, v, o) => {
    const cu = (u * 6) % 1;
    const cv = (v * 10) % 1;
    const line = Math.min(cu, 1 - cu, cv, 1 - cv) < 0.03;
    const busbar = Math.abs(cu - 0.33) < 0.006 || Math.abs(cu - 0.66) < 0.006;
    const n = S('g', u, v, 2);
    if (line) {
      o.r = o.g = o.b = 0.75;
      o.metal = 1;
      o.rough = 0.3;
      o.h = 0.7;
    } else if (busbar) {
      o.r = o.g = o.b = 0.6;
      o.metal = 1;
      o.rough = 0.35;
      o.h = 0.6;
    } else {
      o.r = 0.05 + n * 0.02;
      o.g = 0.08 + n * 0.03;
      o.b = 0.22 + n * 0.06;
      o.metal = 0.2;
      o.rough = 0.12;
      o.h = 0.5;
    }
  });
  SPECIAL.solar = new THREE.MeshPhysicalMaterial({ map: solar.map, normalMap: solar.normalMap, roughnessMap: solar.orm, metalnessMap: solar.orm, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.05 });
  SPECIAL.solar.userData.tile = [1, 1];
  // wood staves (rotated planks) for water towers
  const rot = (t) => {
    const c = t.clone();
    c.rotation = Math.PI / 2;
    c.center.set(0.5, 0.5);
    c.needsUpdate = true;
    return c;
  };
  SPECIAL.staves = new THREE.MeshStandardMaterial({
    map: rot(MAT.woodDark.map),
    normalMap: rot(MAT.woodDark.normalMap),
    roughnessMap: rot(MAT.woodDark.roughnessMap),
    roughness: 1,
    metalness: 0,
    color: 0xc9a27a,
  });
  SPECIAL.staves.userData.tile = [2, 2];
  SPECIAL.grilleMat = new THREE.MeshStandardMaterial({
    map: generateSet(128, (u, v, o) => {
      const n = 8;
      const bar = Math.min(Math.abs(((u * n) % 1) - 0.5), Math.abs(((v * n) % 1) - 0.5));
      o.r = o.g = o.b = bar < 0.12 ? 0.5 : 0;
      o.a = bar < 0.12 ? 1 : 0;
    }, { alpha: true }).map,
    alphaTest: 0.5,
    metalness: 0.8,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });
  SPECIAL.grilleMat.userData.tile = [0.5, 0.5];
  SPECIAL.chainlink = new THREE.MeshStandardMaterial({
    map: generateSet(128, (u, v, o) => {
      const a = Math.abs(((u + v) * 6) % 1 - 0.5);
      const b = Math.abs(((u - v + 4) * 6) % 1 - 0.5);
      const wire = Math.min(a, b) < 0.06;
      o.r = o.g = o.b = wire ? 0.7 : 0;
      o.a = wire ? 1 : 0;
    }, { alpha: true }).map,
    alphaTest: 0.5,
    metalness: 0.9,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });
  SPECIAL.chainlink.userData.tile = [1.2, 1.2];
  SPECIAL.billboards = {};
  SPECIAL.logos = {};
  return SPECIAL;
}

export function getSpecial() {
  return special();
}

function billboardMat(kind) {
  const sp = special();
  if (!sp.billboards[kind]) {
    const tex = billboardTexture(kind);
    sp.billboards[kind] = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.55 });
    sp.billboards[kind].userData.tile = [1, 1];
  }
  return sp.billboards[kind];
}

function logoMat(text, fg, bg) {
  const sp = special();
  const k = text + fg + bg;
  if (!sp.logos[k]) {
    const tex = labelTexture(text, { w: 1024, h: 256, bg, fg, font: 'italic 900 150px Arial Black, Arial' });
    sp.logos[k] = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1, transparent: bg === 'rgba(0,0,0,0)', polygonOffset: true, polygonOffsetFactor: -2 });
    sp.logos[k].userData.tile = [1, 1];
  }
  return sp.logos[k];
}

function planeGeo(w, h) {
  return new THREE.PlaneGeometry(w, h);
}

// ---------- Architectural ----------
export function parapet(b, x0, z0, x1, z1, y, h = 1.0, t = 0.4) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const ry = Math.atan2(dx, dz);
  b.push((x0 + x1) / 2, y, (z0 + z1) / 2, ry);
  b.box(0, h / 2, 0, t, h, len, MAT.concreteTrim, { surface: 'concrete' });
  b.box(0, h + 0.06, 0, t + 0.14, 0.12, len + 0.14, MAT.metalDark, { collide: false });
  b.pop();
}

export function roofParapets(b, cx, cz, w, d, y, gaps = []) {
  const hw = w / 2;
  const hd = d / 2;
  const sides = [
    [cx - hw, cz - hd, cx + hw, cz - hd],
    [cx + hw, cz - hd, cx + hw, cz + hd],
    [cx + hw, cz + hd, cx - hw, cz + hd],
    [cx - hw, cz + hd, cx - hw, cz - hd],
  ];
  sides.forEach((s, i) => {
    if (gaps.includes(i)) {
      // split with a 6m opening in the middle
      const mx = (s[0] + s[2]) / 2;
      const mz = (s[1] + s[3]) / 2;
      const ux = (s[2] - s[0]) / Math.hypot(s[2] - s[0], s[3] - s[1]);
      const uz = (s[3] - s[1]) / Math.hypot(s[2] - s[0], s[3] - s[1]);
      parapet(b, s[0], s[1], mx - ux * 3, mz - uz * 3, y);
      parapet(b, mx + ux * 3, mz + uz * 3, s[2], s[3], y);
    } else parapet(b, s[0], s[1], s[2], s[3], y);
  });
}

export function railing(b, a, c, h = 1.05, mat = MAT.steel, collide = true) {
  const dir = new THREE.Vector3().subVectors(c, a);
  const len = dir.length();
  const n = Math.max(1, Math.round(len / 1.5));
  for (let i = 0; i <= n; i++) {
    const p = a.clone().lerp(c, i / n);
    b.beam(p, p.clone().add(V3(0, h, 0)), 0.035, mat, { round: true, seg: 6 });
  }
  b.beam(a.clone().add(V3(0, h, 0)), c.clone().add(V3(0, h, 0)), 0.045, mat, { round: true, seg: 8 });
  b.beam(a.clone().add(V3(0, h * 0.5, 0)), c.clone().add(V3(0, h * 0.5, 0)), 0.025, mat, { round: true, seg: 6 });
  if (collide) {
    const mid = a.clone().add(c).multiplyScalar(0.5);
    const ry = Math.atan2(dir.x, dir.z);
    b.push(mid.x, mid.y, mid.z, ry);
    b.colBox(0, h / 2, 0, 0.12, h, len, { grapple: true, surface: 'metal' });
    b.pop();
  }
}

export function acUnit(b, x, y, z, ry = 0, s = 1) {
  b.push(x, y, z, ry);
  const W = 1.8 * s;
  const H = 1.15 * s;
  const D = 1.2 * s;
  // skid rails
  b.box(0, 0.06, -D * 0.35, W + 0.2, 0.12, 0.14, MAT.metalDark, { collide: false });
  b.box(0, 0.06, D * 0.35, W + 0.2, 0.12, 0.14, MAT.metalDark, { collide: false });
  // housing
  b.box(0, 0.12 + H / 2, 0, W, H, D, MAT.metalWhite, { surface: 'metal' });
  // corner trims
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) b.box((sx * W) / 2, 0.12 + H / 2, (sz * D) / 2, 0.05, H + 0.02, 0.05, MAT.metal, { collide: false });
  // louvers on front
  for (let i = 0; i < 9; i++) {
    b.box(0, 0.25 + i * 0.1 * s, D / 2 + 0.02, W * 0.86, 0.025, 0.06, MAT.metal, { collide: false, rx: -0.5 });
  }
  // fan shroud and grille on top
  const fy = 0.12 + H;
  b.cyl(-W * 0.22, fy + 0.04, 0, 0.42 * s, 0.08, MAT.metalDark, { seg: 24 });
  for (let r = 1; r <= 4; r++) b.torus(-W * 0.22, fy + 0.09, 0, r * 0.1 * s, 0.008, MAT.steel, { tseg: 24, rseg: 4 });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI;
    b.box(-W * 0.22, fy + 0.09, 0, 0.84 * s, 0.012, 0.012, MAT.steel, { collide: false, ry: a });
  }
  // fan blades visible under grille
  for (let k = 0; k < 5; k++) {
    b.box(-W * 0.22, fy + 0.06, 0, 0.36 * s, 0.01, 0.1 * s, MAT.blackMetal, { collide: false, ry: (k / 5) * Math.PI * 2, rx: 0.3 });
  }
  b.cyl(-W * 0.22, fy + 0.08, 0, 0.06 * s, 0.05, MAT.metalDark, { seg: 10 });
  // second smaller fan
  b.cyl(W * 0.26, fy + 0.04, 0, 0.3 * s, 0.08, MAT.metalDark, { seg: 20 });
  for (let r = 1; r <= 3; r++) b.torus(W * 0.26, fy + 0.09, 0, r * 0.09 * s, 0.008, MAT.steel, { tseg: 20, rseg: 4 });
  // service panel + screws
  b.box(W / 2 + 0.01, 0.12 + H * 0.55, 0, 0.02, H * 0.6, D * 0.6, MAT.metal, { collide: false });
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) b.cyl(W / 2 + 0.025, 0.12 + H * 0.55 + sy * H * 0.26, sz * D * 0.26, 0.015, 0.01, MAT.chrome, { rz: Math.PI / 2, seg: 6 });
  // refrigerant lines
  b.cyl(-W / 2 - 0.08, 0.5, -0.2, 0.035, 0.8, MAT.copper, { seg: 8 });
  b.cyl(-W / 2 - 0.08, 0.5, -0.05, 0.05, 0.8, MAT.darkRubber, { seg: 8 });
  b.beam(V3(-W / 2 - 0.08, 0.9, -0.2), V3(-W / 2, 0.9, -0.2), 0.035, MAT.copper, { round: true });
  b.beam(V3(-W / 2 - 0.08, 0.1, -0.05), V3(-W / 2 - 0.08, 0.1, -0.9), 0.05, MAT.darkRubber, { round: true });
  // electrical disconnect box
  b.box(W / 2 + 0.25, 0.7, D * 0.3, 0.12, 0.35, 0.25, MAT.metal, { collide: false });
  b.beam(V3(W / 2 + 0.25, 0.5, D * 0.3), V3(W / 2 + 0.25, 0.05, D * 0.3), 0.02, MAT.steel, { round: true });
  b.pop();
}

export function turbineVent(b, x, y, z) {
  b.push(x, y, z);
  b.box(0, 0.05, 0, 0.7, 0.1, 0.7, MAT.metal, { collide: false });
  b.cyl(0, 0.35, 0, 0.16, 0.6, MAT.steel, { seg: 12 });
  // spinning turbine head (fins)
  b.sphere(0, 0.85, 0, 0.3, MAT.steel, { seg: 16, hseg: 10 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    b.box(Math.cos(a) * 0.29, 0.85, Math.sin(a) * 0.29, 0.02, 0.42, 0.12, MAT.steel, { collide: false, ry: -a + 0.6 });
  }
  b.cyl(0, 1.16, 0, 0.05, 0.06, MAT.steel, { seg: 8 });
  b.colBox(0, 0.6, 0, 0.6, 1.2, 0.6, { surface: 'metal' });
  b.pop();
}

export function mushroomVent(b, x, y, z, s = 1) {
  b.push(x, y, z);
  b.cyl(0, 0.04, 0, 0.35 * s, 0.08, MAT.metalDark, { seg: 16 });
  b.cyl(0, 0.5 * s, 0, 0.18 * s, 1.0 * s, MAT.metal, { seg: 14 });
  b.cyl(0, 1.05 * s, 0, 0.42 * s, 0.25 * s, MAT.metal, { rTop: 0.12 * s, rBot: 0.42 * s, seg: 18 });
  b.cyl(0, 0.93 * s, 0, 0.42 * s, 0.03, MAT.metalDark, { seg: 18 });
  b.colBox(0, 0.6 * s, 0, 0.5 * s, 1.2 * s, 0.5 * s, { surface: 'metal' });
  b.pop();
}

export function pipeRun(b, pts, r, mat = MAT.metalYellow, opts = {}) {
  for (let i = 0; i < pts.length - 1; i++) {
    b.beam(pts[i], pts[i + 1], r, mat, { round: true, seg: 10, collide: opts.collide });
    if (i > 0) b.sphere(pts[i].x, pts[i].y, pts[i].z, r * 1.02, mat, { seg: 10, hseg: 8 });
  }
  // flanges + supports
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const c = pts[i + 1];
    const len = a.distanceTo(c);
    const n = Math.floor(len / 3);
    for (let k = 1; k <= n; k++) {
      const p = a.clone().lerp(c, k / (n + 1));
      const dir = c.clone().sub(a).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir);
      const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      b.cyl(p.x, p.y, p.z, r * 1.35, 0.06, MAT.metalDark, { rx: e.x, ry: e.y, rz: e.z, seg: 12 });
      if (opts.supports && Math.abs(dir.y) < 0.3) {
        b.box(p.x, (p.y + opts.groundY) / 2, p.z, 0.08, p.y - opts.groundY, 0.08, MAT.metalDark, { collide: false });
        b.box(p.x, opts.groundY + 0.02, p.z, 0.3, 0.04, 0.3, MAT.metalDark, { collide: false });
      }
    }
  }
}

export function waterTower(b, x, y, z, s = 1) {
  b.push(x, y, z);
  const legH = 5 * s;
  const R = 2.4 * s;
  const tankH = 4.2 * s;
  // legs
  const legs = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    legs.push(V3(Math.cos(a) * R * 0.85, 0, Math.sin(a) * R * 0.85));
  }
  for (const l of legs) {
    b.beam(l, l.clone().setY(legH), 0.12, MAT.metalDark, { collide: true });
    b.box(l.x, 0.08, l.z, 0.5, 0.16, 0.5, MAT.concrete, { collide: false });
  }
  // cross bracing
  for (let i = 0; i < 4; i++) {
    const a = legs[i];
    const c = legs[(i + 1) % 4];
    for (const [h0, h1] of [
      [0.4, legH * 0.5],
      [legH * 0.5, legH - 0.1],
    ]) {
      b.beam(a.clone().setY(h0), c.clone().setY(h1), 0.025, MAT.steel, { round: true });
      b.beam(c.clone().setY(h0), a.clone().setY(h1), 0.025, MAT.steel, { round: true });
    }
    b.beam(a.clone().setY(legH * 0.5), c.clone().setY(legH * 0.5), 0.05, MAT.metalDark);
  }
  // platform with planks
  b.cyl(0, legH, 0, R + 0.5, 0.2, MAT.wood, { seg: 20, collide: true, surface: 'wood' });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const p = V3(Math.cos(a) * (R + 0.45), legH + 0.1, Math.sin(a) * (R + 0.45));
    b.beam(p, p.clone().setY(legH + 1.1), 0.025, MAT.steel, { round: true, seg: 6 });
  }
  b.torus(0, legH + 1.1, 0, R + 0.45, 0.035, MAT.steel, { tseg: 32, rseg: 6 });
  b.torus(0, legH + 0.6, 0, R + 0.45, 0.025, MAT.steel, { tseg: 32, rseg: 6 });
  // tank staves
  const sp = special();
  b.cyl(0, legH + 0.1 + tankH / 2, 0, R, tankH, sp.staves, { seg: 32, collide: true, surface: 'wood' });
  for (let i = 0; i < 6; i++) b.torus(0, legH + 0.5 + (i * (tankH - 0.6)) / 5, 0, R + 0.03, 0.04, MAT.rust, { tseg: 40, rseg: 6 });
  // conical roof
  b.cyl(0, legH + 0.1 + tankH + 0.7 * s, 0, 0.05, 1.4 * s, MAT.woodDark, { rTop: 0.08, rBot: R + 0.25, seg: 32 });
  b.sphere(0, legH + 0.1 + tankH + 1.45 * s, 0, 0.14, MAT.metalDark);
  // hatch
  b.box(R * 0.4, legH + tankH + 0.4 * s, 0, 0.6, 0.12, 0.6, MAT.woodDark, { collide: false, rz: -0.5 });
  // ladder
  ladder(b, R + 0.05, 0, 0, legH + tankH + 0.2, Math.PI / 2);
  // central pipe
  b.cyl(0, legH / 2, 0, 0.2, legH, MAT.metalDark, { seg: 12 });
  b.anchor(0, legH + tankH + 0.5, 0);
  b.pop();
}

export function ladder(b, x, y, z, h, ry = 0, w = 0.45) {
  b.push(x, y, z, ry);
  b.box(-w / 2, h / 2, 0, 0.05, h, 0.06, MAT.steel, { collide: false });
  b.box(w / 2, h / 2, 0, 0.05, h, 0.06, MAT.steel, { collide: false });
  for (let i = 0.3; i < h; i += 0.3) b.cyl(0, i, 0, 0.018, w, MAT.steel, { rz: Math.PI / 2, seg: 6 });
  b.pop();
}

export function antennaMast(b, x, y, z, h = 14) {
  b.push(x, y, z);
  const r = 0.55;
  const pts = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  for (const [px, pz] of pts) b.beam(V3(px, 0, pz), V3(px * 0.5, h, pz * 0.5), 0.04, MAT.metalRed, { round: true, seg: 6 });
  const step = 1.2;
  for (let yy = step; yy < h; yy += step) {
    const s0 = 1 - (yy - step) / h * 0.5;
    const s1 = 1 - yy / h * 0.5;
    for (let i = 0; i < 3; i++) {
      const [ax, az] = pts[i];
      const [cx, cz] = pts[(i + 1) % 3];
      b.beam(V3(ax * s1, yy, az * s1), V3(cx * s1, yy, cz * s1), 0.018, (Math.floor(yy / 2.4) % 2 ? MAT.metalWhite : MAT.metalRed), { round: true, seg: 5 });
      b.beam(V3(ax * s0, yy - step, az * s0), V3(cx * s1, yy, cz * s1), 0.014, MAT.steel, { round: true, seg: 4 });
    }
  }
  // antenna panels
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    b.box(Math.cos(a) * 0.55, h * 0.8, Math.sin(a) * 0.55, 0.12, 1.3, 0.35, MAT.white, { collide: false, ry: -a });
  }
  b.cyl(0, h + 1.2, 0, 0.03, 2.4, MAT.steel, { seg: 6 });
  b.sphere(0, h + 2.45, 0, 0.12, MAT.lampRed);
  b.sphere(0, h * 0.5, r * 0.75, 0.09, MAT.lampRed);
  b.world.addCylinder(b.wp(0, h / 2, 0), r * 0.8, h, null, { surface: 'metal' });
  b.anchor(0, h - 0.5, 0);
  b.anchor(0, h * 0.6, 0);
  b.pop();
}

export function satDish(b, x, y, z, ry = 0, s = 1) {
  b.push(x, y, z, ry);
  b.box(0, 0.1, 0, 0.8 * s, 0.2, 0.8 * s, MAT.concrete, { collide: false });
  b.cyl(0, 0.6 * s, 0, 0.06 * s, 1 * s, MAT.steel, { seg: 8 });
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push([t * 0.9 * s, t * t * 0.35 * s]);
  }
  pts.push([0.9 * s + 0.02, 0.36 * s]);
  b.lathe(pts, 0, 1.2 * s, 0.1, MAT.white, { rx: -1.1, seg: 28 });
  b.beam(V3(0, 1.2 * s, 0.1), V3(0, 1.5 * s, 0.8 * s), 0.02, MAT.steel, { round: true });
  b.cyl(0, 1.5 * s, 0.8 * s, 0.05, 0.15, MAT.metalDark, { rx: -1.1 });
  b.colBox(0, 0.8 * s, 0, 1.2 * s, 1.6 * s, 1.2 * s, { surface: 'metal' });
  b.pop();
}

export function billboard(b, x, y, z, ry, w = 10, h = 5, kind = 'cola', postH = 4) {
  b.push(x, y, z, ry);
  // I-beam posts
  for (const px of [-w * 0.3, w * 0.3]) {
    b.box(px, postH / 2 + h / 2, -0.6, 0.3, postH + h, 0.04, MAT.metalDark, { collide: true, surface: 'metal' });
    b.box(px - 0.13, postH / 2 + h / 2, -0.6, 0.04, postH + h, 0.3, MAT.metalDark, { collide: false });
    b.box(px + 0.13, postH / 2 + h / 2, -0.6, 0.04, postH + h, 0.3, MAT.metalDark, { collide: false });
    b.box(px, 0.1, -0.6, 0.8, 0.2, 0.8, MAT.concrete, { collide: false });
  }
  // back truss
  for (let i = 0; i <= 4; i++) {
    const yy = postH + (i / 4) * h;
    b.box(0, yy, -0.4, w, 0.08, 0.08, MAT.steel, { collide: false });
  }
  for (let i = 0; i < 6; i++) {
    const x0 = -w / 2 + (i / 6) * w;
    const x1 = -w / 2 + ((i + 1) / 6) * w;
    b.beam(V3(x0, postH, -0.4), V3(x1, postH + h, -0.4), 0.03, MAT.steel);
  }
  // panel frame + face
  b.box(0, postH + h / 2, -0.15, w + 0.3, h + 0.3, 0.3, MAT.metalDark, { surface: 'metal' });
  b.geo(planeGeo(w, h), billboardMat(kind), 0, postH + h / 2, 0.01, 0, 0, 0, 1, 1, 1, { shadow: false });
  // catwalk
  b.box(0, postH - 0.25, 0.5, w + 0.4, 0.06, 1.0, MAT.metal, { surface: 'metal' });
  railing(b, V3(-w / 2 - 0.2, postH - 0.22, 0.98), V3(w / 2 + 0.2, postH - 0.22, 0.98), 1.0, MAT.steel, false);
  // lamps
  for (let i = 0; i < 4; i++) {
    const lx = -w / 2 + ((i + 0.5) / 4) * w;
    b.beam(V3(lx, postH - 0.2, 0.9), V3(lx, postH + 0.3, 1.6), 0.03, MAT.steel, { round: true });
    b.box(lx, postH + 0.35, 1.6, 0.5, 0.15, 0.3, MAT.metalDark, { collide: false, rx: -0.6 });
    b.box(lx, postH + 0.3, 1.52, 0.42, 0.02, 0.22, MAT.lampWarm, { collide: false, rx: -0.6 });
  }
  b.anchor(-w * 0.4, postH + h + 0.1, -0.15);
  b.anchor(w * 0.4, postH + h + 0.1, -0.15);
  b.anchor(0, postH + h + 0.1, -0.15);
  b.pop();
}

export function stairHouse(b, x, y, z, ry = 0, w = 4, d = 3.2, h = 3) {
  b.push(x, y, z, ry);
  b.box(0, h / 2, 0, w, h, d, MAT.plaster, { surface: 'concrete' });
  b.box(0, h + 0.12, 0, w + 0.5, 0.24, d + 0.5, MAT.concreteTrim, { surface: 'concrete' });
  b.box(0, h + 0.27, 0, w + 0.55, 0.06, d + 0.55, MAT.metalDark, { collide: false });
  // door
  b.box(0, 1.1, d / 2 + 0.02, 1.15, 2.25, 0.06, MAT.metalDark, { collide: false });
  b.box(0, 1.08, d / 2 + 0.05, 0.95, 2.1, 0.04, MAT.metalGreen, { collide: false });
  b.box(0.36, 1.05, d / 2 + 0.09, 0.14, 0.04, 0.05, MAT.chrome, { collide: false });
  b.box(0, 1.7, d / 2 + 0.08, 0.6, 0.35, 0.02, MAT.steel, { collide: false });
  // light above door
  b.box(0, 2.45, d / 2 + 0.12, 0.3, 0.16, 0.16, MAT.metalDark, { collide: false });
  b.box(0, 2.38, d / 2 + 0.18, 0.22, 0.04, 0.1, MAT.lampWarm, { collide: false });
  // vent grille
  b.box(-w / 2 - 0.02, h * 0.6, 0, 0.04, 0.5, 0.8, MAT.metal, { collide: false });
  for (let i = 0; i < 6; i++) b.box(-w / 2 - 0.05, h * 0.6 - 0.2 + i * 0.08, 0, 0.03, 0.02, 0.76, MAT.metalDark, { collide: false, rz: 0.4 });
  // conduit down the side
  b.cyl(w / 2 + 0.06, h / 2, -d * 0.3, 0.03, h, MAT.steel, { seg: 6 });
  b.box(w / 2 + 0.1, 1.3, -d * 0.3, 0.12, 0.3, 0.22, MAT.metal, { collide: false });
  b.anchor(0, h + 0.3, 0);
  b.pop();
}

export function skylight(b, x, y, z, w = 3, d = 2) {
  b.push(x, y, z);
  b.box(0, 0.2, 0, w + 0.2, 0.4, d + 0.2, MAT.metal, { surface: 'metal' });
  const g = new THREE.CylinderGeometry(0.01, 1, 0.8, 4, 1, true);
  g.rotateY(Math.PI / 4);
  b.geo(g, MAT.glass, 0, 0.8, 0, 0, 0, 0, w * 0.7, 1, d * 0.7, { shadow: false });
  for (const a of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
    b.beam(V3(Math.cos(a) * w * 0.7, 0.4, Math.sin(a) * d * 0.7), V3(0, 1.2, 0), 0.03, MAT.metalDark);
  }
  b.colBox(0, 0.7, 0, w, 1.0, d, { surface: 'glass' });
  b.pop();
}

export function solarArray(b, x, y, z, rows = 2, cols = 4, ry = 0) {
  b.push(x, y, z, ry);
  const sp = special();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const px = (c - (cols - 1) / 2) * 1.1;
      const pz = r * 2.2;
      b.push(px, 0.6, pz, 0, -0.45);
      b.box(0, 0, 0, 1.0, 0.04, 1.65, MAT.steel, { collide: false });
      b.geo(planeGeo(0.94, 1.58), sp.solar, 0, 0.022, 0, -Math.PI / 2, 0, 0, 1, 1, 1, {});
      b.pop();
      b.box(px, 0.3, pz - 0.5, 0.05, 0.6, 0.05, MAT.steel, { collide: false });
      b.box(px, 0.55, pz + 0.5, 0.05, 1.1, 0.05, MAT.steel, { collide: false });
    }
    b.colBox(0, 0.6, r * 2.2, cols * 1.1, 1.2, 1.6, { surface: 'metal' });
  }
  b.pop();
}

export function helipad(b, x, y, z, r = 9) {
  b.push(x, y, z);
  b.cyl(0, 0.25, 0, r, 0.5, MAT.concreteDark, { seg: 40, collide: true });
  b.cyl(0, 0.505, 0, r - 0.6, 0.01, MAT.metalGreen, { seg: 40 });
  // yellow ring
  b.geo(new THREE.RingGeometry(r * 0.62, r * 0.7, 48), MAT.metalYellow, 0, 0.52, 0, -Math.PI / 2, 0, 0, 1, 1, 1, { shadow: false });
  b.geo(new THREE.RingGeometry(r - 0.5, r - 0.3, 48), MAT.metalWhite, 0, 0.52, 0, -Math.PI / 2, 0, 0, 1, 1, 1, { shadow: false });
  // H marking
  b.box(-1.4, 0.515, 0, 0.7, 0.02, 4.2, MAT.metalWhite, { collide: false });
  b.box(1.4, 0.515, 0, 0.7, 0.02, 4.2, MAT.metalWhite, { collide: false });
  b.box(0, 0.515, 0, 2.2, 0.02, 0.7, MAT.metalWhite, { collide: false });
  // edge lights
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    b.cyl(Math.cos(a) * (r - 0.2), 0.58, Math.sin(a) * (r - 0.2), 0.08, 0.1, i % 2 ? MAT.lampGreen : MAT.lampWhite, { seg: 8 });
  }
  // safety net frame
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    b.beam(V3(Math.cos(a) * r, 0.3, Math.sin(a) * r), V3(Math.cos(a) * (r + 1.4), 0.55, Math.sin(a) * (r + 1.4)), 0.03, MAT.steel);
  }
  b.geo(new THREE.RingGeometry(r, r + 1.4, 48, 1), special().chainlink, 0, 0.42, 0, -Math.PI / 2 + 0.0, 0, 0, 1, 1, 1, { shadow: false });
  b.pop();
}

export function crate(b, x, y, z, s = 1.2, ry = 0, mat = MAT.wood) {
  b.push(x, y, z, ry);
  b.box(0, s / 2, 0, s * 0.96, s * 0.96, s * 0.96, mat, { surface: 'wood' });
  const t = s * 0.08;
  const e = s / 2;
  const fm = MAT.woodDark;
  for (const sy of [-1, 1])
    for (const sz of [-1, 1]) {
      b.box(0, e + sy * (e - t / 2), sz * (e - t / 2), s, t, t, fm, { collide: false });
      b.box(sy * (e - t / 2), e, sz * (e - t / 2), t, s, t, fm, { collide: false });
      b.box(sz * (e - t / 2), e + sy * (e - t / 2), 0, t, t, s, fm, { collide: false });
    }
  // diagonal braces
  for (const sz of [-1, 1]) b.box(0, e, sz * (e + 0.005), s * 1.2, t * 0.9, t * 0.5, fm, { collide: false, rz: Math.PI / 4 });
  for (const sx of [-1, 1]) b.box(sx * (e + 0.005), e, 0, t * 0.5, t * 0.9, s * 1.2, fm, { collide: false, rx: Math.PI / 4 });
  b.pop();
}

export function drum(b, x, y, z, mat = MAT.metalBlue) {
  b.push(x, y, z);
  const pts = [[0, 0], [0.29, 0], [0.3, 0.02], [0.3, 0.28], [0.31, 0.3], [0.3, 0.32], [0.3, 0.58], [0.31, 0.6], [0.3, 0.62], [0.3, 0.86], [0.29, 0.88], [0.27, 0.89], [0, 0.89]];
  b.lathe(pts, 0, 0, 0, mat, { seg: 24 });
  b.cyl(0.15, 0.895, 0, 0.03, 0.02, MAT.metalDark, { seg: 8 });
  b.world.addCylinder(b.wp(0, 0.45, 0), 0.31, 0.9, null, { surface: 'metal' });
  b.pop();
}

export function lampPost(b, x, y, z, ry = 0, h = 6) {
  b.push(x, y, z, ry);
  b.cyl(0, 0.3, 0, 0.18, 0.6, MAT.concrete, { seg: 12 });
  b.cyl(0, h / 2, 0, 0.07, h, MAT.metalDark, { rTop: 0.06, rBot: 0.1, seg: 10, collide: true });
  b.beam(V3(0, h - 0.1, 0), V3(0.8, h + 0.25, 0), 0.04, MAT.metalDark, { round: true });
  b.beam(V3(0.8, h + 0.25, 0), V3(1.5, h + 0.2, 0), 0.04, MAT.metalDark, { round: true });
  b.box(1.65, h + 0.15, 0, 0.6, 0.14, 0.3, MAT.metalDark, { collide: false });
  b.box(1.65, h + 0.07, 0, 0.5, 0.03, 0.22, MAT.lampWarm, { collide: false });
  b.pop();
}

export function fireEscape(b, x, y, z, ry, floors = 4, floorH = 3.6, w = 4) {
  b.push(x, y, z, ry);
  const sp = special();
  for (let f = 0; f < floors; f++) {
    const py = f * floorH;
    // platform
    b.box(0, py, 0.7, w, 0.06, 1.4, MAT.metalDark, { visible: false, surface: 'metal' });
    b.geo(planeGeo(w, 1.4), sp.grilleMat, 0, py + 0.03, 0.7, -Math.PI / 2, 0, 0, 1, 1, 1, {});
    b.box(0, py - 0.05, 1.4, w, 0.1, 0.06, MAT.metalDark, { collide: false });
    b.box(0, py - 0.05, 0.02, w, 0.1, 0.06, MAT.metalDark, { collide: false });
    // brackets
    for (const sx of [-w / 2 + 0.2, w / 2 - 0.2]) b.beam(V3(sx, py - 0.8, 0), V3(sx, py - 0.05, 1.35), 0.03, MAT.metalDark);
    railing(b, V3(-w / 2, py, 1.38), V3(w / 2, py, 1.38), 1.0, MAT.metalDark, true);
    railing(b, V3(-w / 2, py, 0.05), V3(-w / 2, py, 1.38), 1.0, MAT.metalDark, false);
    // stairs to next platform
    if (f < floors - 1) {
      const dir = f % 2 ? -1 : 1;
      const x0 = dir * (w / 2 - 0.6);
      const x1 = -dir * (w / 2 - 1.6);
      const steps = 10;
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        b.box(x0 + (x1 - x0) * t, py + t * floorH, 1.0, 0.25, 0.04, 0.7, MAT.metalDark, { collide: false });
      }
      b.beam(V3(x0, py, 0.65), V3(x1, py + floorH, 0.65), 0.04, MAT.metalDark, { depth: 0.18 });
      b.beam(V3(x0, py, 1.35), V3(x1, py + floorH, 1.35), 0.04, MAT.metalDark, { depth: 0.18 });
      b.beam(V3(x0, py + 0.9, 1.35), V3(x1, py + floorH + 0.9, 1.35), 0.025, MAT.metalDark, { round: true });
    }
  }
  b.anchor(0, (floors - 1) * floorH + 1, 1.3);
  b.pop();
}

export function neonSign(b, x, y, z, ry, text, color, w = 6) {
  b.push(x, y, z, ry);
  const h = w / 4;
  b.box(0, 0, -0.1, w + 0.2, h + 0.2, 0.15, MAT.blackMetal, { collide: true, surface: 'metal' });
  const tex = neonTexture(text, color);
  const m = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 3.5, color: 0x000000, roughness: 0.5 });
  m.userData.tile = [1, 1];
  b.geo(planeGeo(w, h), m, 0, 0, -0.02, 0, 0, 0, 1, 1, 1, { shadow: false });
  for (const sx of [-w * 0.35, w * 0.35]) b.beam(V3(sx, -h / 2, -0.15), V3(sx, -h / 2 - 1.5, -0.15), 0.04, MAT.steel);
  b.pop();
}

export function bush(b, x, y, z, s = 1) {
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(1.4 * s, 1.4 * s);
    b.geo(g, MAT.leaves, x + rng.range(-0.3, 0.3) * s, y + 0.5 * s + rng.range(-0.1, 0.25) * s, z + rng.range(-0.3, 0.3) * s, rng.range(-0.6, 0.6), rng.range(0, Math.PI), rng.range(-0.6, 0.6), 1, 1, 1, {});
  }
}

export function planter(b, x, y, z, w = 3, d = 1.2) {
  b.push(x, y, z);
  b.box(0, 0.4, 0, w, 0.8, d, MAT.concreteTrim, { surface: 'concrete' });
  b.box(0, 0.78, 0, w - 0.2, 0.06, d - 0.2, MAT.woodDark, { collide: false });
  for (let i = 0; i < Math.ceil(w / 1.1); i++) bush(b, -w / 2 + 0.55 + i * 1.1, 0.7, rng.range(-0.15, 0.15), 0.9);
  b.pop();
}

export function bench(b, x, y, z, ry = 0) {
  b.push(x, y, z, ry);
  for (const sx of [-0.7, 0.7]) {
    b.box(sx, 0.22, 0, 0.06, 0.44, 0.45, MAT.blackMetal, { collide: false });
    b.box(sx, 0.62, -0.22, 0.06, 0.45, 0.05, MAT.blackMetal, { collide: false, rx: -0.15 });
  }
  for (let i = 0; i < 3; i++) b.box(0, 0.45, -0.15 + i * 0.15, 1.7, 0.04, 0.12, MAT.wood, { collide: false });
  for (let i = 0; i < 2; i++) b.box(0, 0.6 + i * 0.16, -0.25, 1.7, 0.1, 0.03, MAT.wood, { collide: false, rx: -0.15 });
  b.colBox(0, 0.4, 0, 1.6, 0.8, 0.5, { surface: 'wood' });
  b.pop();
}

// ---------- Lattice tower crane ----------
function lattice(b, a, c, w, mat, opts = {}) {
  // square lattice beam from a to c (local), width w
  const dir = new THREE.Vector3().subVectors(c, a);
  const len = dir.length();
  dir.normalize();
  const up = Math.abs(dir.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
  const s1 = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(w / 2);
  const s2 = new THREE.Vector3().crossVectors(dir, s1).normalize().multiplyScalar(w / 2);
  const corners = [s1.clone().add(s2), s1.clone().sub(s2), s1.clone().negate().sub(s2), s1.clone().negate().add(s2)];
  const chord = opts.chord || 0.07;
  for (const k of corners) b.beam(a.clone().add(k), c.clone().add(k), chord, mat);
  const step = opts.step || w;
  const n = Math.max(1, Math.round(len / step));
  for (let i = 0; i <= n; i++) {
    const p = a.clone().addScaledVector(dir, (i / n) * len);
    for (let k = 0; k < 4; k++) b.beam(p.clone().add(corners[k]), p.clone().add(corners[(k + 1) % 4]), chord * 0.6, mat);
    if (i < n) {
      const p2 = a.clone().addScaledVector(dir, ((i + 1) / n) * len);
      for (let k = 0; k < 4; k++) {
        const from = i % 2 ? corners[k] : corners[(k + 1) % 4];
        const to = i % 2 ? corners[(k + 1) % 4] : corners[k];
        b.beam(p.clone().add(from), p2.clone().add(to), chord * 0.45, mat, { round: true, seg: 5 });
      }
    }
  }
}

export function towerCrane(b, x, y, z, ry = 0, mastH = 40, jibLen = 50) {
  b.push(x, y, z, ry);
  const mat = MAT.metalYellow;
  b.box(0, 0.6, 0, 5, 1.2, 5, MAT.concrete, { surface: 'concrete' });
  lattice(b, V3(0, 1.2, 0), V3(0, mastH, 0), 2.0, mat, { step: 2.0, chord: 0.09 });
  b.world.addBox(b.wp(0, (mastH + 1.2) / 2, 0), V3(2.2, mastH - 1.2, 2.2), b.worldQuat(), { surface: 'metal' });
  // slewing ring + cab
  b.cyl(0, mastH + 0.3, 0, 1.4, 0.6, MAT.metalDark, { seg: 24 });
  b.box(0, mastH + 1.0, 0, 3.2, 0.8, 3.2, mat, { surface: 'metal' });
  b.push(1.9, mastH + 1.4, 1.2);
  b.box(0, 1.0, 0, 1.6, 2.0, 1.6, MAT.metalWhite, { surface: 'metal' });
  b.box(0.81, 1.15, 0, 0.02, 1.2, 1.3, MAT.glass, { collide: false, shadow: false });
  b.box(0, 1.15, 0.81, 1.3, 1.2, 0.02, MAT.glass, { collide: false, shadow: false });
  b.box(0, 2.05, 0, 1.7, 0.1, 1.7, MAT.metalDark, { collide: false });
  b.pop();
  // apex tower
  const apexH = 8;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.beam(V3(sx * 1.2, mastH + 1.4, sz * 1.2), V3(sx * 0.3, mastH + apexH, sz * 0.3), 0.08, mat);
  b.box(0, mastH + apexH, 0, 0.9, 0.5, 0.9, mat, { collide: false });
  b.sphere(0, mastH + apexH + 0.45, 0, 0.15, MAT.lampRed);
  // jib (triangular lattice)
  const jy = mastH + 1.4;
  const j0 = -1.6;
  const j1 = jibLen;
  const jw = 1.6;
  const jh = 2.0;
  b.beam(V3(j0, jy, -jw / 2), V3(j1, jy, -jw / 2), 0.08, mat);
  b.beam(V3(j0, jy, jw / 2), V3(j1, jy, jw / 2), 0.08, mat);
  b.beam(V3(j0, jy + jh, 0), V3(j1 - 1, jy + 0.4, 0), 0.08, mat);
  const n = Math.round((j1 - j0) / 2);
  for (let i = 0; i <= n; i++) {
    const px = j0 + (i / n) * (j1 - j0);
    const top = jy + jh - (jh - 0.4) * ((px - j0) / (j1 - j0));
    b.beam(V3(px, jy, -jw / 2), V3(px, jy, jw / 2), 0.04, mat);
    if (i < n) {
      const px2 = j0 + ((i + 1) / n) * (j1 - j0);
      const top2 = jy + jh - (jh - 0.4) * ((px2 - j0) / (j1 - j0));
      b.beam(V3(px, jy, -jw / 2), V3(px2, top2, 0), 0.035, mat, { round: true, seg: 5 });
      b.beam(V3(px, jy, jw / 2), V3(px2, top2, 0), 0.035, mat, { round: true, seg: 5 });
      b.beam(V3(px, top, 0), V3(px2, jy, -jw / 2), 0.03, mat, { round: true, seg: 5 });
    }
  }
  // walkway on jib
  b.box((j0 + j1) / 2, jy + 0.06, 0, j1 - j0, 0.05, 0.6, MAT.metalDark, { collide: false });
  b.world.addBox(b.wp((j0 + j1) / 2, jy + 0.8, 0), V3(j1 - j0, 2.0, jw + 0.4), b.worldQuat(), { surface: 'metal' });
  b.sphere(j1 - 0.3, jy + 0.6, 0, 0.12, MAT.lampRed);
  // counter jib + counterweights
  const cj = 14;
  b.box(-cj / 2 - 1.6, jy + 0.2, 0, cj, 0.4, 2.2, mat, { surface: 'metal' });
  railing(b, V3(-cj - 1.6, jy + 0.4, 1.1), V3(-1.6, jy + 0.4, 1.1), 1.0, MAT.steel, false);
  railing(b, V3(-cj - 1.6, jy + 0.4, -1.1), V3(-1.6, jy + 0.4, -1.1), 1.0, MAT.steel, false);
  for (let i = 0; i < 4; i++) b.box(-cj - 0.6 + i * 1.05, jy - 1.0, 0, 1.0, 2.2, 2.0, MAT.concreteDark, { surface: 'concrete' });
  b.box(-8, jy + 1.0, 0, 2.2, 1.6, 1.8, MAT.metalWhite, { surface: 'metal' });
  // tie cables
  b.beam(V3(0, mastH + apexH, 0), V3(j1 * 0.65, jy + jh * 0.4, 0), 0.025, MAT.steel, { round: true, seg: 4 });
  b.beam(V3(0, mastH + apexH, 0), V3(-cj, jy + 0.4, 0), 0.025, MAT.steel, { round: true, seg: 4 });
  // trolley + hook block
  const tx = j1 * 0.55;
  b.box(tx, jy - 0.25, 0, 1.2, 0.4, 1.8, MAT.metalDark, { collide: false });
  const hookY = jy - 14;
  b.beam(V3(tx - 0.2, jy - 0.4, 0), V3(tx - 0.2, hookY + 0.8, 0), 0.02, MAT.steel, { round: true, seg: 4 });
  b.beam(V3(tx + 0.2, jy - 0.4, 0), V3(tx + 0.2, hookY + 0.8, 0), 0.02, MAT.steel, { round: true, seg: 4 });
  b.box(tx, hookY + 0.4, 0, 0.8, 0.9, 0.5, MAT.metalYellow, { surface: 'metal' });
  b.torus(tx, hookY - 0.3, 0, 0.3, 0.07, MAT.metalDark, { arc: Math.PI * 1.5, rx: 0, rz: Math.PI * 0.75 });
  b.anchor(tx, hookY + 0.4, 0);
  for (let px = 6; px < j1; px += 6) b.anchor(px, jy - 0.1, 0);
  for (let py = 8; py < mastH; py += 8) b.anchor(0, py, 1.1);
  b.pop();
}

// ---------- Shipping container ----------
const LOGOS = [
  ['WOBBLE LINES', '#ffffff'],
  ['GELCO', '#ffffff'],
  ['SPLATCO', '#ffe066'],
  ['MAERSQUISH', '#ffffff'],
  ['GOOPSHIP', '#ffffff'],
];
const CONTAINER_MATS = new Map();
function containerMat(color) {
  const k = new THREE.Color(color).getHex();
  if (!CONTAINER_MATS.has(k)) CONTAINER_MATS.set(k, MAT.container(k));
  return CONTAINER_MATS.get(k);
}

export function container(b, x, y, z, ry, color, logoIdx = 0, opts = {}) {
  b.push(x, y, z, ry);
  const L = 12.19;
  const H = 2.59;
  const W = 2.44;
  const body = containerMat(color);
  const frame = containerMat(new THREE.Color(color).multiplyScalar(0.7).getHex());
  // walls (corrugated)
  b.box(0, H / 2, W / 2 - 0.05, L - 0.3, H - 0.3, 0.1, body, { collide: false });
  b.box(0, H / 2, -W / 2 + 0.05, L - 0.3, H - 0.3, 0.1, body, { collide: false });
  b.box(0, H - 0.06, 0, L - 0.3, 0.1, W - 0.2, body, { collide: false });
  b.box(-L / 2 + 0.08, H / 2, 0, 0.1, H - 0.3, W - 0.3, body, { collide: false });
  // rails
  for (const yy of [0.08, H - 0.08]) for (const sz of [-1, 1]) b.box(0, yy, (sz * (W - 0.16)) / 2, L, 0.16, 0.16, frame, { collide: false });
  for (const sx of [-1, 1]) for (const yy of [0.08, H - 0.08]) b.box((sx * (L - 0.16)) / 2, yy, 0, 0.16, 0.16, W, frame, { collide: false });
  // corner posts + castings
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      b.box((sx * (L - 0.2)) / 2, H / 2, (sz * (W - 0.2)) / 2, 0.2, H, 0.2, frame, { collide: false });
      for (const yy of [0.09, H - 0.09]) b.box((sx * (L - 0.18)) / 2, yy, (sz * (W - 0.18)) / 2, 0.19, 0.19, 0.19, MAT.metalDark, { collide: false });
    }
  // door end
  const dx = L / 2 - 0.06;
  b.box(dx, H / 2, -W / 4, 0.06, H - 0.32, W / 2 - 0.04, body, { collide: false });
  b.box(dx, H / 2, W / 4, 0.06, H - 0.32, W / 2 - 0.04, body, { collide: false });
  for (const bz of [-0.85, -0.35, 0.35, 0.85]) {
    b.cyl(dx + 0.07, H / 2, bz, 0.025, H - 0.35, MAT.steel, { seg: 6 });
    b.box(dx + 0.09, H * 0.45, bz + 0.12, 0.04, 0.05, 0.28, MAT.steel, { collide: false });
    for (const yy of [0.25, H - 0.25]) b.box(dx + 0.07, yy, bz, 0.08, 0.1, 0.1, MAT.metalDark, { collide: false });
  }
  for (const sz of [-1, 1]) for (const yy of [0.5, H / 2, H - 0.5]) b.box(dx + 0.04, yy, sz * (W / 2 - 0.12), 0.08, 0.14, 0.1, MAT.metalDark, { collide: false });
  // logo panels on both sides
  const [txt, fg] = LOGOS[logoIdx % LOGOS.length];
  const lm = logoMat(txt, fg, 'rgba(0,0,0,0)');
  b.geo(planeGeo(6.5, 1.6), lm, 0, H * 0.58, W / 2 + 0.06, 0, 0, 0, 1, 1, 1, { shadow: false });
  b.geo(planeGeo(6.5, 1.6), lm, 0, H * 0.58, -W / 2 - 0.06, 0, Math.PI, 0, 1, 1, 1, { shadow: false });
  if (opts.collide !== false) b.colBox(0, H / 2, 0, L, H, W, { surface: 'metal' });
  b.pop();
}

export const CONTAINER_COLORS = [0xb8322a, 0x2a5d9e, 0x3d7a4c, 0xd88a1c, 0x8a8f96, 0x5a2d82, 0x1f7a8c, 0xc9b037];

// ---------- Industrial / dock ----------
export function bollard(b, x, y, z) {
  b.push(x, y, z);
  b.lathe([[0, 0], [0.32, 0], [0.32, 0.08], [0.2, 0.12], [0.18, 0.5], [0.26, 0.6], [0.28, 0.7], [0, 0.72]], 0, 0, 0, MAT.blackMetal, { seg: 20 });
  b.world.addCylinder(b.wp(0, 0.36, 0), 0.3, 0.72, null, { surface: 'metal' });
  b.pop();
}

export function forklift(b, x, y, z, ry = 0) {
  b.push(x, y, z, ry);
  const Y = MAT.metalYellow;
  b.box(0, 0.75, 0, 1.2, 0.8, 2.2, Y, { surface: 'metal' });
  b.box(0, 0.9, -1.15, 1.2, 1.0, 0.5, MAT.metalDark, { collide: false });
  // overhead guard
  for (const sx of [-0.55, 0.55]) {
    b.box(sx, 1.65, 0.6, 0.06, 1.3, 0.06, MAT.blackMetal, { collide: false });
    b.box(sx, 1.65, -0.6, 0.06, 1.3, 0.06, MAT.blackMetal, { collide: false });
  }
  b.box(0, 2.3, 0, 1.2, 0.06, 1.3, MAT.blackMetal, { collide: false });
  for (let i = -2; i <= 2; i++) b.box(i * 0.2, 2.32, 0, 0.04, 0.04, 1.25, MAT.blackMetal, { collide: false });
  // seat + wheel
  b.box(0, 1.3, -0.3, 0.5, 0.15, 0.5, MAT.darkRubber, { collide: false });
  b.box(0, 1.6, -0.52, 0.5, 0.5, 0.12, MAT.darkRubber, { collide: false, rx: -0.15 });
  b.torus(0, 1.65, 0.45, 0.18, 0.025, MAT.darkRubber, { rx: -1.0 });
  b.cyl(0, 1.45, 0.5, 0.025, 0.4, MAT.blackMetal, { rx: -0.5 });
  // mast & forks
  for (const sx of [-0.4, 0.4]) b.box(sx, 1.4, 1.2, 0.1, 2.6, 0.15, MAT.metalDark, { collide: false });
  b.box(0, 0.5, 1.3, 0.9, 0.5, 0.06, MAT.metalDark, { collide: false });
  for (const sx of [-0.3, 0.3]) b.box(sx, 0.2, 1.85, 0.12, 0.05, 1.1, MAT.metalDark, { collide: false });
  // wheels
  for (const [wz, r] of [[0.75, 0.33], [-0.75, 0.28]])
    for (const sx of [-0.62, 0.62]) {
      b.cyl(sx, r, wz, r, 0.25, MAT.rubber, { rz: Math.PI / 2, seg: 18 });
      b.cyl(sx * 1.03, r, wz, r * 0.55, 0.26, MAT.metalDark, { rz: Math.PI / 2, seg: 12 });
    }
  b.box(0.4, 1.2, 1.12, 0.12, 0.12, 0.05, MAT.lampWhite, { collide: false });
  b.box(-0.4, 1.2, 1.12, 0.12, 0.12, 0.05, MAT.lampWhite, { collide: false });
  b.pop();
}

export function pallet(b, x, y, z, ry = 0, load = true) {
  b.push(x, y, z, ry);
  for (let i = 0; i < 5; i++) b.box(-0.5 + i * 0.25, 0.13, 0, 0.18, 0.03, 1.2, MAT.wood, { collide: false });
  for (const sz of [-0.5, 0, 0.5]) b.box(0, 0.06, sz, 1.2, 0.1, 0.12, MAT.wood, { collide: false });
  if (load) {
    for (let i = 0; i < 4; i++) {
      const sx = (i % 2) - 0.5;
      const sz = Math.floor(i / 2) - 0.5;
      b.box(sx * 0.55, 0.45, sz * 0.55, 0.52, 0.6, 0.52, MAT.plaster, { collide: false });
    }
    b.box(0, 0.45, 0, 1.13, 0.62, 1.13, MAT.glass, { collide: false, shadow: false });
  }
  b.colBox(0, load ? 0.4 : 0.08, 0, 1.2, load ? 0.8 : 0.16, 1.2, { surface: 'wood' });
  b.pop();
}

export function fence(b, a, c, h = 2.2) {
  const dir = c.clone().sub(a);
  const len = dir.length();
  const ry = Math.atan2(dir.x, dir.z);
  const n = Math.max(1, Math.round(len / 2.5));
  for (let i = 0; i <= n; i++) {
    const p = a.clone().lerp(c, i / n);
    b.cyl(p.x, p.y + h / 2, p.z, 0.04, h, MAT.steel, { seg: 6 });
  }
  const mid = a.clone().add(c).multiplyScalar(0.5);
  const g = new THREE.PlaneGeometry(len, h);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / 1.2, (uv.getY(i) * h) / 1.2);
  b.geo(g, special().chainlink, mid.x, mid.y + h / 2, mid.z, 0, ry + Math.PI / 2, 0, 1, 1, 1, {});
  b.beam(a.clone().setY(a.y + h), c.clone().setY(c.y + h), 0.03, MAT.steel, { round: true });
  b.push(mid.x, mid.y, mid.z, ry);
  b.colBox(0, h / 2, 0, 0.1, h, len, { surface: 'metal' });
  b.pop();
}

export function gantryCrane(b, x, y, z, ry = 0, color = MAT.metalBlue) {
  // ship-to-shore crane: legs on quay, boom reaching out over the water (+z)
  b.push(x, y, z, ry);
  const legH = 26;
  const span = 16;
  const gauge = 14;
  for (const sx of [-span / 2, span / 2])
    for (const sz of [-gauge / 2, gauge / 2]) {
      b.box(sx, legH / 2, sz, 1.2, legH, 1.2, color, { surface: 'metal' });
      b.box(sx, 0.6, sz, 2.6, 1.2, 1.6, MAT.metalDark, { surface: 'metal' });
      for (const wz of [-0.5, 0.5]) b.cyl(sx, 0.35, sz + wz, 0.3, 0.6, MAT.blackMetal, { rz: Math.PI / 2 });
    }
  // sill beams + portal
  for (const sx of [-span / 2, span / 2]) {
    b.box(sx, 8, 0, 0.9, 0.9, gauge, color, { surface: 'metal' });
    b.beam(V3(sx, 1.5, -gauge / 2), V3(sx, legH - 2, gauge / 2), 0.3, color);
    b.beam(V3(sx, 1.5, gauge / 2), V3(sx, legH - 2, -gauge / 2), 0.3, color);
  }
  b.box(0, legH, -gauge / 2, span + 1.2, 1.4, 1.4, color, { surface: 'metal' });
  b.box(0, legH, gauge / 2, span + 1.2, 1.4, 1.4, color, { surface: 'metal' });
  // boom (two box girders) from back to far out over water
  const bz0 = -gauge / 2 - 14;
  const bz1 = gauge / 2 + 34;
  const by = legH + 2;
  for (const sx of [-3, 3]) {
    b.box(sx, by, (bz0 + bz1) / 2, 1.0, 2.2, bz1 - bz0, color, { surface: 'metal' });
    // rail on top
    b.box(sx, by + 1.15, (bz0 + bz1) / 2, 0.15, 0.1, bz1 - bz0, MAT.steel, { collide: false });
  }
  for (let zz = bz0; zz <= bz1; zz += 4) b.box(0, by - 0.9, zz, 6, 0.3, 0.3, color, { collide: false });
  // apex A-frame + stays
  b.beam(V3(-span / 2, legH + 0.7, 0), V3(0, legH + 14, -2), 0.5, color);
  b.beam(V3(span / 2, legH + 0.7, 0), V3(0, legH + 14, -2), 0.5, color);
  b.box(0, legH + 14, -2, 2, 1.5, 1.5, color, { surface: 'metal' });
  b.beam(V3(0, legH + 14, -2), V3(-3, by + 1, bz1 - 6), 0.08, MAT.steel, { round: true });
  b.beam(V3(0, legH + 14, -2), V3(3, by + 1, bz1 - 6), 0.08, MAT.steel, { round: true });
  b.beam(V3(0, legH + 14, -2), V3(-3, by + 1, gauge / 2 + 10), 0.08, MAT.steel, { round: true });
  b.beam(V3(0, legH + 14, -2), V3(3, by + 1, gauge / 2 + 10), 0.08, MAT.steel, { round: true });
  b.beam(V3(0, legH + 14, -2), V3(0, by + 1, bz0), 0.08, MAT.steel, { round: true });
  // machinery house at back
  b.push(0, by + 3, bz0 + 6);
  b.box(0, 0, 0, 8, 4.2, 9, MAT.metalWhite, { surface: 'metal' });
  for (let i = 0; i < 6; i++) b.box(4.02, -0.5 + i * 0.25, -2, 0.04, 0.05, 3, MAT.metalDark, { collide: false, rz: 0.4 });
  b.box(0, 2.2, 0, 8.4, 0.2, 9.4, MAT.metalDark, { collide: false });
  b.pop();
  // trolley + cab out over water
  const tz = gauge / 2 + 18;
  b.box(0, by - 1.6, tz, 7, 1.2, 4, MAT.metalDark, { surface: 'metal' });
  b.push(-2.2, by - 3.6, tz);
  b.box(0, 0, 0, 2.2, 2.4, 2.4, MAT.metalWhite, { surface: 'metal' });
  b.box(0, -0.2, 1.21, 1.9, 1.5, 0.02, MAT.glass, { collide: false, shadow: false });
  b.box(0, -1.21, 0, 1.9, 0.02, 1.9, MAT.glass, { collide: false, shadow: false });
  b.pop();
  // spreader hanging on cables
  const sy = by - 16;
  for (const sx of [-1.5, 1.5]) for (const sz of [-1, 1]) b.beam(V3(sx, by - 2.2, tz + sz), V3(sx * 1.6, sy + 0.5, tz + sz * 1.5), 0.03, MAT.steel, { round: true, seg: 4 });
  b.box(0, sy, tz, 12.4, 0.6, 2.6, MAT.metalYellow, { surface: 'metal' });
  // stairs up one leg
  for (let i = 0; i < 12; i++) b.box(span / 2 + 1.2, 2 + i * 2, -gauge / 2 + (i % 2 ? 1.2 : -1.2), 1.2, 0.08, 1.4, MAT.metalDark, { surface: 'metal' });
  // warning lights
  b.sphere(0, legH + 14.9, -2, 0.2, MAT.lampRed);
  b.sphere(0, by + 1.3, bz1 - 0.5, 0.2, MAT.lampRed);
  for (let zz = bz0 + 4; zz < bz1; zz += 6) b.anchor(0, by - 1.2, zz);
  b.anchor(0, legH + 14, -2);
  b.pop();
}

// Lofted ship hull
function hullGeometry(L, B, D, flare = 0.15) {
  const stations = 40;
  const ring = 14;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations; // 0 stern -> 1 bow
    const x = (t - 0.5) * L;
    // half-breadth profile
    let hb = B / 2;
    if (t > 0.7) hb *= Math.max(0, Math.cos(Math.min(1, (t - 0.7) / 0.3) * Math.PI * 0.5)) ** 0.7 + 0.015;
    if (t < 0.08) hb *= 0.85 + (t / 0.08) * 0.15;
    const keel = t > 0.85 ? D * (0.2 + 0.8 * (1 - (t - 0.85) / 0.15)) : D;
    for (let j = 0; j <= ring; j++) {
      const a = (j / ring) * Math.PI; // 0..pi around bottom
      const s = Math.sin(a);
      const c = Math.cos(a);
      // U shaped section: flat bottom, rounded bilge, flared top
      const yy = -keel * Math.pow(Math.max(0, s), 0.25);
      const zz = c * hb * (1 + flare * (1 - s));
      pos.push(x, yy + D, zz);
      uv.push(t * L / 4, j / ring * (D * 2 + B) / 4);
    }
  }
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ring; j++) {
      const a = i * (ring + 1) + j;
      const b2 = a + ring + 1;
      idx.push(a, b2, a + 1, b2, b2 + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function cargoShip(b, x, y, z, ry = 0) {
  // y = waterline height; deck at y + 7
  b.push(x, y, z, ry);
  const L = 90;
  const B = 16;
  const D = 11;
  const hull = hullGeometry(L, B, D);
  b.geo(hull, MAT.metalBlue, 0, -4, 0, 0, 0, 0, 1, 1, 1, {});
  const boot = hullGeometry(L * 0.995, B * 0.99, D);
  b.geo(boot, MAT.metalRed, 0, -4.6, 0, 0, 0, 0, 1, 1, 1, {});
  const deckY = 7;
  // deck plate & colliders
  b.box(-L * 0.06, deckY - 0.2, 0, L * 0.78, 0.4, B - 0.4, MAT.metalGreen, { surface: 'metal' });
  b.box(L * 0.37, deckY - 0.2, 0, L * 0.12, 0.4, B * 0.6, MAT.metalGreen, { surface: 'metal' });
  b.colBox(0, 1, 0, L * 0.85, 12, B - 0.6, { surface: 'metal' });
  // bulwark / railings
  railing(b, V3(-L * 0.45, deckY, B / 2 - 0.3), V3(L * 0.32, deckY, B / 2 - 0.3), 1.1, MAT.metalWhite, true);
  railing(b, V3(-L * 0.45, deckY, -B / 2 + 0.3), V3(L * 0.32, deckY, -B / 2 + 0.3), 1.1, MAT.metalWhite, true);
  // forecastle
  b.box(L * 0.4, deckY + 1.2, 0, L * 0.12, 2.4, B * 0.55, MAT.metalWhite, { surface: 'metal' });
  b.cyl(L * 0.42, deckY + 2.6, 0, 0.3, 0.6, MAT.metalDark, { seg: 10 });
  // superstructure at stern
  b.push(-L * 0.38, deckY, 0);
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const w = 11 - i * 0.6;
    b.box(0, 1.4 + i * 2.8, 0, 9 - i * 0.4, 2.8, w, MAT.facadeWhite, { surface: 'metal', uvOffset: [0, i * 0.12] });
    b.box(0, 2.85 + i * 2.8, 0, 9.4 - i * 0.4, 0.12, w + 0.4, MAT.metalWhite, { collide: false });
  }
  // bridge with wings
  b.box(0, 1.4 + tiers * 2.8, 0, 6, 2.8, B + 2, MAT.metalWhite, { surface: 'metal' });
  b.box(3.02, 1.6 + tiers * 2.8, 0, 0.04, 1.4, B + 1.6, MAT.glass, { collide: false, shadow: false });
  b.box(0, 2.9 + tiers * 2.8, 0, 6.4, 0.15, B + 2.4, MAT.metalDark, { collide: false });
  // radar mast
  b.cyl(-1, 4.4 + tiers * 2.8, 0, 0.15, 3, MAT.metalWhite, { seg: 8 });
  b.box(-1, 5.9 + tiers * 2.8, 0, 0.3, 0.12, 3.5, MAT.metalWhite, { collide: false });
  b.sphere(-1, 6.2 + tiers * 2.8, 1.2, 0.25, MAT.white);
  // funnel
  b.box(-6.2, 6 + tiers * 2.8 * 0.6, 0, 3.2, 8, 3.8, MAT.metalWhite, { surface: 'metal' });
  b.box(-6.2, 8.5 + tiers * 2.8 * 0.6, 0, 3.24, 1.2, 3.84, MAT.metalRed, { collide: false });
  b.box(-6.2, 10.05 + tiers * 2.8 * 0.6, 0, 3.0, 0.1, 3.6, MAT.blackMetal, { collide: false });
  // lifeboats on davits
  for (const sz of [-1, 1]) {
    b.sphere(0, 6.5, sz * (B / 2 + 0.6), 1.1, MAT.plastic(0xff6a00), { sx: 3.0, sy: 0.7, sz: 0.9 });
    b.box(0, 7.1, sz * (B / 2 + 0.6), 4.5, 0.4, 1.2, MAT.white, { collide: false });
    for (const dx of [-2, 2]) b.beam(V3(dx, 5.5, sz * (B / 2 - 0.5)), V3(dx, 8, sz * (B / 2 + 0.7)), 0.08, MAT.metalWhite);
  }
  b.anchor(0, 3 + tiers * 2.8, B / 2 + 1);
  b.anchor(0, 3 + tiers * 2.8, -B / 2 - 1);
  b.anchor(-6.2, 10 + tiers * 2.8 * 0.6, 0);
  b.pop();
  // hatch covers + containers
  for (let i = 0; i < 4; i++) {
    const hx = -L * 0.22 + i * 14;
    b.box(hx, deckY + 0.35, 0, 12.6, 0.7, B - 3, MAT.metalGreen, { surface: 'metal' });
  }
  b.pop();
}

export function warehouse(b, x, y, z, ry, w = 20, d = 14, h = 8) {
  b.push(x, y, z, ry);
  const wall = containerMat(0xb7bcc2);
  b.box(0, h / 2, d / 2, w, h, 0.3, wall, { surface: 'metal' });
  b.box(0, h / 2, -d / 2, w, h, 0.3, wall, { surface: 'metal' });
  b.box(w / 2, h / 2, 0, 0.3, h, d, wall, { surface: 'metal' });
  b.box(-w / 2, h / 2, 0, 0.3, h, d, wall, { surface: 'metal' });
  // pitched roof
  const pitch = 0.22;
  const rl = d / 2 / Math.cos(pitch) + 0.6;
  b.box(0, h + Math.tan(pitch) * d * 0.25, d / 4, w + 0.8, 0.25, rl, containerMat(0x7d8a96), { rx: pitch, surface: 'metal' });
  b.box(0, h + Math.tan(pitch) * d * 0.25, -d / 4, w + 0.8, 0.25, rl, containerMat(0x7d8a96), { rx: -pitch, surface: 'metal' });
  // gable fills
  const gable = new THREE.BufferGeometry();
  const gh = Math.tan(pitch) * d / 2;
  gable.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -d / 2, 0, 0, d / 2, 0, gh, 0], 3));
  gable.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, d / 4, 0, d / 8, gh / 2.6], 2));
  gable.computeVertexNormals();
  b.geo(gable.clone(), wall, w / 2 + 0.02, h, 0, 0, 0, 0, 1, 1, 1, {});
  b.geo(gable, wall, -w / 2 - 0.02, h, 0, 0, Math.PI, 0, 1, 1, 1, {});
  // roller doors
  for (const dx of [-w * 0.25, w * 0.25]) {
    b.box(dx, 2.6, d / 2 + 0.16, 4.4, 5.2, 0.06, MAT.metal, { collide: false });
    for (let i = 0; i < 24; i++) b.box(dx, 0.15 + i * 0.21, d / 2 + 0.2, 4.3, 0.03, 0.03, MAT.metalDark, { collide: false });
    b.box(dx, 5.4, d / 2 + 0.3, 4.8, 0.5, 0.5, MAT.metalDark, { collide: false });
  }
  // window strip
  b.box(0, h - 1.2, -d / 2 - 0.16, w - 2, 0.9, 0.04, MAT.glass, { collide: false, shadow: false });
  // sign
  const sm = logoMat('DOCK 7', '#ffffff', '#1f4a7a');
  b.geo(planeGeo(8, 2), sm, 0, h - 1.2, d / 2 + 0.17, 0, 0, 0, 1, 1, 1, { shadow: false });
  b.zone(-w / 2 + 0.5, -d / 2 + 0.5, w / 2 - 0.5, d / 2 - 0.5, h + gh * 0.5, { name: 'warehouse roof' });
  b.anchor(0, h + gh, 0);
  b.anchor(w / 2, h, d / 2);
  b.anchor(-w / 2, h, -d / 2);
  b.pop();
}

export function lighthouse(b, x, y, z) {
  b.push(x, y, z);
  b.cyl(0, 2, 0, 9, 4, MAT.rock, { rTop: 7, seg: 16 });
  b.cyl(0, 16, 0, 2.6, 24, MAT.metalWhite, { rTop: 2.0, rBot: 3.0, seg: 24 });
  for (let i = 0; i < 3; i++) b.cyl(0, 8 + i * 8, 0, 2.9 - i * 0.3, 3, MAT.metalRed, { rTop: 2.8 - i * 0.3, seg: 24 });
  b.cyl(0, 28.5, 0, 2.8, 0.4, MAT.metalDark, { seg: 24 });
  b.cyl(0, 30, 0, 1.5, 2.6, MAT.glass, { seg: 16 });
  b.sphere(0, 30, 0, 0.8, MAT.lampWarm);
  b.cyl(0, 31.8, 0, 0.2, 1.2, MAT.metalRed, { rTop: 0.01, rBot: 1.8, seg: 16 });
  b.pop();
}

export function oilTank(b, x, y, z, r = 6, h = 8) {
  b.push(x, y, z);
  b.cyl(0, h / 2, 0, r, h, MAT.metalWhite, { seg: 32, collide: true });
  b.cyl(0, h + 0.15, 0, r, 0.3, MAT.metalWhite, { rTop: r * 0.94, seg: 32, collide: true });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    b.cyl(Math.cos(a) * (r - 0.3), h + 0.8, Math.sin(a) * (r - 0.3), 0.03, 1.0, MAT.metalYellow, { seg: 5 });
  }
  b.torus(0, h + 1.3, 0, r - 0.3, 0.04, MAT.metalYellow, { tseg: 48, rseg: 5 });
  for (let i = 0; i < 4; i++) b.torus(0, 1 + i * 2, 0, r + 0.02, 0.05, MAT.metal, { tseg: 48, rseg: 4 });
  // spiral stair
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 1.2;
    b.box(Math.cos(a) * (r + 0.5), 0.3 + (i / 24) * h, Math.sin(a) * (r + 0.5), 0.9, 0.06, 0.4, MAT.metalDark, { collide: false, ry: -a });
  }
  b.zone(-r * 0.6, -r * 0.6, r * 0.6, r * 0.6, h + 0.3);
  b.anchor(0, h + 0.3, r - 0.3);
  b.pop();
}
