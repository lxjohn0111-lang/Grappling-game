// Weapon definitions + detailed procedural gun models.
// Model convention: muzzle points along -Z, origin at the grip (where the right hand sits), Y up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT } from './materials.js';

export const WEAPONS = {
  pistol: {
    id: 'pistol',
    name: 'Pip Pistol',
    desc: 'Reliable sidearm. Infinite ammo.',
    dmg: 24,
    head: 2.0,
    rate: 5.5,
    auto: false,
    mag: 12,
    reserve: Infinity,
    reload: 1.05,
    spread: 0.5,
    moveSpread: 1.2,
    range: 220,
    pellets: 1,
    recoil: 1.5,
    kick: 1.0,
    knock: 2.5,
    tracer: 0xfff0b0,
    sound: 'pistol',
    vm: [0.2, -0.2, -0.38],
    color: 0xffd23a,
    rarity: 0,
  },
  smg: {
    id: 'smg',
    name: 'Fizz SMG',
    desc: 'Sprays a fizzy hail of bullets.',
    dmg: 13,
    head: 1.6,
    rate: 14,
    auto: true,
    mag: 40,
    reserve: 120,
    reload: 1.5,
    spread: 2.0,
    moveSpread: 1.0,
    range: 160,
    pellets: 1,
    recoil: 0.65,
    kick: 0.6,
    knock: 1.3,
    tracer: 0xffe080,
    sound: 'smg',
    vm: [0.19, -0.2, -0.36],
    color: 0xff8a1a,
    rarity: 1,
  },
  rifle: {
    id: 'rifle',
    name: 'Thumper AR',
    desc: 'Accurate full-auto rifle. Hold Z to aim.',
    dmg: 19,
    head: 1.8,
    rate: 9.5,
    auto: true,
    mag: 30,
    reserve: 120,
    reload: 1.85,
    spread: 0.8,
    moveSpread: 1.2,
    range: 260,
    pellets: 1,
    recoil: 0.9,
    kick: 0.8,
    knock: 1.8,
    zoom: 1.45,
    tracer: 0xffd070,
    sound: 'rifle',
    vm: [0.18, -0.21, -0.32],
    color: 0x2ad1c4,
    rarity: 1,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Splatgun',
    desc: '10 pellets. Shoot the ground to launch yourself!',
    dmg: 11,
    head: 1.5,
    rate: 1.3,
    auto: false,
    mag: 6,
    reserve: 24,
    reload: 0.45,
    perShell: true,
    spread: 6.5,
    moveSpread: 0.3,
    range: 70,
    pellets: 10,
    recoil: 4.5,
    kick: 3,
    knock: 2.8,
    selfKnock: 12,
    tracer: 0xffb060,
    sound: 'shotgun',
    pump: true,
    vm: [0.19, -0.22, -0.34],
    color: 0xff3a3a,
    rarity: 1,
  },
  sniper: {
    id: 'sniper',
    name: 'Longshot',
    desc: 'One-shot headshots. Z to scope.',
    dmg: 100,
    head: 2.5,
    rate: 0.85,
    auto: false,
    mag: 5,
    reserve: 15,
    reload: 2.3,
    spread: 3.5,
    adsSpread: 0.0,
    moveSpread: 1.5,
    range: 600,
    pellets: 1,
    recoil: 6,
    kick: 3.5,
    knock: 14,
    zoom: 4,
    pierce: true,
    tracer: 0xffffff,
    trail: true,
    sound: 'sniper',
    bolt: true,
    vm: [0.17, -0.2, -0.3],
    color: 0x7a5cff,
    rarity: 2,
  },
  rocket: {
    id: 'rocket',
    name: 'Boomer',
    desc: 'Rockets. Rocket-jump by shooting your feet.',
    dmg: 110,
    head: 1,
    rate: 1.05,
    auto: false,
    mag: 4,
    reserve: 8,
    reload: 2.1,
    spread: 0,
    moveSpread: 0,
    range: 400,
    projectile: 'rocket',
    speed: 52,
    splash: 5.5,
    knock: 24,
    recoil: 4,
    kick: 4,
    sound: 'launcher',
    vm: [0.24, -0.25, -0.3],
    color: 0xff5a1a,
    rarity: 2,
  },
  minigun: {
    id: 'minigun',
    name: 'Brrrt-9000',
    desc: 'Spins up. Firing mid-air lets you hover.',
    dmg: 9,
    head: 1.4,
    rate: 22,
    auto: true,
    spinup: 0.5,
    mag: 160,
    reserve: 160,
    reload: 2.8,
    spread: 3.0,
    moveSpread: 0.6,
    range: 180,
    pellets: 1,
    recoil: 0.35,
    kick: 0.4,
    knock: 1.1,
    hover: 1.25,
    tracer: 0xffc060,
    sound: 'minigun',
    vm: [0.22, -0.27, -0.36],
    color: 0xffd23a,
    rarity: 2,
  },
  rail: {
    id: 'rail',
    name: 'Zapper Rail',
    desc: 'Charge, then pierce through everything.',
    dmg: 120,
    head: 1.5,
    rate: 0.9,
    auto: false,
    charge: 0.5,
    mag: 5,
    reserve: 10,
    reload: 2.2,
    spread: 0,
    moveSpread: 0,
    range: 600,
    pellets: 1,
    recoil: 5,
    kick: 3,
    knock: 18,
    zoom: 2.4,
    pierce: true,
    beam: 0x30e8ff,
    sound: 'rail',
    vm: [0.2, -0.22, -0.32],
    color: 0x30e8ff,
    rarity: 3,
  },
  grenade: {
    id: 'grenade',
    name: 'Bouncer',
    desc: 'Bouncy grenades. Pops on direct hits.',
    dmg: 95,
    head: 1,
    rate: 1.7,
    auto: false,
    mag: 6,
    reserve: 12,
    reload: 2.0,
    spread: 0,
    moveSpread: 0,
    range: 300,
    projectile: 'grenade',
    speed: 34,
    splash: 4.8,
    knock: 20,
    recoil: 3,
    kick: 2.5,
    sound: 'grenadeLaunch',
    vm: [0.22, -0.24, -0.32],
    color: 0xff3ab0,
    rarity: 2,
  },
};

export const PICKUP_WEAPONS = ['smg', 'rifle', 'shotgun', 'sniper', 'rocket', 'minigun', 'rail', 'grenade'];

// ---------- part builder ----------
class Parts {
  constructor() {
    this.groups = new Map();
    this.points = {};
    this.cur = 'body';
  }
  set(group) {
    this.cur = group;
    return this;
  }
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    let g = geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(m);
    if (!this.groups.has(this.cur)) this.groups.set(this.cur, new Map());
    const gm = this.groups.get(this.cur);
    if (!gm.has(mat)) gm.set(mat, []);
    gm.get(mat).push(g);
    return this;
  }
  box(w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
  }
  // rounded box via scaled capsule-ish (chamfered) look
  rbox(w, h, d, mat, x, y, z, r = 0.01, rx = 0, ry = 0, rz = 0) {
    const shape = new THREE.Shape();
    const hw = w / 2 - r;
    const hh = h / 2 - r;
    shape.moveTo(-hw, -h / 2);
    shape.lineTo(hw, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh);
    shape.lineTo(w / 2, hh);
    shape.quadraticCurveTo(w / 2, h / 2, hw, h / 2);
    shape.lineTo(-hw, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh);
    shape.lineTo(-w / 2, -hh);
    shape.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);
    const g = new THREE.ExtrudeGeometry(shape, { depth: d - r * 2, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -(d - r * 2) / 2);
    return this.add(g, mat, x, y, z, rx, ry, rz);
  }
  cyl(r, len, mat, x, y, z, seg = 16, axis = 'z', rTop = null) {
    const g = new THREE.CylinderGeometry(rTop ?? r, r, len, seg);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    else if (axis === 'x') g.rotateZ(Math.PI / 2);
    return this.add(g, mat, x, y, z);
  }
  torus(R, r, mat, x, y, z, arc = Math.PI * 2, rx = 0, ry = 0, rz = 0) {
    return this.add(new THREE.TorusGeometry(R, r, 8, 20, arc), mat, x, y, z, rx, ry, rz);
  }
  point(name, x, y, z) {
    this.points[name] = new THREE.Vector3(x, y, z);
    return this;
  }
  build() {
    const root = new THREE.Group();
    for (const [gname, mats] of this.groups) {
      const grp = new THREE.Group();
      grp.name = gname;
      for (const [mat, geos] of mats) {
        const merged = mergeGeometries(geos);
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        grp.add(mesh);
      }
      root.add(grp);
    }
    for (const [n, p] of Object.entries(this.points)) {
      const o = new THREE.Object3D();
      o.name = n;
      o.position.copy(p);
      root.add(o);
    }
    return root;
  }
}

function accentMat(color) {
  return MAT.plastic(color, 0.3);
}

// rail (picatinny) teeth along z
function rail(P, x, y, z0, z1, mat) {
  P.box(0.026, 0.008, Math.abs(z1 - z0), mat, x, y, (z0 + z1) / 2);
  for (let z = Math.min(z0, z1) + 0.008; z < Math.max(z0, z1); z += 0.016) P.box(0.032, 0.008, 0.008, mat, x, y + 0.008, z);
}

function buildPistol(def) {
  const P = new Parts();
  const acc = accentMat(def.color);
  // grip
  P.rbox(0.034, 0.11, 0.05, MAT.grip, 0, -0.045, 0.01, 0.008, 0.22);
  P.box(0.036, 0.02, 0.052, MAT.polymer, 0, -0.105, 0.025, 0.22);
  // frame
  P.rbox(0.032, 0.03, 0.17, MAT.polymer, 0, 0.022, -0.05, 0.006);
  rail(P, 0, 0.002, -0.1, -0.06, MAT.blackMetal);
  // trigger guard + trigger
  P.torus(0.022, 0.004, MAT.polymer, 0, -0.005, -0.03, Math.PI, 0, Math.PI / 2, Math.PI);
  P.box(0.006, 0.02, 0.006, MAT.steel, 0, -0.005, -0.026, 0.3);
  // slide
  P.set('slide');
  P.rbox(0.03, 0.03, 0.19, MAT.gunMetal, 0, 0.05, -0.055, 0.005);
  for (let i = 0; i < 7; i++) P.box(0.032, 0.022, 0.003, MAT.blackMetal, 0, 0.05, 0.02 - i * 0.006);
  P.box(0.031, 0.006, 0.07, acc, 0, 0.066, -0.09);
  P.box(0.012, 0.012, 0.008, MAT.blackMetal, 0, 0.07, 0.03);
  P.box(0.004, 0.01, 0.005, MAT.blackMetal, 0, 0.07, -0.14);
  P.box(0.005, 0.004, 0.004, MAT.lampGreen, 0, 0.077, -0.14);
  P.box(0.031, 0.012, 0.03, MAT.steel, 0.001, 0.055, -0.03);
  P.set('body');
  P.cyl(0.008, 0.02, MAT.steel, 0, 0.045, -0.155, 12);
  P.cyl(0.0045, 0.022, MAT.blackMetal, 0, 0.045, -0.156, 10);
  // hammer
  P.box(0.008, 0.016, 0.01, MAT.steel, 0, 0.06, 0.04, -0.4);
  // mag
  P.set('mag');
  P.box(0.026, 0.1, 0.038, MAT.blackMetal, 0, -0.06, 0.015, 0.22);
  P.box(0.03, 0.012, 0.045, acc, 0, -0.112, 0.028, 0.22);
  P.point('muzzle', 0, 0.045, -0.17);
  P.point('eject', 0.02, 0.06, -0.03);
  P.point('foregrip', -0.01, -0.04, 0.0);
  return P.build();
}

function buildSMG(def) {
  const P = new Parts();
  const acc = accentMat(def.color);
  P.rbox(0.05, 0.07, 0.3, MAT.polymer, 0, 0.03, -0.08, 0.01);
  P.rbox(0.032, 0.1, 0.045, MAT.grip, 0, -0.045, 0.02, 0.008, 0.25);
  P.torus(0.024, 0.004, MAT.polymer, 0, -0.01, -0.025, Math.PI, 0, Math.PI / 2, Math.PI);
  P.box(0.006, 0.02, 0.006, MAT.steel, 0, -0.01, -0.022, 0.3);
  // barrel shroud with vent holes
  P.cyl(0.024, 0.16, MAT.gunMetal, 0, 0.04, -0.3, 18);
  for (let i = 0; i < 6; i++)
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) P.cyl(0.006, 0.004, MAT.blackMetal, Math.sin(a) * 0.024, 0.04 + Math.cos(a) * 0.024, -0.24 - i * 0.022, 8, 'z');
  P.cyl(0.012, 0.05, MAT.blackMetal, 0, 0.04, -0.4, 14);
  P.cyl(0.016, 0.02, MAT.steel, 0, 0.04, -0.42, 6);
  // vertical foregrip
  P.cyl(0.016, 0.08, MAT.grip, 0, -0.035, -0.2, 12, 'y');
  P.box(0.03, 0.01, 0.04, MAT.polymer, 0, 0.0, -0.2);
  // red dot
  P.box(0.03, 0.012, 0.05, MAT.blackMetal, 0, 0.072, -0.06);
  P.cyl(0.018, 0.045, MAT.blackMetal, 0, 0.094, -0.06, 18);
  P.add(new THREE.CircleGeometry(0.015, 16), MAT.scopeGlass, 0, 0.094, -0.083, 0, Math.PI, 0);
  P.box(0.003, 0.003, 0.002, MAT.lampRed, 0, 0.094, -0.07);
  // charging handle + accent
  P.box(0.012, 0.012, 0.03, acc, 0.03, 0.05, 0.0);
  P.box(0.052, 0.012, 0.12, acc, 0, 0.068, -0.17);
  // wire stock
  P.box(0.008, 0.008, 0.18, MAT.steel, 0.018, 0.04, 0.14);
  P.box(0.008, 0.008, 0.18, MAT.steel, -0.018, 0.04, 0.14);
  P.box(0.045, 0.06, 0.012, MAT.grip, 0, 0.02, 0.23);
  P.set('mag');
  P.box(0.026, 0.16, 0.035, MAT.blackMetal, 0, -0.06, -0.12, -0.08);
  P.box(0.03, 0.012, 0.04, acc, 0, -0.14, -0.126, -0.08);
  P.point('muzzle', 0, 0.04, -0.44);
  P.point('eject', 0.03, 0.05, -0.05);
  P.point('foregrip', 0, -0.04, -0.2);
  return P.build();
}

function buildRifle(def) {
  const P = new Parts();
  const acc = accentMat(def.color);
  // lower + upper receiver
  P.rbox(0.045, 0.05, 0.2, MAT.gunMetal, 0, 0.0, -0.04, 0.006);
  P.rbox(0.048, 0.045, 0.24, MAT.gunMetal, 0, 0.045, -0.06, 0.006);
  rail(P, 0, 0.07, -0.18, 0.05, MAT.blackMetal);
  // handguard with M-lok slots
  P.rbox(0.05, 0.05, 0.26, MAT.polymerTan, 0, 0.04, -0.3, 0.012);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) P.box(0.003, 0.012, 0.03, MAT.blackMetal, s * 0.026, 0.04, -0.22 - i * 0.04);
  rail(P, 0, 0.068, -0.42, -0.2, MAT.blackMetal);
  // barrel + flash hider
  P.cyl(0.009, 0.14, MAT.blackMetal, 0, 0.04, -0.5, 12);
  P.cyl(0.014, 0.05, MAT.blackMetal, 0, 0.04, -0.585, 6);
  for (let i = 0; i < 3; i++) P.box(0.03, 0.003, 0.03, MAT.gunMetal, 0, 0.04, -0.585, 0, 0, (i / 3) * Math.PI);
  // front sight post
  P.box(0.01, 0.04, 0.01, MAT.blackMetal, 0, 0.09, -0.42);
  // pistol grip
  P.rbox(0.032, 0.1, 0.045, MAT.grip, 0, -0.06, 0.03, 0.008, 0.3);
  P.torus(0.024, 0.004, MAT.gunMetal, 0, -0.025, -0.02, Math.PI, 0, Math.PI / 2, Math.PI);
  P.box(0.006, 0.02, 0.006, MAT.steel, 0, -0.022, -0.02, 0.3);
  // buffer tube + stock
  P.cyl(0.015, 0.16, MAT.blackMetal, 0, 0.035, 0.13, 14);
  P.rbox(0.042, 0.09, 0.12, MAT.polymerTan, 0, 0.02, 0.2, 0.012);
  P.box(0.044, 0.1, 0.012, MAT.grip, 0, 0.015, 0.265);
  // holo sight
  P.box(0.036, 0.01, 0.06, MAT.blackMetal, 0, 0.08, -0.06);
  P.rbox(0.04, 0.045, 0.05, MAT.gunMetal, 0, 0.11, -0.06, 0.006);
  P.add(new THREE.PlaneGeometry(0.03, 0.028), MAT.scopeGlass, 0, 0.114, -0.05, 0, Math.PI, 0);
  P.box(0.004, 0.004, 0.002, MAT.lampRed, 0, 0.115, -0.07);
  // ejection port cover + forward assist + accent bands
  P.box(0.002, 0.016, 0.05, MAT.steel, 0.026, 0.045, -0.04);
  P.cyl(0.008, 0.02, MAT.steel, 0.028, 0.055, 0.0, 8, 'z');
  P.box(0.052, 0.008, 0.03, acc, 0, 0.04, -0.17);
  P.box(0.052, 0.008, 0.03, acc, 0, 0.04, -0.43);
  P.box(0.044, 0.012, 0.03, acc, 0, 0.065, 0.24);
  // curved mag (segmented)
  P.set('mag');
  for (let i = 0; i < 6; i++) {
    const a = i * 0.07;
    P.box(0.026, 0.03, 0.055, MAT.blackMetal, 0, -0.045 - i * 0.026, -0.08 - Math.sin(a) * 0.08 * i * 0.25, a);
  }
  P.box(0.03, 0.01, 0.06, acc, 0, -0.205, -0.115, 0.38);
  P.point('muzzle', 0, 0.04, -0.62);
  P.point('eject', 0.03, 0.05, -0.04);
  P.point('foregrip', 0, 0.0, -0.3);
  return P.build();
}

function buildShotgun(def) {
  const P = new Parts();
  const acc = accentMat(def.color);
  P.rbox(0.05, 0.07, 0.2, MAT.gunMetal, 0, 0.02, -0.06, 0.008);
  P.cyl(0.016, 0.5, MAT.blackMetal, 0, 0.045, -0.4, 16);
  P.cyl(0.014, 0.42, MAT.gunMetal, 0, 0.012, -0.36, 14);
  P.cyl(0.017, 0.02, MAT.steel, 0, 0.012, -0.57, 14);
  P.cyl(0.018, 0.015, MAT.steel, 0, 0.045, -0.645, 16);
  P.add(new THREE.SphereGeometry(0.004, 8, 6), MAT.brass, 0, 0.064, -0.63);
  P.box(0.006, 0.008, 0.45, MAT.blackMetal, 0, 0.063, -0.4);
  // wooden stock + grip
  P.rbox(0.04, 0.06, 0.1, MAT.gunWood, 0, -0.03, 0.04, 0.012, 0.35);
  P.rbox(0.042, 0.09, 0.2, MAT.gunWood, 0, -0.03, 0.18, 0.015, 0.12);
  P.box(0.044, 0.1, 0.014, MAT.darkRubber, 0, -0.04, 0.285, 0.12);
  P.torus(0.024, 0.004, MAT.gunMetal, 0, -0.02, -0.02, Math.PI, 0, Math.PI / 2, Math.PI);
  P.box(0.006, 0.02, 0.006, MAT.steel, 0, -0.018, -0.018, 0.3);
  // side saddle shells
  for (let i = 0; i < 4; i++) {
    P.cyl(0.0095, 0.05, MAT.plastic(0xd8262f, 0.4), 0.032, 0.025, -0.02 - i * 0.022, 12, 'y');
    P.cyl(0.0098, 0.012, MAT.brass, 0.032, -0.005, -0.02 - i * 0.022, 12, 'y');
  }
  P.box(0.01, 0.06, 0.1, MAT.blackMetal, 0.028, 0.025, -0.053);
  P.box(0.052, 0.01, 0.12, acc, 0, 0.058, -0.07);
  // pump
  P.set('pump');
  P.rbox(0.045, 0.045, 0.14, MAT.gunWood, 0, 0.012, -0.3, 0.012);
  for (let i = 0; i < 6; i++) P.box(0.047, 0.004, 0.006, MAT.blackMetal, 0, 0.012, -0.25 - i * 0.02);
  P.point('muzzle', 0, 0.045, -0.66);
  P.point('eject', 0.03, 0.04, -0.06);
  P.point('foregrip', 0, -0.01, -0.3);
  return P.build();
}

function buildSniper(def) {
  const P = new Parts();
  const acc = accentMat(def.color);
  P.rbox(0.05, 0.06, 0.3, MAT.gunMetal, 0, 0.03, -0.05, 0.008);
  // fluted barrel
  P.cyl(0.013, 0.6, MAT.blackMetal, 0, 0.04, -0.5, 10);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    P.box(0.004, 0.004, 0.4, MAT.gunMetal, Math.cos(a) * 0.012, 0.04 + Math.sin(a) * 0.012, -0.5);
  }
  // muzzle brake
  P.rbox(0.035, 0.03, 0.07, MAT.gunMetal, 0, 0.04, -0.82, 0.006);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) P.box(0.004, 0.018, 0.01, MAT.blackMetal, s * 0.018, 0.04, -0.8 - i * 0.02);
  // stock (thumbhole)
  P.rbox(0.045, 0.06, 0.32, def.color ? MAT.polymer : MAT.polymer, 0, -0.01, 0.0, 0.012);
  P.rbox(0.044, 0.12, 0.14, MAT.polymer, 0, -0.01, 0.22, 0.014);
  P.box(0.046, 0.13, 0.014, MAT.darkRubber, 0, -0.01, 0.295);
  P.rbox(0.046, 0.03, 0.12, acc, 0, 0.055, 0.2, 0.01);
  P.rbox(0.03, 0.09, 0.04, MAT.grip, 0, -0.06, 0.06, 0.008, 0.25);
  P.torus(0.024, 0.004, MAT.gunMetal, 0, -0.035, 0.0, Math.PI, 0, Math.PI / 2, Math.PI);
  // scope
  P.cyl(0.021, 0.3, MAT.blackMetal, 0, 0.11, -0.08, 20);
  P.cyl(0.03, 0.06, MAT.blackMetal, 0, 0.11, -0.25, 20, 'z', 0.021);
  P.cyl(0.027, 0.05, MAT.blackMetal, 0, 0.11, 0.08, 20, 'z');
  P.add(new THREE.CircleGeometry(0.028, 24), MAT.scopeGlass, 0, 0.11, -0.281, 0, Math.PI, 0);
  P.add(new THREE.CircleGeometry(0.024, 24), MAT.scopeGlass, 0, 0.11, 0.106, 0, 0, 0);
  P.cyl(0.012, 0.03, MAT.gunMetal, 0, 0.14, -0.08, 12, 'y');
  P.cyl(0.012, 0.03, MAT.gunMetal, 0.03, 0.11, -0.08, 12, 'x');
  P.box(0.022, 0.03, 0.022, MAT.gunMetal, 0, 0.08, -0.16);
  P.box(0.022, 0.03, 0.022, MAT.gunMetal, 0, 0.08, 0.0);
  P.torus(0.022, 0.004, acc, 0, 0.11, -0.2, Math.PI * 2);
  // bipod folded
  for (const s of [-1, 1]) P.box(0.008, 0.008, 0.18, MAT.blackMetal, s * 0.015, 0.0, -0.32);
  P.set('bolt');
  P.cyl(0.012, 0.06, MAT.steel, 0.028, 0.05, 0.02, 10, 'x');
  P.add(new THREE.SphereGeometry(0.014, 10, 8), MAT.steel, 0.06, 0.05, 0.02);
  P.set('mag');
  P.rbox(0.03, 0.06, 0.06, MAT.blackMetal, 0, -0.02, -0.08, 0.006);
  P.point('muzzle', 0, 0.04, -0.86);
  P.point('eject', 0.03, 0.05, -0.02);
  P.point('foregrip', 0, -0.02, -0.25);
  P.point('scope', 0, 0.11, 0.1);
  return P.build();
}

function buildRocket(def) {
  const P = new Parts();
  P.cyl(0.06, 0.8, MAT.metalGreen, 0, 0.05, -0.18, 24);
  for (const z of [-0.5, -0.3, 0.05, 0.16]) P.cyl(0.064, 0.025, MAT.blackMetal, 0, 0.05, z, 24);
  P.add(new THREE.CylinderGeometry(0.09, 0.062, 0.1, 24, 1, true).rotateX(Math.PI / 2), MAT.blackMetal, 0, 0.05, 0.27);
  P.add(new THREE.CylinderGeometry(0.066, 0.075, 0.06, 24, 1, true).rotateX(Math.PI / 2), MAT.gunMetal, 0, 0.05, -0.6);
  P.add(new THREE.CylinderGeometry(0.067, 0.067, 0.12, 24, 1, true).rotateX(Math.PI / 2), MAT.hazard, 0, 0.05, -0.15);
  P.rbox(0.035, 0.1, 0.05, MAT.grip, 0, -0.05, 0.02, 0.008, 0.2);
  P.rbox(0.035, 0.09, 0.045, MAT.grip, 0, -0.04, -0.3, 0.008, 0.1);
  P.box(0.06, 0.03, 0.12, MAT.blackMetal, 0, -0.005, -0.02);
  // sight
  P.rbox(0.03, 0.05, 0.08, MAT.blackMetal, -0.07, 0.1, -0.1, 0.006);
  P.add(new THREE.CircleGeometry(0.014, 16), MAT.scopeGlass, -0.07, 0.105, -0.141, 0, Math.PI, 0);
  P.box(0.05, 0.01, 0.01, MAT.blackMetal, -0.04, 0.09, -0.1);
  // warhead peeking out
  P.set('warhead');
  P.add(new THREE.ConeGeometry(0.045, 0.12, 20).rotateX(-Math.PI / 2), MAT.metalRed, 0, 0.05, -0.68);
  P.cyl(0.045, 0.04, MAT.metalWhite, 0, 0.05, -0.6, 20);
  P.point('muzzle', 0, 0.05, -0.62);
  P.point('foregrip', 0, -0.04, -0.3);
  P.point('back', 0, 0.05, 0.3);
  return P.build();
}

function buildMinigun(def) {
  const P = new Parts();
  const acc = accentMat(def.color);
  // housing
  P.rbox(0.12, 0.12, 0.22, MAT.gunMetal, 0, 0.03, 0.02, 0.02);
  P.rbox(0.08, 0.06, 0.12, acc, 0, 0.11, 0.03, 0.015);
  P.cyl(0.05, 0.06, MAT.blackMetal, 0, 0.03, 0.15, 20);
  // top carry handle
  P.box(0.02, 0.06, 0.02, MAT.blackMetal, 0, 0.16, -0.04);
  P.box(0.02, 0.06, 0.02, MAT.blackMetal, 0, 0.16, 0.1);
  P.cyl(0.015, 0.16, MAT.grip, 0, 0.19, 0.03, 12);
  // grip
  P.rbox(0.035, 0.1, 0.045, MAT.grip, 0, -0.07, 0.06, 0.008, 0.15);
  // ammo box + feed chute
  P.rbox(0.09, 0.12, 0.14, MAT.metalGreen, 0.1, -0.06, 0.05, 0.01);
  P.box(0.02, 0.02, 0.1, MAT.blackMetal, 0.1, -0.06, 0.05);
  for (let i = 0; i < 8; i++) P.cyl(0.006, 0.03, MAT.brass, 0.06 - i * 0.004, 0.01 + i * 0.008, -0.06 + i * 0.002, 6, 'x');
  // barrels cluster
  P.set('barrels');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    P.cyl(0.011, 0.42, MAT.blackMetal, Math.cos(a) * 0.035, Math.sin(a) * 0.035, -0.3, 10);
    P.cyl(0.006, 0.02, MAT.blackMetal, Math.cos(a) * 0.035, Math.sin(a) * 0.035, -0.515, 8);
  }
  for (const z of [-0.15, -0.35, -0.5]) P.cyl(0.055, 0.02, MAT.steel, 0, 0, z, 18);
  P.cyl(0.015, 0.45, MAT.steel, 0, 0, -0.3, 10);
  P.point('muzzle', 0, 0.03, -0.53);
  P.point('eject', 0.06, -0.02, -0.02);
  P.point('foregrip', 0, 0.19, -0.03);
  const root = P.build();
  root.getObjectByName('barrels').position.set(0, 0.03, 0);
  return root;
}

function buildRail(def) {
  const P = new Parts();
  const white = MAT.plastic(0xeef2f5, 0.25);
  P.rbox(0.07, 0.08, 0.3, white, 0, 0.03, -0.02, 0.02);
  P.rbox(0.035, 0.1, 0.045, MAT.grip, 0, -0.06, 0.04, 0.008, 0.25);
  P.rbox(0.05, 0.08, 0.14, white, 0, 0.0, 0.21, 0.015);
  // rails
  for (const s of [-1, 1]) {
    P.box(0.014, 0.024, 0.5, MAT.gunMetal, s * 0.03, 0.04, -0.38);
    P.box(0.006, 0.03, 0.48, MAT.copper, s * 0.022, 0.04, -0.38);
  }
  P.set('coils');
  for (let i = 0; i < 6; i++) P.torus(0.034, 0.006, MAT.lampCyan, 0, 0.04, -0.2 - i * 0.07);
  P.set('body');
  // capacitors
  for (let i = 0; i < 3; i++) P.cyl(0.012, 0.08, MAT.lampCyan, -0.045, 0.06 - i * 0.025, -0.02, 12);
  P.box(0.012, 0.09, 0.1, MAT.gunMetal, -0.04, 0.035, -0.02);
  P.add(new THREE.SphereGeometry(0.024, 16, 12), MAT.lampCyan, 0, 0.09, 0.04);
  P.cyl(0.03, 0.02, MAT.gunMetal, 0, 0.09, 0.04, 16, 'y');
  P.box(0.074, 0.01, 0.2, MAT.plastic(0x30e8ff, 0.25), 0, 0.072, -0.02);
  P.point('muzzle', 0, 0.04, -0.64);
  P.point('foregrip', 0, -0.02, -0.2);
  return P.build();
}

function buildGrenade(def) {
  const P = new Parts();
  const acc = accentMat(def.color);
  P.cyl(0.04, 0.22, MAT.gunMetal, 0, 0.04, -0.28, 18);
  P.cyl(0.044, 0.03, acc, 0, 0.04, -0.4, 18);
  P.rbox(0.05, 0.06, 0.16, MAT.polymer, 0, 0.03, -0.02, 0.01);
  P.rbox(0.032, 0.1, 0.045, MAT.grip, 0, -0.06, 0.04, 0.008, 0.25);
  P.rbox(0.032, 0.09, 0.04, MAT.grip, 0, -0.06, -0.3, 0.008, 0.0);
  P.rbox(0.045, 0.07, 0.16, MAT.polymer, 0, 0.0, 0.18, 0.012);
  P.box(0.047, 0.012, 0.1, acc, 0, 0.04, 0.18);
  P.box(0.01, 0.03, 0.01, MAT.blackMetal, 0, 0.09, -0.36);
  P.set('drum');
  P.cyl(0.07, 0.12, MAT.gunMetal, 0, 0, 0, 24);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    P.cyl(0.02, 0.122, MAT.blackMetal, Math.cos(a) * 0.042, Math.sin(a) * 0.042, 0, 12);
    P.cyl(0.018, 0.124, acc, Math.cos(a) * 0.042, Math.sin(a) * 0.042, 0.002, 12);
  }
  P.point('muzzle', 0, 0.04, -0.42);
  P.point('foregrip', 0, -0.04, -0.3);
  const root = P.build();
  root.getObjectByName('drum').position.set(0, 0.0, -0.12);
  return root;
}

const BUILDERS = {
  pistol: buildPistol,
  smg: buildSMG,
  rifle: buildRifle,
  shotgun: buildShotgun,
  sniper: buildSniper,
  rocket: buildRocket,
  minigun: buildMinigun,
  rail: buildRail,
  grenade: buildGrenade,
};

const TEMPLATES = {};
export function buildWeaponModel(id) {
  if (!TEMPLATES[id]) TEMPLATES[id] = BUILDERS[id](WEAPONS[id]);
  const m = TEMPLATES[id].clone(true);
  m.userData.weaponId = id;
  return m;
}

// Rocket projectile model
let ROCKET = null;
export function rocketModel() {
  if (!ROCKET) {
    const P = new Parts();
    P.cyl(0.045, 0.3, MAT.metalWhite, 0, 0, 0, 16);
    P.add(new THREE.ConeGeometry(0.045, 0.14, 16).rotateX(-Math.PI / 2), MAT.metalRed, 0, 0, -0.22);
    for (let i = 0; i < 4; i++) P.box(0.004, 0.08, 0.08, MAT.metalRed, 0, 0, 0.14, 0, 0, (i / 4) * Math.PI);
    P.cyl(0.03, 0.04, MAT.blackMetal, 0, 0, 0.17, 12);
    ROCKET = P.build();
  }
  return ROCKET.clone(true);
}

let GRENADE = null;
export function grenadeModel() {
  if (!GRENADE) {
    const P = new Parts();
    P.add(new THREE.SphereGeometry(0.08, 18, 14), MAT.gloss(0xff3ab0));
    P.torus(0.08, 0.012, MAT.blackMetal, 0, 0, 0, Math.PI * 2, Math.PI / 2);
    P.torus(0.08, 0.012, MAT.blackMetal, 0, 0, 0, Math.PI * 2, 0, Math.PI / 2);
    P.cyl(0.025, 0.04, MAT.steel, 0, 0.085, 0, 12, 'y');
    P.add(new THREE.SphereGeometry(0.012, 8, 6), MAT.lampRed, 0, 0.108, 0);
    GRENADE = P.build();
  }
  return GRENADE.clone(true);
}

let NADE = null;
export function handGrenadeModel() {
  if (!NADE) {
    const P = new Parts();
    P.add(new THREE.SphereGeometry(0.07, 18, 14), MAT.gloss(0x3d7a4c), 0, 0, 0, 0, 0, 0, 1, 1.15, 1);
    for (let i = 0; i < 5; i++) P.torus(0.07 * Math.sin(((i + 1) / 6) * Math.PI), 0.006, MAT.gloss(0x2a5a35), 0, -0.07 + (i + 1) * 0.027, 0, Math.PI * 2, Math.PI / 2);
    P.cyl(0.022, 0.04, MAT.steel, 0, 0.09, 0, 12, 'y');
    P.box(0.015, 0.07, 0.025, MAT.steel, 0.025, 0.07, 0, 0, 0, -0.3);
    P.torus(0.02, 0.004, MAT.steel, -0.02, 0.11, 0, Math.PI * 2, 0, Math.PI / 2);
    NADE = P.build();
  }
  return NADE.clone(true);
}

// Render weapon icons to data URLs using the main renderer (used by the HUD/kill feed)
export function renderWeaponIcons(renderer) {
  const icons = {};
  const scene = new THREE.Scene();
  scene.environment = null;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 2.2));
  const dl = new THREE.DirectionalLight(0xffffff, 3);
  dl.position.set(1, 2, 3);
  scene.add(dl);
  const cam = new THREE.OrthographicCamera(-0.5, 0.5, 0.25, -0.25, 0.01, 10);
  const rt = new THREE.WebGLRenderTarget(256, 128);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const prevTarget = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  const buf = new Uint8Array(256 * 128 * 4);
  for (const id of Object.keys(WEAPONS)) {
    const m = buildWeaponModel(id);
    m.rotation.y = -Math.PI / 2;
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const s = 0.9 / Math.max(size.z, size.y * 2);
    m.scale.setScalar(s);
    m.position.copy(c).multiplyScalar(-s);
    scene.add(m);
    cam.position.set(0, 0, 3);
    cam.lookAt(0, 0, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, 256, 128, buf);
    const img = ctx.createImageData(256, 128);
    // flip Y + make a white silhouette with subtle shading for HUD style
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 256; x++) {
        const si = ((127 - y) * 256 + x) * 4;
        const di = (y * 256 + x) * 4;
        const a = buf[si + 3];
        const l = Math.min(255, (buf[si] * 0.3 + buf[si + 1] * 0.59 + buf[si + 2] * 0.11) * 0.6 + 140);
        img.data[di] = l;
        img.data[di + 1] = l;
        img.data[di + 2] = l;
        img.data[di + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    icons[id] = canvas.toDataURL();
    scene.remove(m);
  }
  renderer.setRenderTarget(prevTarget);
  renderer.toneMapping = prevTone;
  renderer.setClearColor(prevClear, prevAlpha);
  rt.dispose();
  return icons;
}
