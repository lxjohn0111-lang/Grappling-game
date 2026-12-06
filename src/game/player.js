// Local player controller: maps input to the fighter, drives the first/third person camera with
// juicy feedback (FOV kick, landing dip, roll, recoil punch, trauma shake), viewmodel, audio loops.
import * as THREE from 'three';
import { clamp, damp, lerp, noise1, Spring, Spring3 } from '../engine/util.js';
import { audio } from '../engine/audio.js';
import { aimDir } from './fighter.js';
import { WEAPONS } from './weapons.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const UP = new THREE.Vector3(0, 1, 0);

export class Player {
  constructor(game, fighter, viewmodel) {
    this.game = game;
    this.fighter = fighter;
    this.vm = viewmodel;
    this.settings = { sensitivity: 1, invertY: false, fov: 92, shake: 1 };
    this.eyeY = 1.36;
    this.fov = 92;
    this.trauma = 0;
    this.shakeT = 0;
    this.punch = new Spring3(180, 14);
    this.land = new Spring(120, 10);
    this.roll = 0;
    this.fovKick = new Spring(90, 11);
    this.lookDX = 0;
    this.lookDY = 0;
    this.stepAcc = 0;
    this.stepIdx = 0;
    this.deathT = 0;
    this.grappleTarget = null;
    this.tpDist = 3.4;
    this.camPos = new THREE.Vector3();
    this.lastSpeed = 0;
    this.speedFx = 0;
    this.lowHealthT = 0;
    this._hit = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null };
    this.hitstop = 0;
  }

  // ---------- input ----------
  readInput(dt) {
    const game = this.game;
    const inp = game.input;
    const f = this.fighter;
    const I = f.input;
    const active = game.state === 'playing' && f.alive && (inp.locked || inp.freeLook || inp.isTouch);
    if (!active) {
      I.mx = I.mz = 0;
      I.jump = I.jumpPressed = I.crouch = I.fire = I.firePressed = I.reel = I.reload = I.swap = I.grenade = I.melee = I.zoom = false;
      I.slot = -1;
      // keep grapple held state false so rope releases while paused
      I.grapple = false;
      I.grapplePressed = false;
      this.lookDX = this.lookDY = 0;
      return;
    }
    const ax = inp.axes();
    I.mx = ax.x;
    I.mz = ax.z;
    I.jumpPressed = inp.pressed('jump');
    I.jump = inp.down('jump');
    I.crouch = inp.down('crouch');
    I.firePressed = inp.mouseDown(0) || inp.pressed('fire');
    I.fire = inp.mouse(0) || inp.down('fire');
    I.grapplePressed = inp.mouseDown(2) || inp.pressed('grapple');
    I.grapple = inp.mouse(2) || inp.down('grapple');
    I.reel = inp.down('reel');
    I.reload = inp.pressed('reload');
    I.swap = inp.pressed('swap') || inp.wheel !== 0;
    I.slot = inp.pressed('slot1') ? 0 : inp.pressed('slot2') ? 1 : -1;
    I.grenade = inp.pressed('grenade');
    I.melee = inp.pressed('melee') || inp.mouseDown(1);
    I.zoom = inp.down('zoom');
    // look
    const d = WEAPONS[f.weapon.id];
    const zoomMul = f.zoomed && d.zoom ? 1 / Math.pow(d.zoom, 0.85) : 1;
    const sens = 0.0021 * this.settings.sensitivity * zoomMul;
    const dx = inp.dx;
    const dy = inp.dy * (this.settings.invertY ? -1 : 1);
    f.yaw -= dx * sens;
    f.pitch = clamp(f.pitch - dy * sens, -1.53, 1.53);
    this.lookDX = dx;
    this.lookDY = dy;
  }

  // ---------- hooks from the fighter ----------
  shake(a) {
    this.trauma = Math.min(1, this.trauma + a * this.settings.shake);
  }

  onLand(impact) {
    this.land.kick(-Math.min(impact, 30) * 0.06);
    this.vm.onLand(impact);
    if (impact > 16) this.shake(Math.min(0.35, (impact - 16) * 0.02));
  }

  getHookOrigin(out) {
    if (this.game.thirdPerson) return this.fighter.char.getHookOrigin(out);
    return this.vm.getHookWorld(out);
  }

  getMuzzleWorld(out) {
    return this.vm.getMuzzleWorld(out);
  }

  onGrappleFire() {
    this.vm.onGrappleFire();
    this.fovKick.kick(-12);
  }

  onGrappleAttach() {
    this.fovKick.kick(40);
    this.shake(0.12);
    this.punch.kick(-0.6, 0, 0);
    this.game.hud.grappleAttach();
  }

  onGrappleRelease(speed) {
    if (speed > 18) this.fovKick.kick(Math.min(60, speed * 1.2));
  }

  onYank() {
    this.shake(0.3);
    this.game.hud.toast('YANK!', '#ffb13a', true);
    this.fovKick.kick(30);
  }

  onSwitch() {
    this.vm.setWeapon(this.fighter.weapon.id, true);
    this.game.hud.refreshWeapon();
  }

  onReloadStart(d) {
    this.vm.onReload(d);
  }

  onFire(d) {
    this.vm.onFire(d);
    const f = this.fighter;
    // real aim kick (partially recovered by the punch spring feel)
    const zoomK = f.zoomed ? 0.55 : 1;
    f.pitch = clamp(f.pitch + d.recoil * 0.0042 * zoomK * (0.7 + Math.random() * 0.6), -1.53, 1.53);
    f.yaw += (Math.random() - 0.5) * d.recoil * 0.0026 * zoomK;
    this.punch.kick(d.recoil * 0.45 * zoomK, (Math.random() - 0.5) * d.recoil * 0.2, (Math.random() - 0.5) * d.recoil * 0.25);
    this.shake(Math.min(0.35, d.kick * 0.035));
    if (d.id === 'shotgun' || d.id === 'rocket' || d.id === 'sniper' || d.id === 'rail') this.fovKick.kick(-d.kick * 4);
    this.game.hud.onFire(d);
  }

  onMelee(hit) {
    this.vm.onMelee(hit);
    if (hit) this.hitstop = 0.06;
  }

  onThrow() {
    this.vm.onThrow();
  }

  onPickup() {
    this.game.hud.refreshWeapon();
  }

  onDealtDamage(amount, head, kill) {
    if (kill) this.hitstop = Math.max(this.hitstop, 0.045);
  }

  // ---------- camera ----------
  update(dt) {
    const game = this.game;
    const f = this.fighter;
    const cam = game.camera;
    const d = WEAPONS[f.weapon.id];
    this.punch.update(dt);
    this.land.update(dt);
    this.fovKick.update(dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.shakeT += dt;

    if (!f.alive) {
      this.updateDeathCam(dt);
      this.updateAudio(dt, 0);
      return;
    }
    this.deathT = 0;
    this.eyeY = damp(this.eyeY, f.eyeHeight(), 14, dt);
    const speed = f.vel.length();
    const hs = Math.hypot(f.vel.x, f.vel.z);

    // roll: strafe + rope swing + slide
    const right = _v.set(Math.cos(f.yaw), 0, -Math.sin(f.yaw));
    const lat = f.vel.dot(right);
    let rollT = -clamp(lat / 40, -1, 1) * 0.06;
    if (f.grapple.state === 2) rollT *= 2.2;
    if (f.sliding) rollT += 0.05;
    this.roll = damp(this.roll, rollT, 6, dt);

    // camera position
    const base = _v2.set(f.pos.x, f.pos.y + this.eyeY + this.land.x, f.pos.z);
    // footsteps & head bob
    if (f.onGround && !f.sliding && hs > 1.5) {
      this.stepAcc += hs * dt;
      if (this.stepAcc > 2.3) {
        this.stepAcc = 0;
        this.stepIdx = (this.stepIdx + 1) % 3;
        game.sfx('step' + (this.stepIdx + 1), f.pos, 0.35, 0, 0.9 + Math.random() * 0.2);
      }
    }
    const bob = f.onGround && !f.sliding ? Math.sin((this.stepAcc / 2.3) * Math.PI) * 0.035 * clamp(hs / 9, 0, 1) : 0;
    base.y += bob;

    // trauma shake
    const tr = this.trauma * this.trauma;
    const t = this.shakeT * 22;
    const sx = noise1(t, 1) * tr;
    const sy = noise1(t, 2) * tr;
    const sz = noise1(t, 3) * tr;

    const pitch = f.pitch + this.punch.x.x * 0.02 + sy * 0.03;
    const yaw = f.yaw + this.punch.x.y * 0.02 + sx * 0.03;
    const roll = this.roll + this.punch.x.z * 0.02 + sz * 0.05;

    if (game.thirdPerson) {
      // over-the-shoulder camera with collision
      const dir = aimDir(f.yaw, f.pitch, _v3);
      const rightV = _v.set(Math.cos(f.yaw), 0, -Math.sin(f.yaw));
      const head = base.clone();
      const want = head.clone().addScaledVector(dir, -this.tpDist).addScaledVector(rightV, 0.75).add(_v.set(0, 0.35, 0));
      const to = want.clone().sub(head);
      const len = to.length();
      to.multiplyScalar(1 / len);
      const h = game.world.raycast(head, to, len + 0.3, this._hit);
      const dist = h ? Math.max(0.4, h.t - 0.3) : len;
      cam.position.copy(head).addScaledVector(to, dist);
      f.char.setVisible(true);
    } else {
      cam.position.copy(base);
      f.char.setVisible(false);
    }
    _e.set(pitch, yaw, roll, 'YXZ');
    cam.quaternion.setFromEuler(_e);

    // FOV
    const zoom = f.zoomed && d.zoom ? d.zoom : 1;
    let fovT = this.settings.fov + clamp((speed - 9) / 45, 0, 1) * 20 + (f.sliding ? 4 : 0) + (f.input.reel && f.grapple.state === 2 ? 3 : 0);
    if (f.powerups.haste > 0) fovT += 4;
    fovT = fovT / zoom;
    this.fov = damp(this.fov, fovT, zoom > 1 ? 18 : 7, dt);
    const fov = clamp(this.fov + this.fovKick.x * 0.08, 20, 130);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    // speed effects
    this.speedFx = damp(this.speedFx, clamp((speed - 16) / 40, 0, 1), 5, dt);
    const gr = game.renderer.grade;
    gr.uSpeed.value = this.speedFx;
    const lowH = clamp(1 - f.health / 45, 0, 1);
    gr.uLowHealth.value = damp(gr.uLowHealth.value, lowH, 4, dt);
    gr.uDamage.value = Math.max(0, gr.uDamage.value - dt * 2.2);
    gr.uFlash.value = Math.max(0, gr.uFlash.value - dt * 2.5);
    const dp = f.powerups.damage > 0 ? 1 : 0;
    const hp = f.powerups.haste > 0 ? 1 : 0;
    gr.uTint.value.setRGB(1 + dp * 0.07, 1 - dp * 0.03 + hp * 0.02, 1 - dp * 0.05 - hp * 0.05);
    gr.uSaturation.value = damp(gr.uSaturation.value, this.game.gradeSaturation || 1.1, 3, dt);

    // viewmodel
    this.vm.update(dt, this);

    // grapple target preview for HUD (with aim assist)
    if (f.grapple.state === 0) {
      const eye = f.eyePos(_v);
      const dir = f.aim(_v3);
      this.grappleTarget = game.findGrappleTarget(f, eye, dir, 78);
    } else this.grappleTarget = null;
    this.updateAudio(dt, speed);
  }

  updateAudio(dt, speed) {
    const f = this.fighter;
    const cam = this.game.camera;
    const fwd = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const up = _v2.set(0, 1, 0).applyQuaternion(cam.quaternion);
    audio.setListener(cam.position, fwd, up);
    const playing = this.game.state === 'playing';
    const windV = playing ? clamp((speed - 8) / 40, 0, 1) : 0;
    audio.setLoop('wind', windV * 0.7, 0.7 + windV * 0.8, 0.15);
    const reeling = playing && f.alive && f.grapple.state === 2 && f.input.reel;
    audio.setLoop('reel', reeling ? 0.35 : 0, 1, 0.05);
    const w = f.weapon;
    const spinning = playing && f.alive && WEAPONS[w.id].spinup ? w.spin : 0;
    audio.setLoop('spin', spinning * 0.45, 0.5 + spinning * 0.8, 0.05);
    const low = playing && f.alive && f.health < 35;
    this.lowHealthT -= dt;
    if (low && this.lowHealthT <= 0) {
      this.lowHealthT = 0.9;
      audio.play('heartbeat', { volume: 0.5 });
    }
  }

  updateDeathCam(dt) {
    const game = this.game;
    const f = this.fighter;
    const cam = game.camera;
    this.deathT += dt;
    const killer = f.lastAttacker && f.lastAttacker.alive ? f.lastAttacker : null;
    const t = Math.min(1, this.deathT / 0.8);
    const ease = 1 - Math.pow(1 - t, 3);
    const from = _v.set(f.pos.x, f.pos.y + 1.4, f.pos.z);
    // pull back and up from the death spot
    const back = aimDir(f.yaw, 0, _v2).multiplyScalar(-4 * ease);
    const pos = from.clone().add(back).add(_v3.set(0, 3 * ease, 0));
    if (pos.y < game.map.killY + 5) pos.y = game.map.killY + 5;
    cam.position.lerp(pos, 1 - Math.exp(-dt * 6));
    const look = killer ? killer.centerPos(new THREE.Vector3()) : from;
    const m = new THREE.Matrix4().lookAt(cam.position, look, UP);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    cam.quaternion.slerp(q, 1 - Math.exp(-dt * 5));
    const fovT = killer ? 60 : 80;
    cam.fov = lerp(cam.fov, fovT, 1 - Math.exp(-dt * 3));
    cam.updateProjectionMatrix();
    this.vm.root.visible = false;
    const gr = game.renderer.grade;
    gr.uSaturation.value = damp(gr.uSaturation.value, 0.35, 3, dt);
    gr.uSpeed.value = 0;
    gr.uDamage.value = Math.max(0, gr.uDamage.value - dt);
  }
}
