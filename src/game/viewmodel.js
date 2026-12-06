// First-person viewmodel: jelly mitten hands, the grapple gauntlet and the held weapon, rendered in a
// separate scene/camera. Procedural animation: sway, bob, recoil springs, reloads, equip, melee,
// grenade throws, the grapple "reach" pose and per-weapon mechanics (slide, pump, bolt, spin).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp, Spring, Spring3 } from '../engine/util.js';
import { WEAPONS, buildWeaponModel } from './weapons.js';
import { makeJellyMaterial, buildGauntlet } from './character.js';
import { COLORS, findItem } from './cosmetics.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

function mittenGeometry(left) {
  const parts = [];
  const palm = new THREE.SphereGeometry(0.052, 20, 16);
  palm.scale(1.0, 0.72, 1.18);
  parts.push(palm);
  // four chunky fingers curled around a grip
  for (let i = 0; i < 4; i++) {
    const f = new THREE.CapsuleGeometry(0.0155, 0.035, 6, 12);
    f.rotateX(Math.PI / 2 - 0.5);
    f.translate((i - 1.5) * 0.026, -0.026, -0.055 + Math.abs(i - 1.5) * 0.005);
    parts.push(f);
    const tip = new THREE.SphereGeometry(0.016, 10, 8);
    tip.translate((i - 1.5) * 0.026, -0.05, -0.058);
    parts.push(tip);
  }
  const thumb = new THREE.CapsuleGeometry(0.017, 0.04, 6, 12);
  thumb.rotateZ(left ? -0.9 : 0.9);
  thumb.rotateX(-0.4);
  thumb.translate(left ? 0.05 : -0.05, 0.004, -0.025);
  parts.push(thumb);
  // wrist cuff blob
  const wrist = new THREE.SphereGeometry(0.044, 16, 12);
  wrist.scale(1, 0.85, 1.1);
  wrist.translate(0, 0.004, 0.06);
  parts.push(wrist);
  const geos = parts.map((g) => {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    return g.index ? g.toNonIndexed() : g;
  });
  // keep each primitive's smooth normals (recomputing on non-indexed data would facet them)
  return mergeGeometries(geos);
}

export class Viewmodel {
  constructor(game, vmScene, vmCamera) {
    this.game = game;
    this.scene = vmScene;
    this.camera = vmCamera;
    this.root = new THREE.Group();
    vmCamera.add(this.root);
    vmScene.add(vmCamera);
    this.sway = new THREE.Group();
    this.root.add(this.sway);
    this.holder = new THREE.Group();
    this.sway.add(this.holder);
    this.weaponPivot = new THREE.Group();
    this.holder.add(this.weaponPivot);
    this.models = {};
    this.current = null;
    this.currentId = null;
    this.handGeoR = mittenGeometry(false);
    this.handGeoL = mittenGeometry(true);
    this.handMat = makeJellyMaterial(0xff2a4d, {});
    this.rightHand = new THREE.Mesh(this.handGeoR, this.handMat);
    this.rightHand.position.set(0, -0.005, 0.025);
    this.rightHand.rotation.set(-0.15, 0, 0);
    this.weaponPivot.add(this.rightHand);
    this.leftArm = new THREE.Group();
    this.sway.add(this.leftArm);
    this.leftHand = new THREE.Mesh(this.handGeoL, this.handMat);
    this.leftArm.add(this.leftHand);
    this.gauntlet = buildGauntlet(0xff8a1f);
    this.gauntlet.scale.setScalar(0.62);
    this.gauntlet.position.set(0, 0.0, 0.085);
    this.leftArm.add(this.gauntlet);
    this.hookTip = this.gauntlet.getObjectByName('hooktip');
    this.ropeColor = 0xff8a1f;
    this.colorId = 'cherry';
    // springs
    this.recoil = new Spring3(240, 20);
    this.recoilRot = new Spring3(200, 16);
    this.swaySpring = new Spring3(120, 13);
    this.landSpring = new Spring(140, 11);
    this.leftBlend = new Spring(90, 14, 0);
    this.t = 0;
    this.bobT = 0;
    this.equipT = 0;
    this.reloadT = 0;
    this.reloadDur = 1;
    this.meleeT = 0;
    this.meleeHit = false;
    this.throwT = 0;
    this.grappleT = 0;
    this.reach = 0;
    this.spin = 0;
    this.adsBlend = 0;
    this.slideKick = 0;
    this.visible = true;
    this.inspectT = 0;
    this.leftRest = new THREE.Vector3(-0.21, -0.25, -0.34);
    this.leftTarget = new THREE.Vector3();
    this.leftQuat = new THREE.Quaternion();
    this.reachDir = new THREE.Vector3(0, 0, -1);
  }

  setCosmetics(colorId, rope) {
    if (colorId && colorId !== this.colorId) {
      this.colorId = colorId;
      const info = findItem(COLORS, colorId);
      const m = makeJellyMaterial(info.color, { rainbow: info.rainbow, metallic: info.metallic, glow: info.glow });
      this.handMat.dispose();
      this.handMat = m;
      this.rightHand.material = m;
      this.leftHand.material = m;
    }
    if (rope && rope !== this.ropeColor) {
      this.ropeColor = rope;
      const old = this.gauntlet;
      this.gauntlet = buildGauntlet(rope);
      this.gauntlet.scale.copy(old.scale);
      this.gauntlet.position.copy(old.position);
      this.leftArm.remove(old);
      this.leftArm.add(this.gauntlet);
      this.hookTip = this.gauntlet.getObjectByName('hooktip');
    }
  }

  setWeapon(id, fresh = false) {
    if (id === this.currentId && !fresh) return;
    if (this.current) this.weaponPivot.remove(this.current);
    if (!this.models[id]) {
      const m = buildWeaponModel(id);
      m.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
          o.frustumCulled = false;
        }
      });
      // remember rest positions for animated parts
      for (const n of ['mag', 'slide', 'pump', 'bolt', 'barrels', 'drum', 'coils', 'warhead']) {
        const g = m.getObjectByName(n);
        if (g) g.userData.rest = g.position.clone();
      }
      this.models[id] = m;
    }
    this.current = this.models[id];
    this.currentId = id;
    this.def = WEAPONS[id];
    this.weaponPivot.add(this.current);
    this.foregrip = this.current.getObjectByName('foregrip');
    this.muzzle = this.current.getObjectByName('muzzle');
    this.eject = this.current.getObjectByName('eject');
    this.equipT = 1;
    this.reloadT = 0;
  }

  // ---------- event hooks ----------
  onFire(d) {
    const k = Math.pow(d.kick || 1, 0.7);
    const ads = this.adsBlend > 0.5 ? 0.5 : 1;
    this.recoil.kick(_v.set((Math.random() - 0.5) * 0.06 * k, 0.05 * k, 0.42 * k * ads));
    this.recoilRot.kick(_v.set((1.1 + Math.random() * 0.4) * k * ads, (Math.random() - 0.5) * 0.5 * k, (Math.random() - 0.5) * 0.9 * k));
    const slide = this.current && this.current.getObjectByName('slide');
    if (slide) slide.userData.kick = 1;
    const bolt = this.current && this.current.getObjectByName('bolt');
    if (bolt) bolt.userData.kick = 1;
    const pump = this.current && this.current.getObjectByName('pump');
    if (pump) pump.userData.kick = 1;
    const drum = this.current && this.current.getObjectByName('drum');
    if (drum) drum.userData.turn = (drum.userData.turn || 0) + Math.PI / 3;
    // first-person shell ejection
    if (this.eject && !d.projectile && !d.beam) {
      const p = this.getPointWorld(this.eject, new THREE.Vector3());
      const cam = this.game.camera;
      const right = _v.set(1, 0, 0).applyQuaternion(cam.quaternion);
      const fwd = _v2.set(0, 0, -1).applyQuaternion(cam.quaternion);
      this.game.effects.ejectShell(p.addScaledVector(fwd, 0.2), fwd.clone(), d.id === 'shotgun', right.multiplyScalar(1.5).add(this.game.player.fighter.vel));
    }
  }

  onReload(d) {
    this.reloadT = d.perShell ? d.reload : d.reload;
    this.reloadDur = d.reload;
  }

  onSwitch() {
    this.equipT = 1;
  }

  onMelee(hit) {
    this.meleeT = 1;
    this.meleeHit = hit;
  }

  onThrow() {
    this.throwT = 1;
  }

  onGrappleFire() {
    this.grappleT = 1;
    this.recoil.kick(_v.set(-0.12, 0.0, 0.15));
  }

  onLand(impact) {
    this.landSpring.kick(-Math.min(impact, 25) * 0.045);
  }

  // ---------- helpers ----------
  // world-space position of a point in the viewmodel, re-projected so it sits on the same screen spot
  // as seen through the main camera (FOVs differ).
  getPointWorld(obj, out) {
    this.camera.updateMatrixWorld(true);
    obj.updateWorldMatrix(true, false);
    out.setFromMatrixPosition(obj.matrixWorld);
    // vm camera space
    _m.copy(this.camera.matrixWorld).invert();
    out.applyMatrix4(_m);
    const depth = out.length();
    // to NDC via vm projection
    out.applyMatrix4(this.camera.projectionMatrix);
    // unproject with main camera at the same distance
    const cam = this.game.camera;
    _v2.set(out.x, out.y, 0.5).unproject(cam).sub(cam.position).normalize();
    return out.copy(cam.position).addScaledVector(_v2, depth);
  }

  getMuzzleWorld(out) {
    if (!this.muzzle) return out.copy(this.game.camera.position);
    return this.getPointWorld(this.muzzle, out);
  }

  getHookWorld(out) {
    return this.getPointWorld(this.hookTip, out);
  }

  // ---------- per frame ----------
  update(dt, p) {
    const f = p.fighter;
    const d = this.def;
    if (!d) return;
    this.t += dt;
    const w = f.weapon;
    const cam = this.game.camera;
    this.camera.quaternion.copy(cam.quaternion);
    this.camera.position.set(0, 0, 0);
    this.camera.updateMatrixWorld(true);

    // movement bob
    const hs = Math.hypot(f.vel.x, f.vel.z);
    const grounded = f.onGround && !f.sliding;
    const bobAmt = grounded ? clamp(hs / 9, 0, 1.4) : 0;
    this.bobT += dt * (grounded ? 6 + hs * 0.6 : 0);
    const bobX = Math.sin(this.bobT) * 0.012 * bobAmt;
    const bobY = -Math.abs(Math.cos(this.bobT)) * 0.012 * bobAmt;
    // sway from mouse movement (lags behind the camera)
    this.swaySpring.target.set(clamp(-p.lookDX * 0.0009, -0.04, 0.04), clamp(p.lookDY * 0.0009, -0.04, 0.04), 0);
    this.swaySpring.update(dt);
    this.recoil.update(dt);
    this.recoilRot.update(dt);
    this.landSpring.update(dt);
    // ADS blend
    const wantAds = f.zoomed ? 1 : 0;
    this.adsBlend = damp(this.adsBlend, wantAds, 16, dt);
    const scoped = f.zoomed && d.zoom >= 3;
    this.visible = !(scoped && this.adsBlend > 0.7);
    this.root.visible = this.visible && !this.game.thirdPerson && f.alive;

    // base weapon offset
    const vm = d.vm;
    const adsX = 0;
    const adsY = -0.105;
    const adsZ = vm[2] + 0.06;
    _v.set(lerp(vm[0], adsX, this.adsBlend), lerp(vm[1], adsY, this.adsBlend), lerp(vm[2], adsZ, this.adsBlend));
    // velocity lean: weapon trails behind fast motion
    const lv = _v2.copy(f.vel).applyQuaternion(_q.copy(cam.quaternion).invert());
    const moveFactor = 1 - this.adsBlend * 0.8;
    _v.x += clamp(-lv.x * 0.0018, -0.03, 0.03) * moveFactor + bobX * moveFactor;
    _v.y += clamp(-lv.y * 0.0012, -0.035, 0.035) * moveFactor + bobY * moveFactor + this.landSpring.x;
    _v.z += clamp(lv.z * 0.0008, -0.02, 0.03);
    // sliding: lower and tilt the weapon
    this.slideKick = damp(this.slideKick, f.sliding ? 1 : 0, 10, dt);
    _v.y -= this.slideKick * 0.03;
    _v.x -= this.slideKick * 0.02;
    // equip animation
    this.equipT = Math.max(0, this.equipT - dt / 0.38);
    const eq = this.equipT * this.equipT;
    _v.y -= eq * 0.35;
    // reload animation curve
    let rl = 0;
    if (w.reloading) {
      const prog = 1 - clamp(w.reloadT / d.reload, 0, 1);
      rl = d.perShell ? 0.55 + Math.sin(prog * Math.PI) * 0.25 : Math.sin(Math.min(1, prog * 1.15) * Math.PI);
    }
    this.reloadBlend = damp(this.reloadBlend || 0, rl, 14, dt);
    const R = this.reloadBlend;
    _v.y -= R * 0.07;
    _v.z += R * 0.04;
    // melee: weapon drops aside while the left hand slaps
    const mel = this.meleeT > 0 ? Math.sin((1 - this.meleeT) * Math.PI) : 0;
    this.meleeT = Math.max(0, this.meleeT - dt / 0.45);
    _v.x += mel * 0.08;
    _v.y -= mel * 0.08;
    this.sway.position.set(this.swaySpring.x.x, this.swaySpring.x.y, 0);
    this.holder.position.copy(_v).add(_v2.set(this.recoil.x.x, this.recoil.x.y, this.recoil.x.z * (1 - this.adsBlend * 0.5)));
    // rotations
    const minig = d.spinup ? f.weapon.spin : 0;
    _e.set(
      this.recoilRot.x.x * (1 - this.adsBlend * 0.6) - eq * 1.0 + R * 0.35 + this.swaySpring.x.y * 2 + this.landSpring.x * 1.5 - mel * 0.3,
      this.recoilRot.x.y + this.swaySpring.x.x * 3 + R * 0.25 - mel * 0.5,
      this.recoilRot.x.z + R * (d.perShell ? 0.5 : 0.7) + this.slideKick * 0.35 + clamp(-lv.x * 0.004, -0.12, 0.12) * moveFactor + eq * 0.6 + bobX * 2 + minig * Math.sin(this.t * 60) * 0.004,
      'YXZ'
    );
    this.holder.quaternion.setFromEuler(_e);
    this.weaponPivot.position.set(0, 0, 0);
    this.animateParts(dt, w, d, R);

    // ----- left arm -----
    const g = f.grapple;
    this.grappleT = Math.max(0, this.grappleT - dt / 0.25);
    const reaching = g.state === 1 || g.state === 2;
    this.reach = damp(this.reach, reaching ? 1 : 0, reaching ? 22 : 9, dt);
    // where is the hook, in camera space
    if (g.state !== 0) {
      _v2.copy(g.state === 1 ? g.hook : g.anchor).sub(cam.position).applyQuaternion(_q.copy(cam.quaternion).invert());
      if (_v2.z > -0.3) _v2.z = -0.3;
      _v2.normalize();
      this.reachDir.lerp(_v2, 1 - Math.exp(-dt * 18)).normalize();
    }
    // three poses: on the foregrip, idle low-left, reaching toward the hook
    const onGrip = this.foregrip && !w.reloading && this.throwT <= 0 && this.meleeT <= 0;
    if (onGrip) {
      this.foregrip.updateWorldMatrix(true, false);
      _v.setFromMatrixPosition(this.foregrip.matrixWorld);
      this.sway.worldToLocal(_v);
      this.leftTarget.copy(_v).add(_v2.set(-0.008, -0.03, 0.01));
      _q2.copy(this.holder.quaternion).multiply(_q.setFromEuler(_e.set(0.1, 0.25, -0.9)));
    } else {
      this.leftTarget.copy(this.leftRest);
      this.leftTarget.y += bobY * 1.3 - R * 0.15;
      _q2.setFromEuler(_e.set(0.35, 0.3, -0.5));
    }
    if (this.reach > 0.01) {
      const rp = _v.set(-0.2, -0.1, -0.42).addScaledVector(this.reachDir, 0.16);
      rp.x = Math.max(-0.38, Math.min(0.0, rp.x));
      rp.y = Math.max(-0.28, Math.min(0.06, rp.y));
      this.leftTarget.lerp(rp, this.reach);
      // point the gauntlet barrel at the hook
      _m.lookAt(_v2.set(0, 0, 0), this.reachDir, _v.set(0, 1, 0));
      _q.setFromRotationMatrix(_m);
      _q.multiply(_q2.identity().setFromEuler(_e.set(0, Math.PI, 0)));
      _q2.copy(this.leftQuat).slerp(_q, this.reach);
    }
    // grapple fire punch
    const punch = Math.sin(this.grappleT * Math.PI) * 0.06;
    this.leftTarget.addScaledVector(this.reachDir, punch);
    // throw: arm swings from behind-up to forward
    if (this.throwT > 0) {
      const tt = 1 - this.throwT;
      this.throwT = Math.max(0, this.throwT - dt / 0.5);
      const arc = tt < 0.4 ? tt / 0.4 : 1 - (tt - 0.4) / 0.6;
      this.leftTarget.set(-0.18 + arc * 0.08, -0.08 + arc * 0.14 - (tt > 0.4 ? (tt - 0.4) * 0.3 : 0), -0.25 - (tt > 0.4 ? (tt - 0.4) * 0.6 : 0));
      _q2.setFromEuler(_e.set(-0.4 + arc * 1.2, 0.2, -0.3));
    }
    // melee slap: big sweep across the screen
    if (mel > 0) {
      const tt = 1 - this.meleeT;
      this.leftTarget.set(-0.35 + tt * 0.55, -0.12 + Math.sin(tt * Math.PI) * 0.06, -0.32 - Math.sin(tt * Math.PI) * 0.12);
      _q2.setFromEuler(_e.set(0.2, 0.9 - tt * 1.8, Math.PI / 2 - 0.3));
    }
    const k = 1 - Math.exp(-dt * (this.reach > 0.5 ? 30 : 20));
    this.leftArm.position.lerp(this.leftTarget, k);
    this.leftQuat.slerp(_q2, k);
    this.leftArm.quaternion.copy(this.leftQuat);
    // wobble the jelly hands a touch
    const sq = 1 + Math.sin(this.t * 9) * 0.015 + this.landSpring.x * 0.6;
    this.leftHand.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.rightHand.scale.set(1 + this.recoil.x.z * 0.6, 1 - this.recoil.x.z * 0.6, 1);
  }

  animateParts(dt, w, d, R) {
    const m = this.current;
    if (!m) return;
    const mag = m.getObjectByName('mag');
    if (mag) {
      const prog = w.reloading ? 1 - clamp(w.reloadT / d.reload, 0, 1) : 1;
      // mag drops out, disappears, slides back in
      let off = 0;
      if (w.reloading) {
        if (prog < 0.3) off = (prog / 0.3) * 0.25;
        else if (prog < 0.55) off = 0.25;
        else if (prog < 0.8) off = 0.25 * (1 - (prog - 0.55) / 0.25);
      }
      mag.position.copy(mag.userData.rest).add(_v.set(0, -off, off * 0.2));
      mag.visible = off < 0.24;
    }
    for (const n of ['slide', 'bolt', 'pump']) {
      const part = m.getObjectByName(n);
      if (!part) continue;
      part.userData.kick = Math.max(0, (part.userData.kick || 0) - dt * (n === 'slide' ? 14 : 3));
      const kk = part.userData.kick;
      let off = 0;
      if (n === 'slide') off = Math.sin(kk * Math.PI) * 0.03;
      else if (n === 'pump') off = kk < 0.7 ? Math.sin(((0.7 - kk) / 0.7) * Math.PI) * 0.07 : 0;
      else if (n === 'bolt') off = kk < 0.75 ? Math.sin(((0.75 - kk) / 0.75) * Math.PI) * 0.06 : 0;
      part.position.copy(part.userData.rest).add(_v.set(0, 0, off));
    }
    const barrels = m.getObjectByName('barrels');
    if (barrels) {
      this.spin += dt * w.spin * 40;
      barrels.rotation.z = this.spin;
    }
    const drum = m.getObjectByName('drum');
    if (drum) {
      drum.userData.rot = damp(drum.userData.rot || 0, drum.userData.turn || 0, 12, dt);
      drum.rotation.z = drum.userData.rot;
    }
    const coils = m.getObjectByName('coils');
    if (coils) {
      const c = w.charge / (d.charge || 1);
      coils.scale.setScalar(1 + c * 0.15 + Math.sin(this.t * 40) * c * 0.03);
      coils.rotation.z = this.t * (2 + c * 30);
    }
    const warhead = m.getObjectByName('warhead');
    if (warhead) warhead.visible = w.ammo > 0 && !(w.reloading && R > 0.5);
  }
}
