// SKYLINE — golden hour rooftops high above a busy city. A tall helipad tower in the middle, a rooftop
// pool party, a construction site with a tower crane, billboards, skybridges and hanging girders.
import * as THREE from 'three';
import { MAT } from '../materials.js';
import { makeRng } from '../../engine/util.js';
import {
  waterTower, antennaMast, satDish, billboard, stairHouse, skylight, solarArray, helipad, crate, drum, lampPost,
  fireEscape, neonSign, planter, bench, towerCrane, railing, bush,
} from '../props.js';
import { building, roofClutter, distantCity, skybridge, scaffold, hangingGirder, streets, V3 } from './common.js';

function face(dx, dz) {
  return Math.atan2(-dx, -dz);
}

function cable(b, a, c, sag = 1.2) {
  const n = 8;
  let prev = a.clone();
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(c, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    b.beam(prev, p, 0.03, MAT.steel, { round: true, seg: 5 });
    prev = p;
  }
}

function pool(b, x, y, z, w, d) {
  b.push(x, y, z);
  // raised pool with tiled walls, water, wooden deck around
  b.box(0, 0.6, -d / 2 - 0.2, w + 0.8, 1.2, 0.4, MAT.poolTiles, { surface: 'concrete' });
  b.box(0, 0.6, d / 2 + 0.2, w + 0.8, 1.2, 0.4, MAT.poolTiles, { surface: 'concrete' });
  b.box(-w / 2 - 0.2, 0.6, 0, 0.4, 1.2, d, MAT.poolTiles, { surface: 'concrete' });
  b.box(w / 2 + 0.2, 0.6, 0, 0.4, 1.2, d, MAT.poolTiles, { surface: 'concrete' });
  b.box(0, 1.24, -d / 2 - 0.2, w + 1.0, 0.08, 0.6, MAT.stoneTiles, { collide: false });
  b.box(0, 1.24, d / 2 + 0.2, w + 1.0, 0.08, 0.6, MAT.stoneTiles, { collide: false });
  b.box(-w / 2 - 0.2, 1.24, 0, 0.6, 0.08, d + 1.0, MAT.stoneTiles, { collide: false });
  b.box(w / 2 + 0.2, 1.24, 0, 0.6, 0.08, d + 1.0, MAT.stoneTiles, { collide: false });
  b.box(0, 0.15, 0, w, 0.3, d, MAT.poolTiles, { surface: 'concrete' });
  b.box(0, 0.95, 0, w, 0.04, d, MAT.poolWater, { surface: 'water', shadow: false, collide: false });
  // water is a soft landing: a collider slightly below the surface
  b.colBox(0, 0.5, 0, w, 0.2, d, { surface: 'water', grapple: false });
  // ladder rails
  for (const sx of [-0.3, 0.3]) b.beam(V3(w / 2 - 0.6 + sx, 0.4, d / 2), V3(w / 2 - 0.6 + sx, 1.9, d / 2 + 0.15), 0.03, MAT.chrome, { round: true });
  b.pop();
}

function umbrella(b, x, y, z, color) {
  b.push(x, y, z);
  b.cyl(0, 1.2, 0, 0.04, 2.4, MAT.chrome, { seg: 8 });
  b.cyl(0, 2.45, 0, 1.4, 0.4, MAT.fabric(color), { rTop: 0.05, rBot: 1.5, seg: 12 });
  b.cyl(0, 0.08, 0, 0.35, 0.16, MAT.concreteDark, { seg: 12 });
  // lounge chairs
  for (const s of [-1, 1]) {
    b.push(s * 1.2, 0, 0.4, 0);
    b.box(0, 0.32, 0, 0.7, 0.08, 1.8, MAT.white, { surface: 'wood' });
    b.box(0, 0.6, -0.75, 0.7, 0.6, 0.08, MAT.white, { collide: false, rx: -0.5 });
    b.pop();
  }
  b.pop();
}

function blimp(scene) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), MAT.plastic(0xf3f0ea, 0.45));
  body.scale.set(5, 5, 16);
  g.add(body);
  const stripe = new THREE.Mesh(new THREE.SphereGeometry(1.005, 32, 4, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.1), MAT.plastic(0xff3a5a, 0.4));
  stripe.scale.set(5, 5, 16);
  g.add(stripe);
  const gondola = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 5), MAT.metalWhite);
  gondola.position.y = -5.4;
  g.add(gondola);
  for (const [x, y, rz] of [[0, 4.5, 0], [0, -4.5, 0], [4.5, 0, Math.PI / 2], [-4.5, 0, Math.PI / 2]]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 4), MAT.plastic(0xff3a5a, 0.4));
    fin.position.set(x, y, 13);
    fin.rotation.z = rz;
    g.add(fin);
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  scene.add(g);
  return g;
}

export default {
  id: 'skyline',
  name: 'Skyline',
  desc: 'Golden-hour rooftops, sixty metres above the traffic.',
  sky: 'golden',
  ambience: 'ambCity',
  killY: 14,
  saturation: 1.12,
  shadowExtent: 62,
  build(b) {
    const rng = makeRng(1337);
    const F = [MAT.facadeGlass, MAT.facadeBrick, MAT.facadeWhite, MAT.facadeGlassTeal];
    const blocks = [];
    const B = (name, x, z, w, d, h, mat, opts = {}) => {
      blocks.push({ x, z, w, d });
      return building(b, x, z, w, d, h, mat, { name, ...opts });
    };

    // ---------------- central Hook Tower ----------------
    const cY = B('hook tower', 0, 0, 24, 24, 70, MAT.facadeGlassTeal);
    helipad(b, 0, cY, 0, 8.5);
    b.zone(-8, -8, 8, 8, cY + 0.5, { name: 'helipad' });
    antennaMast(b, 9.5, cY, -9.5, 20);
    for (const [x, z] of [[-9.5, 9.5], [9.5, 9.5], [-9.5, -9.5]]) {
      b.cyl(x, cY + 1.5, z, 0.25, 3, MAT.metalDark, { seg: 8, collide: true });
      b.sphere(x, cY + 3.1, z, 0.2, MAT.lampRed);
      b.anchor(x, cY + 3, z);
    }
    b.pickup('weapon:rail', 0, cY + 0.5, 0);
    b.pickup('armor', -9.6, cY, 0);
    b.spawn(9.8, cY, 2, face(0, 1));
    // terrace ring half way up for mid-level fights
    const tY = 46;
    for (const [x, z, w, d] of [[0, -13.5, 26, 3], [0, 13.5, 26, 3], [-13.5, 0, 3, 21], [13.5, 0, 3, 21]]) {
      b.box(x, tY - 0.3, z, w, 0.6, d, MAT.concreteTrim, { surface: 'concrete' });
      b.zone(x - w / 2 + 0.4, z - d / 2 + 0.4, x + w / 2 - 0.4, z + d / 2 - 0.4, tY, { name: 'terrace' });
    }
    railing(b, V3(-13, tY, -14.9), V3(13, tY, -14.9));
    railing(b, V3(-13, tY, 14.9), V3(13, tY, 14.9));
    railing(b, V3(-14.9, tY, -13), V3(-14.9, tY, 13));
    railing(b, V3(14.9, tY, -13), V3(14.9, tY, 13));
    b.pickup('health', 0, tY, 13.5);
    b.pickup('weapon', 0, tY, -13.5);
    for (const [x, z] of [[-13, -13], [13, 13], [-13, 13], [13, -13]]) b.anchor(x, tY + 3.4, z);
    neonSign(b, 0, tY + 6, 12.2, 0, 'WOBBLE TOWER', '#5ff6ff', 12);

    // ---------------- NW office ----------------
    const nwY = B('nw office', -48, -42, 30, 24, 52, MAT.facadeGlass);
    waterTower(b, -56, nwY, -48, 1.1);
    stairHouse(b, -40, nwY, -48, 0, 4.2, 3.4, 3);
    roofClutter(b, rng, -46, -38, 20, 12, nwY, 5);
    satDish(b, -60, nwY, -34, 0.8, 1.2);
    b.pickup('weapon', -48, nwY, -36);
    b.pickup('health', -38, nwY, -32);
    b.spawn(-44, nwY, -40, face(44, 40));
    b.spawn(-58, nwY, -40, face(58, 40));

    // ---------------- W slab ----------------
    const wY = B('west slab', -88, 2, 20, 34, 56, MAT.facadeBrick);
    solarArray(b, -92, wY, -10, 3, 4, 0);
    skylight(b, -84, wY, 8, 3, 2);
    stairHouse(b, -92, wY, 13, Math.PI / 2);
    antennaMast(b, -82, wY, -12, 12);
    b.pickup('weapon:sniper', -84, wY, -2);
    b.spawn(-86, wY, 2, face(86, -2));
    skybridge(b, V3(-63, 40, -36), V3(-81, 40, -15), 4);
    b.pickup('weapon', -72, 40, -25.5);

    // ---------------- NE billboard tower ----------------
    const neY = B('ne tower', 46, -44, 26, 26, 58, MAT.facadeWhite);
    billboard(b, 46, neY, -52, 0, 16, 7, 'cola', 4.5);
    roofClutter(b, rng, 46, -38, 18, 10, neY, 4);
    b.pickup('damage', 46, neY + 4.25, -51.5);
    b.pickup('weapon', 52, neY, -38);
    b.barrel(38, neY, -36);
    b.barrel(39.2, neY, -35.4);
    b.spawn(40, neY, -40, face(-40, 40));
    neonSign(b, 46, 40, -30.9, 0, 'GLOOP COLA', '#ff4a8a', 14);

    // ---------------- E slab with fire escape ----------------
    const eY = B('east slab', 88, 0, 20, 32, 62, MAT.facadeBrick);
    fireEscape(b, 78, 33, -4, -Math.PI / 2, 8, 3.6, 5);
    waterTower(b, 92, eY, 8, 1);
    roofClutter(b, rng, 86, -4, 14, 16, eY, 4);
    b.pickup('weapon', 84, eY, -8);
    b.pickup('health', 92, eY, -10);
    b.spawn(84, eY, 4, face(-84, -4));
    skybridge(b, V3(59, 44, -40), V3(78, 44, -14), 4);
    b.pickup('weapon:minigun', 68.5, 44, -27);

    // ---------------- SW pool party ----------------
    const swY = B('pool deck', -46, 44, 34, 24, 46, MAT.facadeWhite, { roofMat: MAT.wood });
    pool(b, -48, swY, 44, 14, 9);
    b.zone(-55, 39.5, -41, 48.5, swY + 0.95, { name: 'pool' });
    umbrella(b, -34, swY, 38, 0xff5a5a);
    umbrella(b, -34, swY, 50, 0x3ab0ff);
    planter(b, -60, swY, 34, 4, 1.2);
    planter(b, -60, swY, 54, 4, 1.2);
    bench(b, -40, swY, 54, Math.PI);
    for (const [x, z] of [[-61, 40], [-61, 48], [-31, 44]]) lampPost(b, x, swY, z, 0, 3.4);
    b.pickup('weapon:shotgun', -40, swY, 44);
    b.pickup('haste', -60, swY, 44);
    b.pickup('health', -52, swY, 52);
    b.barrel(-31, swY, 54);
    b.spawn(-36, swY, 44, face(36, -44));
    b.spawn(-56, swY, 36, face(56, -36));

    // ---------------- SE construction site ----------------
    const seY = B('construction', 48, 46, 28, 28, 48, MAT.facadeGlass, { roofMat: MAT.concreteDark, gaps: [0, 3] });
    towerCrane(b, 54, seY, 54, face(-54, -54) + Math.PI / 2 + 0.25, 38, 52);
    scaffold(b, 36, seY, 36, 0, 6, 3, 2.2, 1.6);
    for (let i = 0; i < 5; i++) crate(b, 40 + (i % 3) * 1.3, seY + Math.floor(i / 3) * 1.25, 52, 1.25, rng.range(-0.2, 0.2));
    for (let i = 0; i < 4; i++) drum(b, 58 - i * 0.7, seY, 38, MAT.metalBlue);
    // rebar stacks + girder piles
    for (let i = 0; i < 3; i++) b.box(46, seY + 0.2 + i * 0.4, 40, 9, 0.35, 0.5, MAT.rust, { surface: 'metal', ry: 0.05 * i });
    b.pickup('weapon:rocket', 48, seY, 46);
    b.pickup('armor', 38, seY + 6.6, 36.8);
    b.barrel(44, seY, 54);
    b.barrel(45.2, seY, 54.4);
    b.barrel(56, seY, 44);
    b.spawn(42, seY, 44, face(-42, -44));
    b.spawn(56, seY, 50, face(-56, -50));

    // ---------------- N long block ----------------
    const nY = B('north block', 0, -78, 40, 16, 40, MAT.facadeBrick);
    billboard(b, 0, nY, -84, 0, 22, 8, 'boing', 4);
    solarArray(b, -12, nY, -78, 2, 5, 0);
    roofClutter(b, rng, 10, -76, 14, 8, nY, 3);
    b.pickup('weapon', 8, nY, -74);
    b.pickup('health', -14, nY, -73);
    b.barrel(15, nY, -80);
    b.spawn(0, nY, -73, face(0, 73));

    // ---------------- S garden roof ----------------
    const sY = B('garden roof', 0, 78, 36, 18, 44, MAT.facadeGlass, { roofMat: MAT.grass });
    for (let i = 0; i < 8; i++) bush(b, rng.range(-15, 15), sY, rng.range(72, 84), rng.range(1, 1.6));
    waterTower(b, -12, sY, 82, 1.2);
    waterTower(b, 13, sY, 83, 0.9);
    planter(b, 0, sY, 72, 6, 1.4);
    b.pickup('weapon', 6, sY, 76);
    b.pickup('armor', -6, sY, 76);
    b.spawn(0, sY, 74, face(0, -74));
    skybridge(b, V3(0, 34, 12.6), V3(0, 34, 68.6), 4);
    b.pickup('health', 0, 34, 40);

    // ---------------- stepping towers ----------------
    const t1 = B('step tower w', -27, 18, 11, 11, 36, MAT.facadeWhite, { gaps: [0, 1, 2, 3] });
    satDish(b, -27, t1, 18, 2.2, 1.4);
    b.pickup('weapon', -27, t1, 15);
    const t2 = B('step tower e', 26, -22, 11, 11, 38, MAT.facadeBrick);
    stairHouse(b, 26, t2, -25, 0, 3.2, 2.6, 2.6);
    b.pickup('health', 26, t2, -19);
    const t3 = B('step tower s', 30, 22, 10, 12, 33, MAT.facadeGlass);
    b.pickup('weapon', 30, t3, 22);
    const t4 = B('step tower n', -26, -22, 10, 10, 40, MAT.facadeGlassTeal);
    antennaMast(b, -26, t4, -22, 10);

    // ---------------- cables + hanging girders between the towers ----------------
    const girders = [
      [V3(-12, 70.6, -12), V3(-33, 52.6, -30)],
      [V3(12, 70.6, -12), V3(33, 58.6, -31)],
      [V3(-12, 70.6, 12), V3(-29, 46.6, 32)],
      [V3(12, 70.6, 12), V3(34, 48.6, 32)],
      [V3(-12, 70.6, 0), V3(-78, 56.6, 0)],
    ];
    for (const [a, c] of girders) {
      cable(b, a, c, 1.5);
      const mid = a.clone().lerp(c, 0.5);
      mid.y -= 1.5;
      hangingGirder(b, mid.x, mid.y - 6, mid.z, Math.atan2(c.x - a.x, c.z - a.z) + Math.PI / 2, 8, 6);
      b.anchor(mid.x, mid.y, mid.z);
      b.anchor(a.x * 0.75 + c.x * 0.25, (a.y * 0.75 + c.y * 0.25) - 1, a.z * 0.75 + c.z * 0.25);
      b.anchor(a.x * 0.25 + c.x * 0.75, (a.y * 0.25 + c.y * 0.75) - 1, a.z * 0.25 + c.z * 0.75);
    }

    // ---------------- filler buildings (lower, mostly for looks + wall grapples) ----------------
    const fillers = [
      [-70, -70, 22, 18, 30], [70, -72, 20, 22, 34], [-72, 72, 22, 20, 28], [74, 74, 20, 20, 32],
      [-20, -50, 12, 14, 26], [22, 52, 14, 12, 24], [-90, 50, 16, 20, 34], [92, -46, 16, 18, 36],
      [-94, -50, 16, 18, 30], [96, 46, 16, 18, 30], [-40, 92, 18, 14, 26], [40, -96, 18, 14, 28],
    ];
    for (const [x, z, w, d, h] of fillers) {
      blocks.push({ x, z, w, d });
      building(b, x, z, w, d, h, rng.pick(F), { parapets: true, name: 'low roof' });
      roofClutter(b, rng, x, z, w, d, h + 0.2, 3);
    }

    // ---------------- streets + distant skyline ----------------
    streets(b, 420, blocks);
    for (let i = 0; i < 40; i++) {
      const x = rng.range(-130, 130);
      const z = rng.range(-130, 130);
      if (blocks.some((bl) => Math.abs(bl.x - x) < bl.w / 2 + 6 && Math.abs(bl.z - z) < bl.d / 2 + 6)) continue;
      lampPost(b, x, 0, z, rng.range(0, Math.PI * 2), 6);
    }
    distantCity(b, rng, { rMin: 150, rMax: 560, count: 170, hMin: 35, hMax: 150, mats: F });
  },
  createDynamic(scene) {
    const bl = blimp(scene);
    let t = 0;
    return {
      update(dt) {
        t += dt * 0.025;
        const r = 210;
        bl.position.set(Math.cos(t) * r, 120 + Math.sin(t * 3) * 4, Math.sin(t) * r);
        bl.rotation.y = -t + Math.PI;
      },
      dispose() {
        scene.remove(bl);
      },
    };
  },
};
