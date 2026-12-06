// High level visual effects built on the particle primitives.
import * as THREE from 'three';
import { Particles, Debris, Decals, Beams, Fireballs, LightPool } from '../engine/particles.js';
import { spriteTexture, decalAtlas } from '../engine/textures.js';
import { rand } from '../engine/util.js';
import { MAT } from './materials.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _d = new THREE.Vector3();

function colArr(c, mul = 1) {
  const col = new THREE.Color(c);
  return [col.r * mul, col.g * mul, col.b * mul];
}

export class Effects {
  constructor(game) {
    this.game = game;
    const scene = game.scene;
    const world = game.world;
    this.tex = {
      soft: spriteTexture('soft'),
      smoke: spriteTexture('smoke'),
      flash: spriteTexture('flash'),
      ring: spriteTexture('ring'),
    };
    this.sparks = new Particles(scene, { max: 1500, texture: this.tex.soft, additive: true, renderOrder: 12 });
    this.flashes = new Particles(scene, { max: 64, texture: this.tex.flash, additive: true, renderOrder: 13 });
    this.glows = new Particles(scene, { max: 300, texture: this.tex.soft, additive: true, renderOrder: 12 });
    this.smoke = new Particles(scene, { max: 600, texture: this.tex.smoke, additive: false, renderOrder: 8 });
    this.drops = new Particles(scene, { max: 800, texture: this.tex.soft, additive: false, renderOrder: 9 });
    this.rings = new Particles(scene, { max: 40, texture: this.tex.ring, additive: true, renderOrder: 12 });
    this.tracers = new Particles(scene, { max: 400, texture: this.tex.soft, additive: true, renderOrder: 12 });
    // goo chunks
    const gooGeo = new THREE.IcosahedronGeometry(0.16, 2);
    const gooMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0.4, envMapIntensity: 1.3 });
    this.goo = new Debris(scene, world, gooGeo, gooMat, { max: 140, bounce: 0.45, friction: 0.7, radius: 0.12, life: 6, castShadow: true });
    // googly eyes that pop out on death
    const eyeGeo = this.makeEyeGeometry();
    const eyeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1 });
    this.eyes = new Debris(scene, world, eyeGeo, eyeMat, { max: 24, bounce: 0.6, friction: 0.75, radius: 0.1, life: 7, castShadow: true, onBounce: (it, v) => this.game.sfx('bonk', it.p, Math.min(1, v / 8), 0, 1.6) });
    // brass shells
    const shellGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.03, 8);
    shellGeo.rotateZ(Math.PI / 2);
    this.shells = new Debris(scene, world, shellGeo, MAT.brass, { max: 80, bounce: 0.4, friction: 0.6, radius: 0.01, life: 4, onBounce: (it, v) => this.game.sfx('shell', it.p, Math.min(0.5, v / 10), 0, 1) });
    const bigShellGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8);
    bigShellGeo.rotateZ(Math.PI / 2);
    this.redShells = new Debris(scene, world, bigShellGeo, MAT.plastic(0xd8262f, 0.4), { max: 30, bounce: 0.35, friction: 0.6, radius: 0.015, life: 4 });
    // debris chips
    const chipGeo = new THREE.BoxGeometry(0.06, 0.04, 0.05);
    this.chips = new Debris(scene, world, chipGeo, MAT.concrete, { max: 120, bounce: 0.3, friction: 0.5, radius: 0.03, life: 3 });
    this.splinters = new Debris(scene, world, new THREE.BoxGeometry(0.02, 0.02, 0.12), MAT.wood, { max: 60, bounce: 0.3, friction: 0.5, radius: 0.02, life: 3 });
    this.metalBits = new Debris(scene, world, new THREE.BoxGeometry(0.15, 0.03, 0.12), MAT.metalRed, { max: 40, bounce: 0.35, friction: 0.6, radius: 0.05, life: 6, castShadow: true });
    this.decals = new Decals(scene, decalAtlas(), 450);
    this.beams = new Beams(scene, 14);
    this.fireballs = new Fireballs(scene, 8);
    this.lights = new LightPool(scene, 3);
    this._hit = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null };
  }

  makeEyeGeometry() {
    const white = new THREE.CylinderGeometry(0.1, 0.1, 0.04, 20);
    const pupil = new THREE.CylinderGeometry(0.05, 0.05, 0.05, 16);
    pupil.translate(0.02, 0.0, 0.02);
    const geos = [white.toNonIndexed(), pupil.toNonIndexed()];
    const cols = [[1, 1, 1], [0.02, 0.02, 0.02]];
    geos.forEach((g, i) => {
      const n = g.getAttribute('position').count;
      const c = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) c.set(cols[i], k * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    });
    const merged = new THREE.BufferGeometry();
    const pos = [];
    const nor = [];
    const col = [];
    for (const g of geos) {
      pos.push(...g.getAttribute('position').array);
      nor.push(...g.getAttribute('normal').array);
      col.push(...g.getAttribute('color').array);
    }
    merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return merged;
  }

  // ---------- weapons ----------
  muzzleFlash(fighter, pos, dir, def) {
    const big = def.id === 'shotgun' || def.id === 'sniper' || def.id === 'rocket';
    if (!fighter.isPlayer || this.game.thirdPerson) {
      this.flashes.spawn({ pos, life: 0.05, size: big ? 0.9 : 0.5, size1: big ? 1.1 : 0.6, color: [6, 4.2, 2.2], alpha: 1 });
    }
    if (def.beam) this.flashes.spawn({ pos, life: 0.08, size: 0.7, color: [1, 4, 6] });
    this.lights.flash(pos, def.beam ? 0x40e8ff : 0xffb060, big ? 40 : 18, big ? 10 : 7, 0.06);
    // smoke wisp
    if (big || Math.random() < 0.3) this.smoke.spawn({ pos: _v.copy(pos).addScaledVector(dir, 0.2), vel: _v2.copy(dir).multiplyScalar(1.5).add(new THREE.Vector3(0, 0.6, 0)), life: big ? 1.2 : 0.6, size: 0.2, size1: big ? 1.4 : 0.6, color: [0.9, 0.9, 0.9], alpha: big ? 0.35 : 0.18, drag: 2 });
    // casing ejection (third person / bots)
    if (!fighter.isPlayer || this.game.thirdPerson) {
      if (def.id !== 'rocket' && def.id !== 'rail' && def.id !== 'grenade') this.ejectShell(pos, dir, def.id === 'shotgun');
    }
  }

  ejectShell(pos, dir, red = false, velBase = null) {
    const right = _d.set(-dir.z, 0, dir.x).normalize();
    const v = right.clone().multiplyScalar(rand(2, 3.5)).add(new THREE.Vector3(0, rand(1.5, 3), 0)).addScaledVector(dir, rand(-0.5, 0.5));
    if (velBase) v.add(velBase);
    (red ? this.redShells : this.shells).spawn(_v.copy(pos).addScaledVector(dir, -0.25), v, { spin: 25 });
  }

  tracer(from, to, color, width = 0.03) {
    const d = _d.subVectors(to, from);
    const len = d.length();
    if (len < 1.5) return;
    d.multiplyScalar(1 / len);
    const speed = 450;
    const c = colArr(color, 3);
    this.tracers.spawn({ pos: from, vel: _v.copy(d).multiplyScalar(speed), life: Math.max(0.03, len / speed), size: width, stretch: 0.012, color: c, alpha: 0.9 });
  }

  impact(point, normal, surface, opts = {}) {
    const n = normal;
    const small = opts.small;
    switch (surface) {
      case 'metal':
        for (let i = 0; i < (small ? 4 : 9); i++) {
          const v = _v.copy(n).multiplyScalar(rand(2, 7)).add(_v2.set(rand(-4, 4), rand(-1, 5), rand(-4, 4)));
          this.sparks.spawn({ pos: point, vel: v, life: rand(0.15, 0.45), size: 0.025, stretch: 0.03, color: [8, 4, 1.2], color1: [3, 0.6, 0.1], gravity: 18, drag: 1 });
        }
        this.decals.add(point, n, 0.12, 0, 0x777777);
        this.game.sfx(Math.random() < 0.3 ? 'ricochet' : 'impactMetal', point, 0.5);
        break;
      case 'wood':
        for (let i = 0; i < 3; i++) this.splinters.spawn(point.clone().addScaledVector(n, 0.05), _v.copy(n).multiplyScalar(rand(2, 5)).add(_v2.set(rand(-2, 2), rand(0, 3), rand(-2, 2))), { scale: rand(0.6, 1.2), spin: 20, life: 2 });
        this.dust(point, n, [0.55, 0.42, 0.3], small);
        this.decals.add(point, n, 0.13, 0, 0xffffff);
        this.game.sfx('impactWood', point, 0.5);
        break;
      case 'glass':
        for (let i = 0; i < 6; i++) this.sparks.spawn({ pos: point, vel: _v.copy(n).multiplyScalar(rand(1, 4)).add(_v2.set(rand(-2, 2), rand(-1, 2), rand(-2, 2))), life: rand(0.3, 0.6), size: 0.03, color: [2, 2.4, 2.6], gravity: 15 });
        this.game.sfx('impactMetal', point, 0.4, 0, 1.5);
        break;
      case 'water':
        for (let i = 0; i < 10; i++) this.drops.spawn({ pos: point, vel: _v.set(rand(-1.5, 1.5), rand(3, 7), rand(-1.5, 1.5)), life: rand(0.4, 0.8), size: 0.08, color: [0.85, 0.95, 1], alpha: 0.8, gravity: 18 });
        break;
      case 'grass':
        this.dust(point, n, [0.38, 0.5, 0.25], small);
        this.decals.add(point, n, 0.12, 0, 0x555555);
        this.game.sfx('impactConcrete', point, 0.4, 0, 0.8);
        break;
      default:
        for (let i = 0; i < (small ? 1 : 3); i++) this.chips.spawn(point.clone().addScaledVector(n, 0.04), _v.copy(n).multiplyScalar(rand(2, 5)).add(_v2.set(rand(-2, 2), rand(0, 3), rand(-2, 2))), { scale: rand(0.5, 1.2), spin: 20, life: 2 });
        for (let i = 0; i < 3; i++) this.sparks.spawn({ pos: point, vel: _v.copy(n).multiplyScalar(rand(2, 5)).add(_v2.set(rand(-3, 3), rand(-1, 3), rand(-3, 3))), life: rand(0.08, 0.2), size: 0.02, stretch: 0.02, color: [5, 3, 1.2], gravity: 10 });
        this.dust(point, n, [0.6, 0.58, 0.55], small);
        this.decals.add(point, n, 0.13, 0, 0xffffff);
        this.game.sfx('impactConcrete', point, 0.5);
    }
  }

  dust(point, n, col, small) {
    for (let i = 0; i < (small ? 1 : 3); i++) {
      this.smoke.spawn({ pos: _v.copy(point).addScaledVector(n, 0.1), vel: _v2.copy(n).multiplyScalar(rand(0.5, 1.6)).add(new THREE.Vector3(rand(-0.4, 0.4), rand(0, 0.6), rand(-0.4, 0.4))), life: rand(0.6, 1.2), size: 0.15, size1: rand(0.5, 0.9), color: col, alpha: 0.35, drag: 2.5 });
    }
  }

  jellyHit(point, dir, color, dmg) {
    const c = colArr(color, 1);
    const n = Math.min(12, 3 + Math.floor(dmg / 8));
    for (let i = 0; i < n; i++) {
      const v = _v.copy(dir).multiplyScalar(rand(1, 5)).add(_v2.set(rand(-3, 3), rand(0, 4), rand(-3, 3)));
      this.drops.spawn({ pos: point, vel: v, life: rand(0.4, 0.8), size: rand(0.05, 0.12), color: c, alpha: 0.95, gravity: 20, drag: 0.5 });
    }
    if (dmg > 15) this.goo.spawn(point.clone(), _v.copy(dir).multiplyScalar(rand(2, 4)).add(_v2.set(rand(-2, 2), rand(1, 4), rand(-2, 2))), { scale: rand(0.25, 0.45), color, spin: 6, life: 2.5, squash: true });
    // splat on the surface behind
    const h = this.game.world.raycast(point, dir, 5, this._hit);
    if (h) this.decals.add(h.point, h.normal, rand(0.4, 0.8), 2 + (Math.random() < 0.5 ? 1 : 0), color);
  }

  gooBurst(pos, color, vel, big = true) {
    const c = colArr(color, 1);
    const center = pos.clone().add(new THREE.Vector3(0, 0.8, 0));
    for (let i = 0; i < (big ? 18 : 8); i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0.2, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(4, 11)).addScaledVector(vel, 0.4);
      this.goo.spawn(center.clone().add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.4, 0.4), rand(-0.3, 0.3))), v, { scale: rand(0.4, 1.0), color, spin: 8, life: rand(4, 6), squash: true });
    }
    for (let i = 0; i < 40; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0, 1.5), rand(-1, 1)).normalize().multiplyScalar(rand(3, 12));
      this.drops.spawn({ pos: center, vel: v, life: rand(0.5, 1.1), size: rand(0.08, 0.2), color: c, alpha: 1, gravity: 20, drag: 0.4 });
    }
    // googly eyes pop out
    for (let i = 0; i < 2; i++) {
      const v = new THREE.Vector3(rand(-3, 3), rand(6, 10), rand(-3, 3)).addScaledVector(vel, 0.3);
      this.eyes.spawn(center.clone().add(new THREE.Vector3(0, 0.35, 0)), v, { scale: 1.1, spin: 14, life: 7 });
    }
    this.rings.spawn({ pos: center, life: 0.35, size: 0.5, size1: 4, color: c.map((x) => x * 1.5), alpha: 0.8 });
    this.smoke.spawn({ pos: center, vel: new THREE.Vector3(0, 0.5, 0), life: 1, size: 1, size1: 2.5, color: c.map((x) => x * 0.8 + 0.2), alpha: 0.4, drag: 2 });
    // splats on nearby surfaces
    for (let i = 0; i < 7; i++) {
      const d = new THREE.Vector3(rand(-1, 1), rand(-1, 0.3), rand(-1, 1)).normalize();
      const h = this.game.world.raycast(center, d, 6, this._hit);
      if (h) this.decals.add(h.point, h.normal, rand(0.6, 1.4), 2 + (i % 2), color);
    }
    this.lights.flash(center, color, 15, 8, 0.15);
  }

  explosion(pos, radius) {
    this.fireballs.spawn(pos, radius * 0.55, 0.9);
    this.fireballs.spawn(pos.clone().add(new THREE.Vector3(rand(-0.5, 0.5), 0.4, rand(-0.5, 0.5))), radius * 0.35, 0.7);
    for (let i = 0; i < 60; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-0.3, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(8, 26));
      this.sparks.spawn({ pos, vel: v, life: rand(0.3, 1.0), size: rand(0.03, 0.07), stretch: 0.025, color: [9, 5, 1.5], color1: [3, 0.6, 0.1], gravity: 16, drag: 1.2 });
    }
    for (let i = 0; i < 14; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1, 4));
      this.smoke.spawn({ pos: pos.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(0, 0.5), rand(-0.5, 0.5))), vel: v.add(new THREE.Vector3(0, 1.2, 0)), life: rand(1.8, 3.2), size: radius * 0.3, size1: radius * rand(0.8, 1.3), color: [0.25, 0.23, 0.22], color1: [0.5, 0.48, 0.46], alpha: 0.55, drag: 1.5, rotSpeed: rand(-0.5, 0.5) });
    }
    for (let i = 0; i < 8; i++) {
      this.chips.spawn(pos.clone(), new THREE.Vector3(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)).multiplyScalar(rand(5, 12)), { scale: rand(1, 2.5), spin: 20, life: 3 });
    }
    this.rings.spawn({ pos, life: 0.3, size: 1, size1: radius * 3, color: [3, 2.2, 1.4], alpha: 0.7 });
    this.flashes.spawn({ pos, life: 0.12, size: radius * 1.6, size1: radius * 2.2, color: [6, 4, 2], alpha: 1 });
    this.lights.flash(pos, 0xff9040, 120, radius * 4, 0.35);
    const h = this.game.world.raycast(pos, new THREE.Vector3(0, -1, 0), radius, this._hit);
    if (h) this.decals.add(h.point, h.normal, radius * 0.9, 1, 0xffffff);
  }

  hookImpact(point, normal, surface) {
    for (let i = 0; i < 8; i++) {
      const v = _v.copy(normal).multiplyScalar(rand(2, 6)).add(_v2.set(rand(-3, 3), rand(-1, 3), rand(-3, 3)));
      this.sparks.spawn({ pos: point, vel: v, life: rand(0.15, 0.4), size: 0.03, stretch: 0.03, color: [6, 4, 2], gravity: 16 });
    }
    this.dust(point, normal, surface === 'grass' ? [0.4, 0.5, 0.3] : [0.65, 0.62, 0.58], false);
    this.rings.spawn({ pos: _v.copy(point).addScaledVector(normal, 0.05), life: 0.2, size: 0.2, size1: 1.4, color: [2, 2, 2], alpha: 0.6 });
  }

  landPuff(pos, impact, color) {
    const n = Math.min(10, Math.floor(impact / 2));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.smoke.spawn({ pos: _v.set(pos.x + Math.cos(a) * 0.3, pos.y + 0.05, pos.z + Math.sin(a) * 0.3), vel: _v2.set(Math.cos(a) * rand(1.5, 3), 0.3, Math.sin(a) * rand(1.5, 3)), life: rand(0.4, 0.8), size: 0.2, size1: 0.7, color: [0.75, 0.73, 0.7], alpha: 0.3, drag: 3 });
    }
    if (impact > 14) this.decals.add(pos.clone().add(new THREE.Vector3(0, 0.01, 0)), new THREE.Vector3(0, 1, 0), 1.0, 2, color);
  }

  puff(pos, color, n = 10) {
    const c = colArr(color, 1.2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.drops.spawn({ pos: _v.set(pos.x, pos.y + 0.1, pos.z), vel: _v2.set(Math.cos(a) * 4, rand(-1, 0.5), Math.sin(a) * 4), life: 0.35, size: 0.1, color: c, alpha: 0.8, drag: 4 });
    }
    this.rings.spawn({ pos: _v.set(pos.x, pos.y + 0.1, pos.z), life: 0.25, size: 0.3, size1: 2, color: c, alpha: 0.6 });
  }

  spawnBeam(pos, color) {
    const top = pos.clone().add(new THREE.Vector3(0, 30, 0));
    this.beams.add(top, pos, color, 0.6, 0.6, 3);
    const c = colArr(color, 2);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      this.glows.spawn({ pos: _v.set(pos.x + Math.cos(a) * 0.8, pos.y + rand(0, 1.6), pos.z + Math.sin(a) * 0.8), vel: _v2.set(0, rand(1, 3), 0), life: rand(0.5, 1), size: 0.12, color: c, alpha: 1 });
    }
    this.rings.spawn({ pos: _v.set(pos.x, pos.y + 0.1, pos.z), life: 0.5, size: 0.5, size1: 3.5, color: c, alpha: 0.8 });
  }

  pickupFx(pos, color) {
    const c = colArr(color, 2.5);
    for (let i = 0; i < 20; i++) {
      this.glows.spawn({ pos, vel: _v.set(rand(-2, 2), rand(1, 5), rand(-2, 2)), life: rand(0.4, 0.8), size: 0.1, color: c, gravity: 4 });
    }
    this.rings.spawn({ pos, life: 0.3, size: 0.3, size1: 2.5, color: c, alpha: 0.8 });
  }

  rocketTrail(pos, dir) {
    this.sparks.spawn({ pos, vel: _v.copy(dir).multiplyScalar(-6).add(_v2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1))), life: 0.12, size: 0.18, size1: 0.05, color: [8, 4, 1.5], drag: 2 });
    this.smoke.spawn({ pos, vel: _v.set(rand(-0.3, 0.3), rand(0.2, 0.6), rand(-0.3, 0.3)), life: rand(1.0, 1.8), size: 0.2, size1: 1.1, color: [0.75, 0.73, 0.7], alpha: 0.35, drag: 1.5 });
  }

  railBeam(from, to, color) {
    this.beams.add(from, to, color, 0.06, 0.5, 5);
    this.beams.add(from, to, 0xffffff, 0.02, 0.25, 6);
    // spiral sparkles along the beam
    const d = _d.subVectors(to, from);
    const len = d.length();
    d.normalize();
    const side = new THREE.Vector3(-d.z, 0, d.x).normalize();
    const up = new THREE.Vector3().crossVectors(d, side);
    const c = colArr(color, 3);
    for (let s = 0; s < len && s < 120; s += 0.6) {
      const a = s * 2.2;
      const p = from.clone().addScaledVector(d, s).addScaledVector(side, Math.cos(a) * 0.12).addScaledVector(up, Math.sin(a) * 0.12);
      this.glows.spawn({ pos: p, vel: _v.copy(side).multiplyScalar(Math.cos(a) * 0.6).addScaledVector(up, Math.sin(a) * 0.6), life: rand(0.3, 0.6), size: 0.06, color: c });
    }
  }

  sniperTrail(from, to) {
    this.beams.add(from, to, 0xffffff, 0.015, 0.7, 1.4);
  }

  splash(pos) {
    for (let i = 0; i < 40; i++) this.drops.spawn({ pos, vel: _v.set(rand(-3, 3), rand(5, 14), rand(-3, 3)), life: rand(0.6, 1.2), size: rand(0.1, 0.25), color: [0.85, 0.95, 1], alpha: 0.85, gravity: 20 });
    this.rings.spawn({ pos, life: 0.6, size: 0.5, size1: 6, color: [1, 1, 1], alpha: 0.6 });
  }

  update(dt) {
    this.sparks.update(dt);
    this.flashes.update(dt);
    this.glows.update(dt);
    this.smoke.update(dt);
    this.drops.update(dt);
    this.rings.update(dt);
    this.tracers.update(dt);
    this.goo.update(dt);
    this.eyes.update(dt);
    this.shells.update(dt);
    this.redShells.update(dt);
    this.chips.update(dt);
    this.splinters.update(dt);
    this.metalBits.update(dt);
    this.beams.update(dt);
    this.fireballs.update(dt);
    this.lights.update(dt);
  }

  clear() {
    for (const p of [this.sparks, this.flashes, this.glows, this.smoke, this.drops, this.rings, this.tracers]) p.clear();
    for (const d of [this.goo, this.eyes, this.shells, this.redShells, this.chips, this.splinters, this.metalBits]) d.clear();
    this.decals.clear();
  }
}
