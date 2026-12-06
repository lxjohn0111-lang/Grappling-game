// DOCKYARD — a sun-drenched container port on a pier. Container canyons, two ship-to-shore gantry
// cranes, a moored cargo ship, warehouses and oil tanks. Fall in the harbour and you're fish food.
import * as THREE from 'three';
import { MAT, scaleUV } from '../materials.js';
import { makeRng } from '../../engine/util.js';
import {
  container, CONTAINER_COLORS, gantryCrane, cargoShip, warehouse, oilTank, lighthouse, bollard, forklift, pallet,
  crate, drum, fence, lampPost, railing,
} from '../props.js';
import { distantCity, walkway, V3 } from './common.js';

const CL = 12.19;
const CW = 2.44;
const CH = 2.59;

function face(dx, dz) {
  return Math.atan2(-dx, -dz);
}

// stack of containers; returns top height
function stack(b, rng, x, y, z, ry, n) {
  for (let i = 0; i < n; i++) container(b, x, y + i * CH, z, ry + (rng.chance(0.3) ? rng.range(-0.03, 0.03) : 0), rng.pick(CONTAINER_COLORS), rng.int(0, 7));
  const top = y + n * CH;
  if (n > 0) {
    const along = Math.abs(Math.sin(ry)) > 0.5;
    const hx = along ? CW / 2 : CL / 2;
    const hz = along ? CL / 2 : CW / 2;
    b.zone(x - hx + 0.3, z - hz + 0.3, x + hx - 0.3, z + hz - 0.3, top, { name: 'containers' });
    b.anchor(x + (along ? 0 : CL / 2 - 0.3), top - 0.1, z + (along ? CL / 2 - 0.3 : 0));
    b.anchor(x - (along ? 0 : CL / 2 - 0.3), top - 0.1, z - (along ? CL / 2 - 0.3 : 0));
  }
  return top;
}

function floodlight(b, x, y, z, h = 20) {
  b.push(x, y, z);
  b.box(0, 0.4, 0, 1.6, 0.8, 1.6, MAT.concrete, { surface: 'concrete' });
  b.cyl(0, h / 2, 0, 0.35, h, MAT.metalDark, { rTop: 0.25, seg: 12, collide: true });
  b.box(0, h + 0.3, 0, 4, 0.3, 1.2, MAT.metalDark, { surface: 'metal' });
  for (let i = 0; i < 4; i++) {
    b.box(-1.5 + i, h + 0.9, 0.2, 0.8, 0.8, 0.4, MAT.metalDark, { collide: false, rx: 0.4 });
    b.box(-1.5 + i, h + 0.85, 0.42, 0.65, 0.65, 0.04, MAT.lampWhite, { collide: false, rx: 0.4 });
  }
  b.anchor(0, h + 0.3, 0);
  b.anchor(0, h * 0.6, 0.4);
  b.pop();
}

function seagulls(scene) {
  const group = new THREE.Group();
  const geo = new THREE.BufferGeometry();
  // simple V-wing bird, two triangles
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.2, -0.9, 0.15, -0.1, 0, 0, -0.25, 0, 0, 0.2, 0, 0, -0.25, 0.9, 0.15, -0.1], 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.8, side: THREE.DoubleSide });
  const birds = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.userData = { r: 30 + Math.random() * 60, h: 30 + Math.random() * 25, sp: 0.15 + Math.random() * 0.15, ph: Math.random() * 6.28, cx: (Math.random() - 0.5) * 60, cz: (Math.random() - 0.5) * 60 };
    group.add(m);
    birds.push(m);
  }
  scene.add(group);
  return { group, birds };
}

let _pierMat = null;
function pierMat() {
  // sun-bleached concrete reads too bright under the noon sun; tone the big pier slab down
  if (!_pierMat) {
    _pierMat = MAT.concrete.clone();
    _pierMat.color.multiplyScalar(0.7);
  }
  return _pierMat;
}

export default {
  id: 'dockyard',
  name: 'Dockyard',
  desc: 'Container canyons, giant cranes and a very deep harbour.',
  sky: 'noon',
  ambience: 'ambSea',
  killY: -1.5,
  water: 0,
  saturation: 1.08,
  shadowExtent: 60,
  build(b) {
    const rng = makeRng(4242);
    const Q = 4; // quay height

    // ---------------- harbour water + seabed ----------------
    const wg = new THREE.PlaneGeometry(3000, 3000, 1, 1).rotateX(-Math.PI / 2);
    scaleUV(wg, 3000 / 24, 3000 / 24);
    b.geo(wg, MAT.water, 0, 0, 0, 0, 0, 0, 1, 1, 1, { shadow: false, nochunk: true });

    // ---------------- the pier ----------------
    const X0 = -78;
    const X1 = 78;
    const Z0 = -78;
    const Z1 = 12;
    b.box((X0 + X1) / 2, Q - 0.25, (Z0 + Z1) / 2, X1 - X0, 0.5, Z1 - Z0, pierMat(), { surface: 'concrete' });
    b.box((X0 + X1) / 2, Q / 2 - 3, (Z0 + Z1) / 2, X1 - X0 - 0.4, Q + 5.5, Z1 - Z0 - 0.4, MAT.concreteDark, { collide: true, surface: 'concrete' });
    // capping beam + fenders on the sea face
    b.box((X0 + X1) / 2, Q - 0.4, Z1 + 0.3, X1 - X0 + 0.6, 0.8, 0.6, MAT.concreteTrim, { surface: 'concrete' });
    for (let x = X0 + 4; x < X1; x += 8) {
      b.torus(x, 1.6, Z1 + 0.7, 0.55, 0.22, MAT.darkRubber, { rx: 0, ry: 0, rseg: 8, tseg: 16 });
      b.box(x, Q - 1.8, Z1 + 0.65, 1.2, 2.6, 0.5, MAT.darkRubber, { collide: false });
      bollard(b, x + 4, Q, Z1 - 0.7);
    }
    // pier piles visible along the edges
    for (let x = X0 + 2; x < X1; x += 6) {
      b.cyl(x, -2, Z0 - 0.8, 0.5, 6, MAT.concreteDark, { seg: 10, shadow: false });
      b.cyl(x, -2, Z1 + 1.4, 0.5, 6, MAT.concreteDark, { seg: 10, shadow: false });
    }
    for (let z = Z0 + 2; z < Z1; z += 6) {
      b.cyl(X0 - 0.8, -2, z, 0.5, 6, MAT.concreteDark, { seg: 10, shadow: false });
      b.cyl(X1 + 0.8, -2, z, 0.5, 6, MAT.concreteDark, { seg: 10, shadow: false });
    }
    b.zone(X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, Q, { name: 'quay' });
    // markings: crane rails + yellow lane lines
    for (const z of [-7, 7]) b.box(0, Q + 0.02, z, X1 - X0 - 2, 0.06, 0.25, MAT.steel, { collide: false, shadow: false });
    for (const z of [-11, -26, -48]) b.box(0, Q + 0.01, z, X1 - X0 - 4, 0.02, 0.2, MAT.metalYellow, { collide: false, shadow: false });
    // edge railings on the back and sides
    railing(b, V3(X0 + 0.4, Q, Z0 + 0.4), V3(X1 - 0.4, Q, Z0 + 0.4), 1.1, MAT.metalYellow, true);
    railing(b, V3(X0 + 0.4, Q, Z0 + 0.4), V3(X0 + 0.4, Q, Z1 - 3), 1.1, MAT.metalYellow, true);
    railing(b, V3(X1 - 0.4, Q, Z0 + 0.4), V3(X1 - 0.4, Q, Z1 - 3), 1.1, MAT.metalYellow, true);

    // ---------------- gantry cranes ----------------
    gantryCrane(b, -26, Q, 0, 0, MAT.metalBlue);
    gantryCrane(b, 26, Q, 0, 0, MAT.metalRed);
    // machinery house roofs (sniper perches)
    for (const cx of [-26, 26]) {
      b.zone(cx - 3.8, -19.3, cx + 3.8, -10.7, Q + 33.3, { name: 'crane house' });
      b.zone(cx - 3.4, -21, cx - 2.6, 41, Q + 29.1, { name: 'boom' });
      b.zone(cx + 2.6, -21, cx + 3.4, 41, Q + 29.1, { name: 'boom' });
    }
    b.pickup('weapon:sniper', -26, Q + 33.3, -15);
    b.pickup('armor', 26, Q + 33.3, -15);

    // ---------------- cargo ship + gangway ----------------
    cargoShip(b, 0, 0, 34, 0);
    const deck = 7;
    b.zone(-38, 27, 32, 41, deck, { name: 'ship deck' });
    b.zone(-37, 25.5, -31.4, 42.5, 23.8, { name: 'ship bridge' });
    b.zone(30, 30, 40, 38, deck + 2.4, { name: 'forecastle' });
    walkway(b, V3(-8, Q, 10.5), V3(-8, deck + 0.3, 26.8), 1.8, MAT.metal);
    walkway(b, V3(14, Q, 10.5), V3(14, deck + 0.3, 26.8), 1.8, MAT.metal);
    // containers on the hatch covers (lengthwise across the ship)
    const L = 90;
    for (let i = 0; i < 4; i++) {
      const hx = -L * 0.22 + i * 14;
      for (let c = 0; c < 5; c++) {
        const n = rng.pick([0, 1, 1, 2, 2, 3]);
        if ((i === 1 && c === 2) || (i === 2 && c === 0)) continue; // gaps to drop into
        stack(b, rng, hx - 4.9 + c * 2.45, deck + 0.7, 34, Math.PI / 2, n);
      }
    }
    b.pickup('weapon:rail', -34.2, 23.8, 34);
    b.pickup('haste', 36, deck + 2.4, 34);
    b.pickup('health', 26, deck, 29);
    b.pickup('weapon', -24, deck, 39);
    b.spawn(-28, deck, 30, face(0, -1));
    b.spawn(28, deck, 38, face(-1, -1));

    // ---------------- container canyons on the quay ----------------
    const rows = [
      // [x, z, ry, height]
      [-46, -15, 0, 1], [-33, -15, 0, 2], [-20, -15, 0, 1], [6, -15, 0, 3], [19, -15, 0, 2], [32, -15, 0, 1], [46, -15, 0, 2],
      [-33, -17.5, 0, 1], [19, -17.5, 0, 1], [46, -17.5, 0, 3],
      [-40, -32, 0, 3], [-26, -32, 0, 2], [26, -32, 0, 2], [40, -32, 0, 4],
      [-40, -34.5, 0, 2], [26, -34.5, 0, 3], [40, -34.5, 0, 1],
      [-6, -38, Math.PI / 2, 2], [-3.5, -38, Math.PI / 2, 1], [6, -40, Math.PI / 2, 3],
      [-60, -48, Math.PI / 2, 2], [-57.5, -48, Math.PI / 2, 3], [60, -46, Math.PI / 2, 2], [62.5, -46, Math.PI / 2, 1],
    ];
    const tops = [];
    for (const [x, z, ry, n] of rows) tops.push([x, z, stack(b, rng, x, Q, z, ry, n)]);
    b.pickup('damage', 40, Q + 4 * CH, -32);
    b.pickup('weapon', 6, Q + 3 * CH, -15);
    b.pickup('weapon', -40, Q + 3 * CH, -32);
    b.pickup('health', -57.5, Q + 3 * CH, -48);
    // stairs/ramps of stacked crates to climb the canyon
    for (let i = 0; i < 3; i++) crate(b, -12 - i * 1.3, Q + 0, -18.6, 1.25);
    crate(b, -13.3, Q + 1.25, -18.6, 1.25);

    // ---------------- warehouses + tanks ----------------
    warehouse(b, -40, Q, -64, 0, 28, 16, 9);
    warehouse(b, 38, Q, -64, 0, 32, 16, 10);
    b.pickup('weapon:rocket', -40, Q + 10.9, -64);
    b.pickup('weapon', 38, Q + 11.9, -64);
    oilTank(b, -66, Q, -24, 5, 9);
    oilTank(b, -66, Q, -38, 5, 7);
    b.pickup('health', -66, Q + 9.3, -24);
    b.pickup('weapon:minigun', 0, Q, -60);

    // ---------------- ground clutter ----------------
    forklift(b, -8, Q, -26, 0.4);
    forklift(b, 14, Q, -46, -1.2);
    forklift(b, 50, Q, -24, 2.2);
    for (const [x, z, r] of [[-18, -24, 0.2], [-16, -45, 1.1], [30, -24, 0.4], [54, -54, 0], [-52, -28, 0.9], [8, -52, 0.3]]) pallet(b, x, Q, z, r, true);
    for (let i = 0; i < 6; i++) drum(b, 60 + (i % 3) * 0.7, Q, -14 + Math.floor(i / 3) * 0.7, i % 2 ? MAT.metalBlue : MAT.metalRed);
    for (let i = 0; i < 4; i++) crate(b, -60 + i * 1.3, Q, -6, 1.25, rng.range(-0.2, 0.2));
    floodlight(b, 0, Q, -26, 22);
    floodlight(b, -56, Q, 2, 18);
    floodlight(b, 56, Q, 2, 18);
    floodlight(b, -66, Q, -60, 18);
    floodlight(b, 66, Q, -60, 18);
    for (const x of [-70, -50, 50, 70]) lampPost(b, x, Q, -76, Math.PI / 2, 6);
    fence(b, V3(X0 + 2, Q, -72), V3(-58, Q, -72), 2.2);
    fence(b, V3(58, Q, -72), V3(X1 - 2, Q, -72), 2.2);
    b.pickup('weapon', -12, Q, -4);
    b.pickup('weapon', 12, Q, -4);
    b.pickup('armor', 0, Q, -30);
    b.pickup('health', 52, Q, -6);
    b.pickup('weapon:shotgun', -50, Q, -42);
    b.pickup('weapon:grenade', 50, Q, -40);
    for (const [x, z] of [[-48, -8], [-47, -8.8], [10, -28], [54, -30], [55, -29.2], [-20, -52], [24, 4]]) b.barrel(x, Q, z);

    // spawns
    for (const [x, z] of [[-60, -10], [60, -10], [0, -6], [-30, -24], [30, -24], [0, -48], [-48, -56], [48, -56], [-66, -48], [66, -36]]) {
      b.spawn(x, Q, z, face(-x, -z - 20));
    }

    // ---------------- scenery: lighthouse, far shore, buoys ----------------
    lighthouse(b, 140, 0, 120);
    b.cyl(-130, 1, 160, 30, 6, MAT.rock, { seg: 18, rTop: 22, shadow: false });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.cyl(Math.cos(a) * 110, 0.5, 60 + Math.sin(a) * 40, 0.6, 2, i % 2 ? MAT.metalRed : MAT.metalGreen, { rTop: 0.2, seg: 10, shadow: false });
    }
    // distant shore city + hills behind the port
    distantCity(b, rng, { rMin: 380, rMax: 700, count: 110, hMin: 20, hMax: 110, mats: [MAT.facadeGlass, MAT.facadeWhite, MAT.facadeBrick, MAT.facadeGlassTeal] });
    for (let i = 0; i < 18; i++) {
      const a = Math.PI + rng.range(-1.2, 1.2) - Math.PI / 2;
      const r = rng.range(320, 480);
      b.sphere(Math.cos(a) * r, -20, Math.sin(a) * r, rng.range(60, 120), MAT.grass, { sy: 0.4, seg: 18, hseg: 10, shadow: false });
    }
  },
  createDynamic(scene) {
    const gulls = seagulls(scene);
    let t = 0;
    return {
      update(dt) {
        t += dt;
        for (const m of gulls.birds) {
          const u = m.userData;
          const a = u.ph + t * u.sp;
          m.position.set(u.cx + Math.cos(a) * u.r, u.h + Math.sin(t * 0.7 + u.ph) * 2, u.cz + Math.sin(a) * u.r);
          m.rotation.y = -a;
          m.scale.set(1, 1 + Math.sin(t * 9 + u.ph) * 0.5, 1);
        }
        MAT.water.normalMap && MAT.water.normalMap.offset.set(t * 0.004, t * 0.006);
      },
      dispose() {
        scene.remove(gulls.group);
      },
    };
  },
};
