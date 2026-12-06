// Shared map building blocks: city buildings, distant skyline, skybridges, scaffolds, hanging girders.
import * as THREE from 'three';
import { MAT } from '../materials.js';
import { roofParapets, acUnit, turbineVent, mushroomVent, pipeRun, railing, ladder } from '../props.js';

export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * Tall city building with facade, cornice, storefront band, corner pilasters, roof slab, parapets,
 * a walkable zone on top and edge anchors. Returns the roof walking height.
 */
export function building(b, cx, cz, w, d, h, facade, opts = {}) {
  const roofY = h + 0.2;
  b.push(cx, 0, cz, opts.ry || 0);
  // main mass
  b.box(0, h / 2, 0, w, h, d, facade, { uvOffset: [opts.uOff || 0, 0], surface: 'concrete', shadow: opts.shadow !== false });
  // storefront band + awnings at street level
  b.box(0, 2.6, 0, w + 0.5, 5.2, d + 0.5, MAT.concreteDark, { collide: false, shadow: false });
  // floor bands every ~14.4m (every 4 floors) for scale
  if (opts.bands !== false) {
    for (let y = 14.4; y < h - 4; y += 14.4) b.box(0, y, 0, w + 0.24, 0.35, d + 0.24, MAT.concreteTrim, { collide: false, shadow: false });
  }
  // corner pilasters
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) b.box((sx * w) / 2, h / 2, (sz * d) / 2, 0.9, h, 0.9, MAT.concreteTrim, { collide: false, shadow: false });
  // cornice + roof slab
  b.box(0, h - 0.4, 0, w + 0.7, 0.8, d + 0.7, MAT.concreteTrim, { surface: 'concrete' });
  b.box(0, h + 0.1, 0, w - 0.1, 0.2, d - 0.1, opts.roofMat || MAT.roof, { surface: 'concrete' });
  if (opts.parapets !== false) roofParapets(b, 0, 0, w, d, h, opts.gaps || [0, 1, 2, 3]);
  b.zone(-w / 2 + 0.6, -d / 2 + 0.6, w / 2 - 0.6, d / 2 - 0.6, roofY, { name: opts.name || 'roof' });
  // edge anchors (corners of cornice) so bots can always swing to rooftops
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.anchor((sx * (w / 2 + 0.2)), h - 0.4, (sz * (d / 2 + 0.2)));
  b.pop();
  return roofY;
}

/** Roof clutter: AC units, vents, pipes (seeded) inside a rectangle */
export function roofClutter(b, rng, cx, cz, w, d, y, n = 6) {
  const placed = [];
  for (let i = 0; i < n; i++) {
    const x = cx + rng.range(-w / 2 + 2, w / 2 - 2);
    const z = cz + rng.range(-d / 2 + 2, d / 2 - 2);
    if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 3)) continue;
    placed.push([x, z]);
    const r = rng();
    if (r < 0.45) acUnit(b, x, y, z, rng.pick([0, Math.PI / 2]), rng.range(0.9, 1.2));
    else if (r < 0.7) turbineVent(b, x, y, z);
    else mushroomVent(b, x, y, z, rng.range(0.8, 1.3));
  }
  // a pipe run along one edge
  if (rng.chance(0.7)) {
    const ex = cx - w / 2 + 1.2;
    pipeRun(b, [V3(ex, y + 0.5, cz - d / 2 + 2), V3(ex, y + 0.5, cz + d / 2 - 2), V3(ex + 3, y + 0.5, cz + d / 2 - 2)], 0.12, rng.pick([MAT.metalYellow, MAT.steel, MAT.metalBlue]), { supports: true, groundY: y });
  }
  return placed;
}

/** Far-away city skyline (no colliders, no shadows) filling the horizon */
export function distantCity(b, rng, { rMin = 170, rMax = 520, count = 140, hMin = 40, hMax = 160, mats, groundY = 0 }) {
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(rMin, rMax);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const w = rng.range(16, 34);
    const d = rng.range(16, 34);
    const h = rng.range(hMin, hMax) * (r > 350 ? 1.2 : 1);
    const mat = rng.pick(mats);
    b.push(x, groundY, z, rng.range(0, Math.PI));
    b.box(0, h / 2, 0, w, h, d, mat, { collide: false, shadow: false, uvOffset: [0, 0] });
    b.box(0, h + 0.4, 0, w + 0.6, 0.8, d + 0.6, MAT.concreteTrim, { collide: false, shadow: false });
    if (rng.chance(0.35)) {
      // stepped crown
      const h2 = rng.range(6, 20);
      b.box(0, h + h2 / 2, 0, w * 0.6, h2, d * 0.6, mat, { collide: false, shadow: false, uvOffset: [0, 0] });
      if (rng.chance(0.5)) b.cyl(0, h + h2 + 6, 0, 0.3, 12, MAT.steel, { seg: 6, shadow: false });
    }
    b.pop();
  }
}

/** Glass + steel skybridge between two points at the same height (walkable, roofed) */
export function skybridge(b, a, c, width = 4) {
  const dir = new THREE.Vector3().subVectors(c, a);
  const len = Math.hypot(dir.x, dir.z);
  const ry = Math.atan2(dir.x, dir.z);
  const mid = a.clone().add(c).multiplyScalar(0.5);
  b.push(mid.x, a.y, mid.z, ry);
  // deck
  b.box(0, -0.25, 0, width, 0.5, len, MAT.concreteTrim, { surface: 'concrete' });
  b.box(0, -0.75, 0, width - 0.6, 0.5, len, MAT.metalDark, { collide: false });
  // trusses on both sides
  for (const sx of [-1, 1]) {
    const x = (sx * width) / 2;
    b.box(x, 0.1, 0, 0.25, 0.25, len, MAT.steel, { collide: false });
    b.box(x, 3.2, 0, 0.25, 0.25, len, MAT.steel, { collide: false });
    const n = Math.max(2, Math.round(len / 3));
    for (let i = 0; i <= n; i++) {
      const z = -len / 2 + (i / n) * len;
      b.box(x, 1.65, z, 0.18, 3.1, 0.18, MAT.steel, { collide: false });
      if (i < n) b.beam(V3(x, 0.1, z), V3(x, 3.2, z + len / n), 0.06, MAT.steel);
    }
    // glazing
    b.box(x, 1.65, 0, 0.04, 3.0, len, MAT.glass, { surface: 'glass', shadow: false });
  }
  // roof
  b.box(0, 3.45, 0, width + 0.5, 0.25, len, MAT.metalDark, { surface: 'metal' });
  for (let i = 0; i < len; i += 4) b.box(0, 3.62, -len / 2 + i + 2, width + 0.6, 0.1, 0.25, MAT.steel, { collide: false });
  b.anchor(0, 3.3, -len / 4);
  b.anchor(0, 3.3, len / 4);
  b.pop();
}

/** Scaffold tower against a wall (walkable boards each level) */
export function scaffold(b, x, y, z, ry, w = 6, levels = 4, levelH = 2.2, dpt = 1.6) {
  b.push(x, y, z, ry);
  for (const sx of [-w / 2, w / 2])
    for (const sz of [0, dpt]) b.cyl(sx, (levels * levelH) / 2, sz, 0.05, levels * levelH, MAT.steel, { seg: 6 });
  for (let l = 1; l <= levels; l++) {
    const py = l * levelH;
    b.box(0, py, dpt / 2, w, 0.06, dpt, MAT.wood, { surface: 'wood' });
    b.cyl(0, py + 1, dpt, 0.04, w, MAT.steel, { rz: Math.PI / 2, seg: 6 });
    for (const sx of [-w / 2, w / 2]) b.beam(V3(sx, py - levelH, dpt), V3(sx, py, 0), 0.03, MAT.steel, { round: true, seg: 6 });
    b.beam(V3(-w / 2, py - levelH, dpt), V3(w / 2, py, dpt), 0.03, MAT.steel, { round: true, seg: 6 });
  }
  ladder(b, w / 2 - 0.5, 0, dpt * 0.5, levels * levelH, 0);
  b.anchor(0, levels * levelH + 1, dpt * 0.5);
  b.pop();
}

/** Steel I-beam girder hanging from chains (a juicy grapple target in open air) */
export function hangingGirder(b, x, y, z, ry = 0, len = 10, chainLen = 8) {
  b.push(x, y, z, ry);
  b.box(0, 0, 0, len, 0.12, 0.6, MAT.rust, { surface: 'metal' });
  b.box(0, -0.45, 0, len, 0.12, 0.6, MAT.rust, { collide: false });
  b.box(0, -0.22, 0, len, 0.45, 0.08, MAT.rust, { collide: false });
  b.colBox(0, -0.22, 0, len, 0.6, 0.6, { surface: 'metal' });
  for (const sx of [-len * 0.35, len * 0.35]) {
    for (let i = 0; i < chainLen / 0.35; i++) {
      b.torus(sx * (1 - (i * 0.35) / chainLen) * 0.6 + sx * 0.4, 0.15 + i * 0.35, 0, 0.12, 0.025, MAT.steel, { rx: 0, ry: i % 2 ? Math.PI / 2 : 0, rseg: 4, tseg: 10 });
    }
  }
  b.cyl(0, chainLen + 0.3, 0, 0.18, 0.5, MAT.metalYellow, { seg: 10 });
  b.anchor(0, -0.2, 0);
  b.anchor(-len * 0.4, 0, 0);
  b.anchor(len * 0.4, 0, 0);
  b.pop();
}

/** Simple street level: asphalt, sidewalks around a block list, lane markings */
export function streets(b, size, blocks) {
  b.box(0, -0.25, 0, size, 0.5, size, MAT.asphalt, { surface: 'concrete', shadow: false });
  for (const bl of blocks) {
    b.box(bl.x, 0.1, bl.z, bl.w + 8, 0.2, bl.d + 8, MAT.concrete, { collide: false, shadow: false });
  }
  for (let i = -size / 2; i < size / 2; i += 9) {
    b.box(i, 0.01, 0, 4, 0.02, 0.25, MAT.metalWhite, { collide: false, shadow: false });
    b.box(0, 0.01, i, 0.25, 0.02, 4, MAT.metalWhite, { collide: false, shadow: false });
  }
}

export function walkway(b, a, c, width = 1.6, mat = MAT.metal) {
  const dir = new THREE.Vector3().subVectors(c, a);
  const len = dir.length();
  const mid = a.clone().add(c).multiplyScalar(0.5);
  const ry = Math.atan2(dir.x, dir.z);
  const pitch = Math.asin(dir.y / len);
  b.push(mid.x, mid.y, mid.z, ry, -pitch);
  b.box(0, -0.1, 0, width, 0.2, len, mat, { surface: 'metal' });
  b.pop();
  railing(b, a.clone().add(V3(Math.cos(ry) * width * 0.5, 0, -Math.sin(ry) * width * 0.5)), c.clone().add(V3(Math.cos(ry) * width * 0.5, 0, -Math.sin(ry) * width * 0.5)), 1.0, MAT.steel, true);
  railing(b, a.clone().add(V3(-Math.cos(ry) * width * 0.5, 0, Math.sin(ry) * width * 0.5)), c.clone().add(V3(-Math.cos(ry) * width * 0.5, 0, Math.sin(ry) * width * 0.5)), 1.0, MAT.steel, true);
}
