// SKY RUINS — floating islands above a sea of clouds at sunrise. An ancient temple with a giant
// stone jelly statue, a colossal floating sky gate, rope bridges, crystal groves and a waterfall
// pouring into the clouds.
import * as THREE from 'three';
import { MAT, scaleUV } from '../materials.js';
import { makeRng } from '../../engine/util.js';
import { bush, railing } from '../props.js';
import { V3 } from './common.js';

function face(dx, dz) {
  return Math.atan2(-dx, -dz);
}

// ---------- materials local to this map ----------
const CRYSTAL = {};
function crystalMat(color) {
  if (!CRYSTAL[color]) {
    CRYSTAL[color] = new THREE.MeshPhysicalMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.6,
      roughness: 0.08,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      iridescence: 0.6,
      envMapIntensity: 1.5,
    });
    CRYSTAL[color].userData.tile = [1, 1];
    CRYSTAL[color].userData.surface = 'glass';
  }
  return CRYSTAL[color];
}

function wobble(a, t, seed) {
  return Math.sin(a * 3 + seed) * 0.5 + Math.sin(a * 7 + seed * 1.7) * 0.3 + Math.sin(a * 13 + t * 5 + seed * 0.3) * 0.2;
}

// ---------- floating island ----------
function island(b, rng, x, y, z, r, depth, opts = {}) {
  const seed = rng.range(0, 100);
  const N = 44;
  const radius = (a) => r * (1 + 0.065 * wobble(a, 0, seed));
  // grass cap
  const shape = new THREE.Shape();
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const rr = radius(a);
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const top = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.25, bevelSegments: 2, curveSegments: 4 });
  top.rotateX(-Math.PI / 2);
  top.translate(0, -0.45, 0);
  scaleUV(top, 1 / 4, 1 / 4);
  b.geo(top, opts.top || MAT.grass, x, y, z, 0, 0, 0, 1, 1, 1, {});
  // rock body
  const K = 10;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= K; j++) {
    const t = j / K;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const prof = 1 - Math.pow(t, 1.5) * 0.96;
      const nr = 1 + 0.13 * wobble(a, t, seed + j * 0.37) * (j > 0 ? 1 : 0.2);
      const rr = radius(a) * prof * nr * (j === 0 ? 1.01 : 1);
      const yy = -0.35 - depth * Math.pow(t, 1.25) + (j > 0 && j < K ? wobble(a * 1.3, t, seed + 5) * 1.2 : 0);
      pos.push(Math.cos(a) * rr, yy, Math.sin(a) * rr);
      uv.push(((i / N) * Math.PI * 2 * r) / 8, yy / 8);
    }
  }
  const tip = pos.length / 3;
  pos.push(0, -depth * 1.08, 0);
  uv.push(0, -depth / 8);
  const row = N + 1;
  for (let j = 0; j < K; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * row + i;
      const c = (j + 1) * row + i;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  for (let i = 0; i < N; i++) idx.push(K * row + i, K * row + i + 1, tip);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  b.geo(g, MAT.rock, x, y, z, 0, 0, 0, 1, 1, 1, {});
  // colliders: flat top + stacked cylinders under it
  b.world.addCylinder(V3(x, y - 0.5, z), r * 0.985, 1.0, null, { surface: 'grass', grapple: true });
  for (const t of [0.15, 0.4, 0.65, 0.85]) {
    const prof = 1 - Math.pow(t, 1.5) * 0.96;
    b.world.addCylinder(V3(x, y - 0.35 - depth * Math.pow(t, 1.25), z), r * prof * 0.88, depth * 0.24, null, { surface: 'concrete', grapple: true });
  }
  // hanging roots + vines
  for (let i = 0; i < Math.round(r * 0.8); i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = r * rng.range(0.4, 0.85);
    const t = Math.pow(rr / r, 2) * 0.3;
    const sy = y - 0.4 - depth * t;
    const len = rng.range(2, 7);
    b.beam(V3(x + Math.cos(a) * rr, sy, z + Math.sin(a) * rr), V3(x + Math.cos(a) * rr * 0.97, sy - len, z + Math.sin(a) * rr * 0.97), 0.05, MAT.bark, { round: true, seg: 5, shadow: false });
  }
  b.zone(x - r * 0.68, z - r * 0.68, x + r * 0.68, z + r * 0.68, y, { name: opts.name || 'island' });
  // anchors around the rim underside and edge
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + seed;
    b.anchor(x + Math.cos(a) * r * 0.9, y - 1.2, z + Math.sin(a) * r * 0.9);
  }
  // grass tufts
  for (let i = 0; i < r * 0.6; i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = r * Math.sqrt(rng.range(0.1, 0.85));
    bush(b, x + Math.cos(a) * rr, y - 0.35, z + Math.sin(a) * rr, rng.range(0.35, 0.7));
  }
}

function boulder(b, rng, x, y, z, r) {
  const g = new THREE.IcosahedronGeometry(r, 2);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  const seed = rng.range(0, 50);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + 0.18 * Math.sin(v.x * 2.1 + seed) * Math.cos(v.y * 1.7 + seed) + 0.1 * Math.sin(v.z * 3.3 + seed * 2);
    v.multiplyScalar(n);
    v.y *= 0.75;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  scaleUV(g, r / 2, r / 2);
  b.geo(g, MAT.rock, x, y, z, rng.range(0, 3), rng.range(0, 3), 0, 1, 1, 1, {});
  b.world.addSphere(V3(x, y, z), r * 0.85, { surface: 'concrete', grapple: true });
  b.anchor(x, y - r * 0.7, z);
  // a few roots dangling
  for (let i = 0; i < 3; i++) b.beam(V3(x + rng.range(-r, r) * 0.4, y - r * 0.5, z + rng.range(-r, r) * 0.4), V3(x + rng.range(-r, r) * 0.4, y - r * 0.5 - rng.range(1.5, 4), z + rng.range(-r, r) * 0.4), 0.04, MAT.bark, { round: true, seg: 4, shadow: false });
}

// ---------- ruins props ----------
function column(b, x, y, z, h = 7, r = 0.6, broken = 0) {
  b.push(x, y, z);
  b.box(0, 0.25, 0, r * 3, 0.5, r * 3, MAT.stone, { surface: 'concrete' });
  b.cyl(0, 0.6, 0, r * 1.25, 0.2, MAT.stone, { seg: 20 });
  const sh = broken ? h * broken : h;
  b.cyl(0, 0.7 + sh / 2, 0, r, sh, MAT.stone, { seg: 20, rTop: r * 0.92, collide: true, surface: 'concrete' });
  // flutes
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.box(Math.cos(a) * r * 0.97, 0.7 + sh / 2, Math.sin(a) * r * 0.97, 0.06, sh, 0.06, MAT.stoneTiles, { collide: false, ry: -a, shadow: false });
  }
  if (!broken) {
    b.cyl(0, 0.75 + h, 0, r * 1.1, 0.25, MAT.stone, { seg: 20, rTop: r * 1.35 });
    b.box(0, 1.05 + h, 0, r * 2.9, 0.35, r * 2.9, MAT.stone, { surface: 'concrete' });
    b.anchor(0, 1.2 + h, 0);
  } else {
    // jagged top chunk
    b.box(0.1, 0.7 + sh + 0.2, 0, r * 1.5, 0.5, r * 1.2, MAT.stone, { rx: 0.4, rz: 0.3, collide: false });
    b.anchor(0, 0.7 + sh, 0);
  }
  b.pop();
}

function arch(b, x, y, z, ry, w = 8, h = 7, t = 1.2) {
  b.push(x, y, z, ry);
  for (const sx of [-w / 2, w / 2]) {
    b.box(sx, h / 2, 0, t, h, t, MAT.stoneTiles, { surface: 'concrete' });
    b.box(sx, h + 0.15, 0, t * 1.3, 0.3, t * 1.3, MAT.stone, { collide: false });
  }
  const R = w / 2;
  const g = new THREE.TorusGeometry(R, t / 2, 6, 20, Math.PI);
  scaleUV(g, 4, 1);
  b.geo(g, MAT.stoneTiles, 0, h, 0, 0, 0, 0, 1, 1, 1.4, {});
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI;
    b.colBox(Math.cos(a) * R, h + Math.sin(a) * R, 0, t, t, t * 1.3, { surface: 'concrete' });
  }
  // keystone
  b.box(0, h + R + 0.1, 0, 0.8, 1.0, t * 1.5, MAT.stone, { collide: false });
  b.anchor(0, h + R - 0.6, 0);
  b.anchor(-R * 0.7, h + R * 0.6, 0);
  b.anchor(R * 0.7, h + R * 0.6, 0);
  b.pop();
}

function jellyStatue(b, x, y, z, s = 1, ry = 0) {
  // a stone monument to the first Wobbler
  b.push(x, y, z, ry);
  b.box(0, 0.6, 0, 4.4 * s, 1.2, 4.4 * s, MAT.stoneTiles, { surface: 'concrete' });
  b.box(0, 1.35, 0, 3.8 * s, 0.3, 3.8 * s, MAT.stone, { collide: false });
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const yy = t * 4.2;
    const rr = (Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.95) * 0.85 + 0.55) * (1 - Math.pow(t, 6)) * 1.5;
    pts.push(new THREE.Vector2(Math.max(0.001, rr), yy));
  }
  const g = new THREE.LatheGeometry(pts, 32);
  scaleUV(g, 3, 1.4);
  b.geo(g, MAT.stone, 0, 1.5, 0, 0, 0, 0, s, s, s, {});
  b.world.addCylinder(b.wp(0, 1.5 + 2 * s, 0), 1.9 * s, 4 * s, null, { surface: 'concrete' });
  // googly stone eyes + mouth
  for (const sx of [-0.55, 0.55]) {
    b.sphere(sx * s, 1.5 + 3.1 * s, 1.15 * s, 0.42 * s, MAT.stoneTiles, { seg: 16, hseg: 12 });
    b.sphere(sx * s, 1.5 + 3.05 * s, 1.5 * s, 0.18 * s, MAT.blackMetal, { seg: 12, hseg: 8 });
  }
  b.torus(0, 1.5 + 2.35 * s, 1.35 * s, 0.38 * s, 0.07 * s, MAT.stone, { rx: 0, arc: Math.PI, rz: Math.PI });
  // moss + crown of crystals
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.geo(new THREE.OctahedronGeometry(0.25 * s, 0), crystalMat(0x6af0ff), Math.cos(a) * 0.5 * s, 1.5 + 4.3 * s, Math.sin(a) * 0.5 * s, 0, a, 0.2, 0.7, 2, 0.7, { shadow: false });
  }
  b.anchor(0, 1.5 + 4.5 * s, 0);
  b.pop();
}

function temple(b, rng, x, y, z) {
  b.push(x, y, z);
  // stepped platform
  for (let i = 0; i < 3; i++) {
    const s = 20 - i * 2;
    b.box(0, 0.3 + i * 0.6, 0, s, 0.6, s, i % 2 ? MAT.stone : MAT.stoneTiles, { surface: 'concrete' });
  }
  const top = 1.8;
  b.zone(-7.5, -7.5, 7.5, 7.5, top, { name: 'temple' });
  // colonnade
  const H = 7;
  const pos = [];
  for (let i = -2; i <= 2; i++) {
    pos.push([i * 3.3, -6.6], [i * 3.3, 6.6]);
    if (Math.abs(i) < 2) pos.push([-6.6, i * 3.3], [6.6, i * 3.3]);
  }
  pos.forEach(([cx, cz], k) => {
    const broken = (k * 37) % 7 === 3 ? 0.45 : (k * 13) % 9 === 4 ? 0.7 : 0;
    column(b, cx, top, cz, H, 0.55, broken);
  });
  // architraves on north + east sides
  b.box(0, top + H + 1.55, -6.6, 15.4, 0.9, 1.6, MAT.stoneTiles, { surface: 'concrete' });
  b.box(6.6, top + H + 1.55, -1.65, 1.6, 0.9, 11.4, MAT.stoneTiles, { surface: 'concrete' });
  b.box(0, top + H + 2.15, -6.6, 15.8, 0.3, 1.9, MAT.stone, { collide: false });
  b.zone(5.95, -6.5, 7.25, 3.6, top + H + 2.0, { name: 'architrave' });
  // pediment fragment (triangle) on the north
  const tri = new THREE.Shape();
  tri.moveTo(-7.8, 0);
  tri.lineTo(7.8, 0);
  tri.lineTo(0, 3.2);
  tri.lineTo(-7.8, 0);
  const pg = new THREE.ExtrudeGeometry(tri, { depth: 1.4, bevelEnabled: false });
  scaleUV(pg, 1 / 3, 1 / 3);
  b.geo(pg, MAT.stone, 0, top + H + 2.0, -7.3, 0, 0, 0, 1, 1, 1, {});
  b.colBox(0, top + H + 3.0, -6.6, 12, 2, 1.4, { surface: 'concrete' });
  // fallen column drums lying around
  for (let i = 0; i < 4; i++) b.cyl(rng.range(-9, 9), top - 1.2 + 0.55, rng.range(8.5, 11), 0.55, 1.4, MAT.stone, { rz: Math.PI / 2, ry: rng.range(0, 3), seg: 16, collide: true });
  jellyStatue(b, 0, top, 0, 1.15, 0);
  // braziers with crystals
  for (const [bx, bz] of [[-4, 4], [4, 4]]) {
    b.cyl(bx, top + 0.6, bz, 0.5, 1.2, MAT.bronze || MAT.brass, { rTop: 0.7, seg: 14, collide: true });
    b.geo(new THREE.OctahedronGeometry(0.35, 0), crystalMat(0xffb04a), bx, top + 1.6, bz, 0, 0.4, 0, 1, 1.8, 1, { shadow: false });
  }
  b.pop();
}

function ropeBridge(b, a, c, w = 2.2) {
  const dir = new THREE.Vector3().subVectors(c, a);
  const len = Math.hypot(dir.x, dir.z);
  const sag = Math.min(3, len * 0.05);
  const ry = Math.atan2(dir.x, dir.z);
  const side = V3(Math.cos(ry), 0, -Math.sin(ry));
  const n = Math.floor(len / 0.55);
  const P = (t) => a.clone().lerp(c, t).add(V3(0, -Math.sin(t * Math.PI) * sag, 0));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = P(t);
    b.box(p.x, p.y - 0.06, p.z, w, 0.08, 0.36, MAT.wood, { ry, rx: 0, collide: false, uvOffset: [i * 0.37, 0] });
  }
  // walkable collider segments following the sag
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    const p0 = P(i / segs);
    const p1 = P((i + 1) / segs);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const d = p1.clone().sub(p0);
    const l = d.length();
    b.push(mid.x, mid.y - 0.15, mid.z, ry, -Math.asin(d.y / l));
    b.colBox(0, 0, 0, w, 0.2, l + 0.1, { surface: 'wood' });
    b.pop();
  }
  // rope rails + verticals
  for (const s of [-1, 1]) {
    let prev = P(0).addScaledVector(side, (s * w) / 2).add(V3(0, 1.0, 0));
    let prevLow = P(0).addScaledVector(side, (s * w) / 2);
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      const cur = P(t).addScaledVector(side, (s * w) / 2).add(V3(0, 1.0, 0));
      const low = P(t).addScaledVector(side, (s * w) / 2);
      b.beam(prev, cur, 0.035, MAT.ropeBrown, { round: true, seg: 6, shadow: false });
      b.beam(prevLow, low, 0.03, MAT.ropeBrown, { round: true, seg: 6, shadow: false });
      b.beam(low, cur, 0.02, MAT.ropeBrown, { round: true, seg: 4, shadow: false });
      prev = cur;
      prevLow = low;
    }
    // posts
    for (const p of [a, c]) {
      const q = p.clone().addScaledVector(side, (s * w) / 2 + s * 0.2);
      b.cyl(q.x, q.y + 0.7, q.z, 0.12, 1.8, MAT.woodDark, { seg: 8, collide: true, surface: 'wood' });
    }
  }
}

function tree(b, rng, x, y, z, s = 1) {
  const h = 6 * s;
  const lean = V3(rng.range(-0.6, 0.6), 0, rng.range(-0.6, 0.6));
  const p0 = V3(x, y - 0.3, z);
  const p1 = V3(x, y + h * 0.5, z).addScaledVector(lean, 0.5);
  const p2 = V3(x, y + h, z).add(lean);
  b.beam(p0, p1, 0.32 * s, MAT.bark, { round: true, seg: 10 });
  b.beam(p1, p2, 0.24 * s, MAT.bark, { round: true, seg: 10 });
  b.sphere(p1.x, p1.y, p1.z, 0.27 * s, MAT.bark, { seg: 10, hseg: 8 });
  b.world.addCylinder(V3(x, y + h * 0.4, z), 0.35 * s, h * 0.8, null, { surface: 'wood' });
  // branches
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng.range(0, 1);
    const bp = p1.clone().lerp(p2, rng.range(0.2, 0.9));
    const tip = bp.clone().add(V3(Math.cos(a) * 2.2 * s, rng.range(0.8, 1.8) * s, Math.sin(a) * 2.2 * s));
    b.beam(bp, tip, 0.1 * s, MAT.bark, { round: true, seg: 6 });
    for (let k = 0; k < 5; k++) {
      const g = new THREE.PlaneGeometry(2.4 * s, 2.4 * s);
      b.geo(g, MAT.leaves, tip.x + rng.range(-0.8, 0.8) * s, tip.y + rng.range(-0.4, 0.8) * s, tip.z + rng.range(-0.8, 0.8) * s, rng.range(-0.8, 0.8), rng.range(0, Math.PI), rng.range(-0.8, 0.8), 1, 1, 1, {});
    }
  }
  for (let k = 0; k < 10; k++) {
    const g = new THREE.PlaneGeometry(3 * s, 3 * s);
    b.geo(g, MAT.leaves, p2.x + rng.range(-1.6, 1.6) * s, p2.y + rng.range(-0.5, 1.4) * s, p2.z + rng.range(-1.6, 1.6) * s, rng.range(-0.8, 0.8), rng.range(0, Math.PI), rng.range(-0.8, 0.8), 1, 1, 1, {});
  }
  b.world.addSphere(p2.clone().add(V3(0, 0.6 * s, 0)), 2.4 * s, { surface: 'wood', grapple: true });
  b.anchor(p2.x, p2.y + 0.2, p2.z);
}

function crystals(b, rng, x, y, z, s = 1, color = 0x6af0ff) {
  const m = crystalMat(color);
  for (let i = 0; i < 6; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(0, 0.9) * s;
    const h = rng.range(1.2, 3.2) * s;
    b.geo(new THREE.OctahedronGeometry(0.4 * s, 0), m, x + Math.cos(a) * r, y + h * 0.35, z + Math.sin(a) * r, rng.range(-0.4, 0.4), rng.range(0, 3), rng.range(-0.4, 0.4), 1, h * 1.2, 1, { shadow: false });
  }
  b.world.addSphere(V3(x, y + 0.9 * s, z), 1.1 * s, { surface: 'glass' });
}

function watchtower(b, x, y, z, h = 16) {
  b.push(x, y, z);
  b.cyl(0, h / 2, 0, 4, h, MAT.stoneTiles, { seg: 24, rBot: 4.6, collide: true, surface: 'concrete' });
  b.cyl(0, h + 0.3, 0, 4.6, 0.6, MAT.stone, { seg: 24, collide: true });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    if (i % 2) b.box(Math.cos(a) * 4.2, h + 1.2, Math.sin(a) * 4.2, 1.3, 1.4, 0.8, MAT.stone, { ry: -a + Math.PI / 2, surface: 'concrete' });
  }
  // windows + door
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    b.box(Math.cos(a) * 4.02, h * 0.6, Math.sin(a) * 4.02, 0.2, 1.6, 0.8, MAT.blackMetal, { ry: -a, collide: false });
  }
  b.box(0, 1.3, 4.5, 1.6, 2.6, 0.3, MAT.woodDark, { collide: false });
  b.box(0, 2.7, 4.55, 2.0, 0.3, 0.4, MAT.stone, { collide: false });
  // banner
  b.box(3.6, h - 2.5, 2.3, 0.05, 3.5, 1.4, MAT.fabric(0xc8203a), { ry: -0.55, collide: false });
  b.zone(-3, -3, 3, 3, h + 0.6, { name: 'tower top' });
  b.anchor(0, h + 1.9, 4.2);
  b.anchor(0, h + 1.9, -4.2);
  b.anchor(4.2, h * 0.5, 0);
  b.pop();
}

function arena(b, rng, x, y, z, r = 13) {
  b.push(x, y, z);
  const segs = 22;
  for (let i = 0; i < segs; i++) {
    if (i % 7 === 3) continue; // gaps
    const a = (i / segs) * Math.PI * 2;
    const h = 1.6 + ((i * 53) % 5) * 0.6;
    const len = ((Math.PI * 2 * r) / segs) * 1.02;
    b.box(Math.cos(a) * r, h / 2, Math.sin(a) * r, 1.2, h, len, MAT.stoneTiles, { ry: -a, surface: 'concrete' });
    b.box(Math.cos(a) * r, h + 0.12, Math.sin(a) * r, 1.4, 0.24, len + 0.1, MAT.stone, { ry: -a, collide: false });
    // tiered benches inside
    b.box(Math.cos(a) * (r - 1.6), 0.3, Math.sin(a) * (r - 1.6), 1.6, 0.6, len, MAT.stone, { ry: -a, surface: 'concrete' });
  }
  // central dais with a sunken ring
  b.cyl(0, 0.2, 0, 4, 0.4, MAT.stoneTiles, { seg: 32, collide: true });
  b.torus(0, 0.42, 0, 3.2, 0.12, MAT.brass, { tseg: 40, rseg: 6 });
  crystals(b, rng, 0, 0.4, 0, 0.8, 0xff6ad5);
  b.pop();
}

function shrine(b, x, y, z, ry) {
  b.push(x, y, z, ry);
  b.box(0, 0.3, 0, 6, 0.6, 5, MAT.stone, { surface: 'concrete' });
  for (const [cx, cz] of [[-2.4, -1.9], [2.4, -1.9], [-2.4, 1.9], [2.4, 1.9]]) column(b, cx, 0.6, cz, 3.6, 0.32, 0);
  b.box(0, 5.0, 0, 6.4, 0.5, 5.4, MAT.stoneTiles, { surface: 'concrete' });
  const roof = new THREE.ConeGeometry(4.6, 2.2, 4, 1);
  roof.rotateY(Math.PI / 4);
  scaleUV(roof, 3, 1);
  b.geo(roof, MAT.roof, 0, 6.35, 0, 0, 0, 0, 1, 1, 0.85, {});
  b.colBox(0, 6, 0, 5, 1.4, 4, { surface: 'concrete' });
  b.anchor(0, 7.3, 0);
  b.pop();
}

// ---------- sky gate ring ----------
function skyGate(b, x, y, z, ry, R = 14) {
  b.push(x, y, z, ry);
  const g = new THREE.TorusGeometry(R, 1.6, 14, 64);
  scaleUV(g, 12, 1);
  b.geo(g, MAT.stoneTiles, 0, 0, 0, 0, 0, 0, 1, 1, 1, {});
  const g2 = new THREE.TorusGeometry(R, 1.75, 6, 64);
  scaleUV(g2, 12, 1);
  b.geo(g2, MAT.stone, 0, 0, 0, 0, 0, 0, 1, 1, 0.4, {});
  const runes = crystalMat(0x6af0ff);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    b.box(Math.cos(a) * (R - 1.55), Math.sin(a) * (R - 1.55), 0, 0.6, 0.6, 0.4, runes, { rz: a + Math.PI / 4, collide: false, shadow: false });
    b.box(Math.cos(a) * (R + 1.55), Math.sin(a) * (R + 1.55), 0, 0.5, 0.5, 0.3, runes, { rz: a + Math.PI / 4, collide: false, shadow: false });
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    b.world.addSphere(b.wp(Math.cos(a) * R, Math.sin(a) * R, 0), 1.75, { surface: 'concrete', grapple: true });
    if (i % 2 === 0) b.anchor(Math.cos(a) * R, Math.sin(a) * R - (Math.sin(a) > 0 ? 1.7 : -1.7), 0);
  }
  // keystone crystal at the top
  b.geo(new THREE.OctahedronGeometry(1.4, 0), crystalMat(0xffd04a), 0, R + 2.6, 0, 0, 0, 0, 1, 1.8, 1, { shadow: false });
  b.zone(-1.2, -1, 1.2, 1, R + 1.6, { name: 'gate top' });
  b.pop();
}

// ---------- cloud sea + waterfall (dynamic) ----------
function cloudSea(scene, y) {
  const uniforms = {
    uTime: { value: 0 },
    uSun: { value: new THREE.Color(0xffe0c0) },
    uShade: { value: new THREE.Color(0x9fb4d6) },
    uFar: { value: new THREE.Color(0xf7d9c4) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uSun, uShade, uFar; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
      void main(){
        vec2 p = vW.xz * 0.012 + vec2(uTime*0.004, uTime*0.002);
        float c = fbm(p) * 0.7 + fbm(p*2.7 - uTime*0.003) * 0.3;
        float d = length(vW.xz - cameraPosition.xz);
        float lit = smoothstep(0.35, 0.8, c);
        vec3 col = mix(uShade, uSun, lit);
        col = mix(col, uFar, smoothstep(150.0, 900.0, d));
        float a = smoothstep(0.25, 0.55, c) * 0.85 + 0.15;
        a *= 1.0 - smoothstep(1300.0, 1900.0, d);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), mat);
  m.position.y = y;
  m.renderOrder = -10;
  m.frustumCulled = false;
  scene.add(m);
  // a second, puffier layer a bit lower for depth
  const m2 = m.clone();
  m2.material = mat.clone();
  m2.material.uniforms = { ...uniforms, uTime: uniforms.uTime };
  m2.position.y = y - 12;
  m2.scale.setScalar(1.3);
  scene.add(m2);
  return { meshes: [m, m2], uniforms };
}

function waterfall(scene, top, bottomY, width) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(220,240,255,0.0)';
  ctx.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * 64;
    const y = Math.random() * 256;
    const l = 20 + Math.random() * 80;
    const g = ctx.createLinearGradient(0, y, 0, y + l);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(235,248,255,${0.35 + Math.random() * 0.5})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 1 + Math.random() * 3, l);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xdff4ff, opacity: 0.9 });
  const h = top.y - bottomY;
  const geo = new THREE.PlaneGeometry(width, h, 1, 12);
  // curve outward at the top like falling water
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const yy = p.getY(i);
    const t = (h / 2 - yy) / h;
    p.setZ(i, Math.sqrt(t) * 3.5);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.position.set(top.x, top.y - h / 2, top.z);
  scene.add(m);
  return { mesh: m, tex };
}

export default {
  id: 'ruins',
  name: 'Sky Ruins',
  desc: 'Floating temple islands above an endless sea of clouds.',
  sky: 'morning',
  ambience: 'ambSky',
  killY: -46,
  saturation: 1.15,
  shadowExtent: 64,
  build(b) {
    const rng = makeRng(9001);
    // ---------------- central temple isle ----------------
    island(b, rng, 0, 0, 0, 27, 32, { name: 'temple isle' });
    temple(b, rng, 0, 0, 0);
    for (const [x, z] of [[-17, 12], [16, -15], [18, 13], [-15, -16]]) tree(b, rng, x, 0, z, rng.range(0.9, 1.2));
    crystals(b, rng, -20, 0, -4, 1.1, 0x6af0ff);
    crystals(b, rng, 21, 0, 2, 0.9, 0xb26bff);
    b.pickup('damage', 6.6, 1.8 + 7 + 2.0, 1);
    b.pickup('health', -12, 0, 0);
    b.pickup('weapon', 12, 0, 4);
    b.pickup('armor', 0, 0, 13);
    b.barrel(-8, 0, 15);
    b.barrel(9, 0, -12);
    b.spawn(-10, 0, 10, face(10, -10));
    b.spawn(10, 0, -12, face(-10, 12));

    // ---------------- sky gate overhead ----------------
    skyGate(b, 0, 46, 0, Math.PI / 4, 14);

    // ---------------- north grove ----------------
    island(b, rng, 0, 9, -66, 18, 22, { name: 'grove' });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      tree(b, rng, Math.cos(a) * 10, 9, -66 + Math.sin(a) * 10, rng.range(1.0, 1.5));
    }
    crystals(b, rng, 0, 9, -66, 1.6, 0x6af0ff);
    crystals(b, rng, 6, 9, -60, 0.8, 0x3dffa8);
    b.pickup('weapon', -5, 9, -62);
    b.pickup('health', 5, 9, -70);
    b.spawn(0, 9, -58, face(0, 58));
    ropeBridge(b, V3(0, 0, -26), V3(0, 9, -48), 2.2);

    // ---------------- east colonnade ----------------
    island(b, rng, 60, -4, -18, 17, 20, { name: 'colonnade' });
    for (let i = 0; i < 6; i++) {
      column(b, 54 + i * 2.6, -4, -23, 6.5, 0.5, i === 2 ? 0.5 : 0);
      column(b, 54 + i * 2.6, -4, -13, 6.5, 0.5, i === 4 ? 0.35 : 0);
    }
    b.box(60.5, -4 + 0.7 + 6.5 + 1.15 + 0.4, -23, 15, 0.8, 1.4, MAT.stoneTiles, { surface: 'concrete' });
    b.zone(53.5, -23.5, 67.5, -22.5, -4 + 0.7 + 6.5 + 1.95, { name: 'colonnade top' });
    arch(b, 60, -4, -8, 0, 7, 5.5, 1.1);
    b.pickup('weapon:sniper', 60.5, -4 + 0.7 + 6.5 + 1.95, -23);
    b.pickup('weapon', 60, -4, -18);
    b.barrel(66, -4, -14);
    b.spawn(56, -4, -18, face(-56, 18));
    ropeBridge(b, V3(25, 0, -6), V3(44, -4, -14), 2.2);

    // ---------------- south-east waterfall isle (high) ----------------
    island(b, rng, 40, 13, 50, 15, 26, { name: 'falls' });
    shrine(b, 40, 13, 52, 0.4);
    b.cyl(34, 13 - 0.05, 46, 3.4, 0.1, MAT.poolWater, { seg: 24 });
    crystals(b, rng, 46, 13, 44, 1.2, 0xffd04a);
    tree(b, rng, 32, 13, 55, 1.1);
    b.pickup('weapon:rocket', 40, 13.6, 52);
    b.pickup('haste', 46, 13, 56);
    b.spawn(36, 13, 44, face(-36, -44));
    ropeBridge(b, V3(59, -4, -1.5), V3(48, 13, 38), 2.2);

    // ---------------- south-west arena ----------------
    island(b, rng, -44, -6, 46, 20, 24, { name: 'arena' });
    arena(b, rng, -44, -6, 46, 13);
    b.pickup('weapon:shotgun', -44, -6 + 0.4, 46);
    b.pickup('weapon', -52, -6, 40);
    b.pickup('health', -36, -6, 52);
    b.barrel(-50, -6, 54);
    b.spawn(-40, -6, 40, face(40, -40));
    b.spawn(-50, -6, 50, face(50, -50));

    // ---------------- west watchtower ----------------
    island(b, rng, -64, 6, -14, 14, 20, { name: 'watchtower isle' });
    watchtower(b, -66, 6, -16, 16);
    b.pickup('weapon:rail', -66, 6 + 16.6, -16);
    b.pickup('weapon', -58, 6, -8);
    b.pickup('armor', -58, 6, -20);
    b.spawn(-56, 6, -12, face(56, 12));
    ropeBridge(b, V3(-57, 6, -4), V3(-49, -6, 29), 2.2);

    // ---------------- stepping islets ----------------
    const islets = [
      [-30, 4, -40, 6], [30, 5, -44, 6], [62, 4, 20, 6], [-2, 3, 52, 7], [-36, 10, 10, 5], [20, 8, 30, 5], [-60, 0, 22, 5], [44, -2, -46, 4],
    ];
    for (const [x, y, z, r] of islets) {
      island(b, rng, x, y, z, r, r * 1.6, { name: 'islet' });
      if (rng.chance(0.5)) tree(b, rng, x, y, z, 0.8);
      else column(b, x, y, z, 5, 0.45, rng.chance(0.4) ? 0.6 : 0);
    }
    b.pickup('weapon:minigun', -2, 3, 52);
    b.pickup('health', 62, 4, 20);
    b.pickup('weapon:grenade', -30, 4, -40);

    // ---------------- floating boulders (open-air swing points) ----------------
    const boulders = [
      [-20, 28, -26, 3], [22, 30, -30, 3.5], [36, 22, 4, 2.6], [-34, 24, 24, 3], [8, 26, 34, 2.8], [-48, 26, -38, 3.2],
      [48, 30, -40, 3], [70, 18, 4, 2.6], [-70, 22, 6, 2.8], [18, 34, 66, 3], [-20, 30, 70, 3.2], [54, 34, 30, 2.6],
      [0, 22, -40, 2.4], [-46, 32, -4, 2.6],
    ];
    for (const [x, y, z, r] of boulders) boulder(b, rng, x, y, z, r);
    // small debris rocks floating around for scale (no collision)
    for (let i = 0; i < 40; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(30, 160);
      const g = new THREE.IcosahedronGeometry(rng.range(0.4, 1.8), 1);
      b.geo(g, MAT.rock, Math.cos(a) * r, rng.range(-30, 50), Math.sin(a) * r, rng.range(0, 3), rng.range(0, 3), 0, 1, 0.7, 1, { shadow: false });
    }
    // distant islands for the horizon
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng.range(-0.15, 0.15);
      const r = rng.range(170, 320);
      island(b, rng, Math.cos(a) * r, rng.range(-25, 40), Math.sin(a) * r, rng.range(10, 26), rng.range(16, 30), { name: 'distant' });
      b.zones.pop(); // not part of the playable space
      b.anchors.splice(b.anchors.length - 6, 6);
    }
    void railing;
  },
  createDynamic(scene, game) {
    const clouds = cloudSea(scene, -34);
    const fall = waterfall(scene, V3(51.2, 12.6, 59.5), -60, 4.5);
    fall.mesh.rotation.y = 0.87;
    let t = 0;
    let moteT = 0;
    return {
      update(dt) {
        t += dt;
        clouds.uniforms.uTime.value = t;
        fall.tex.offset.y = (t * 1.6) % 1;
        // ambient floating motes near the camera
        moteT -= dt;
        if (game && game.effects && moteT <= 0) {
          moteT = 0.12;
          const c = game.camera.position;
          game.effects.glows.spawn({
            pos: new THREE.Vector3(c.x + (Math.random() - 0.5) * 30, c.y + (Math.random() - 0.5) * 12, c.z + (Math.random() - 0.5) * 30),
            vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4),
            life: 4,
            size: 0.05,
            color: [1.6, 1.4, 0.8],
            alpha: 0.6,
          });
        }
        // mist at the waterfall lip
        if (game && game.effects && Math.random() < dt * 10) {
          game.effects.smoke.spawn({ pos: new THREE.Vector3(51.2 + (Math.random() - 0.5) * 3, 10 - Math.random() * 6, 59.5), vel: new THREE.Vector3(0, -2, 0), life: 2, size: 1, size1: 3, color: [1, 1, 1], alpha: 0.18, drag: 1 });
        }
      },
      dispose() {
        for (const m of clouds.meshes) scene.remove(m);
        scene.remove(fall.mesh);
      },
    };
  },
};
