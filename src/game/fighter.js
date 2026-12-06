// Fighter: shared simulation for the player and bots — capsule physics, momentum movement,
// grapple swinging, weapons, melee, grenades, damage, death and respawn.
import * as THREE from 'three';
import { clamp, rand, DEG } from '../engine/util.js';
import { WEAPONS } from './weapons.js';
import { JellyCharacter } from './character.js';
import { buildWeaponModel } from './weapons.js';

export const GRAVITY = 24;
const RADIUS = 0.42;
const HEIGHT = 1.55;
const EYE = 1.36;
const SLIDE_EYE = 0.85;
const MAX_SPEED = 78;
const GRAPPLE_RANGE = 78;
const HOOK_SPEED = 170;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export function newWeaponState(id, ammo = null, reserve = null) {
  const d = WEAPONS[id];
  return {
    id,
    ammo: ammo ?? d.mag,
    reserve: reserve ?? d.reserve,
    cooldown: 0,
    reloading: false,
    reloadT: 0,
    spin: 0,
    charge: 0,
    bloom: 0,
    pumpT: 0,
  };
}

export function aimDir(yaw, pitch, out = new THREE.Vector3()) {
  const cp = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
}

let nextFighterId = 1;

export class Fighter {
  constructor(game, opts) {
    this.id = nextFighterId++;
    this.game = game;
    this.name = opts.name;
    this.isPlayer = !!opts.isPlayer;
    this.team = opts.team ?? -1;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.groundNormal = new THREE.Vector3(0, 1, 0);
    this.groundSurface = 'concrete';
    this.health = 100;
    this.armor = 0;
    this.alive = false;
    this.respawnT = 0;
    this.weapons = [newWeaponState('pistol'), null];
    this.slot = 0;
    this.switchT = 0;
    this.grenades = 2;
    this.grenadeT = 0;
    this.meleeT = 0;
    this.jumpsLeft = 1;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.sliding = false;
    this.slideT = 0;
    this.airTime = 0;
    this.spawnProtect = 0;
    this.lastAttacker = null;
    this.lastAttackTime = -99;
    this.lastDamageTime = -99;
    this.powerups = { damage: 0, haste: 0 };
    this.stats = { kills: 0, deaths: 0, score: 0, streak: 0, bestStreak: 0, headshots: 0, damage: 0, swingKills: 0, airKills: 0, voidKills: 0 };
    this.grapple = {
      state: 0,
      hook: new THREE.Vector3(),
      target: new THREE.Vector3(),
      anchor: new THREE.Vector3(),
      fighter: null,
      len: 0,
      t: 0,
      hit: false,
      normal: new THREE.Vector3(),
      cooldown: 0,
      surface: 'concrete',
      yankT: 0,
    };
    this.input = {
      mx: 0,
      mz: 0,
      jump: false,
      jumpPressed: false,
      crouch: false,
      fire: false,
      firePressed: false,
      grapple: false,
      grapplePressed: false,
      reel: false,
      reload: false,
      swap: false,
      slot: -1,
      grenade: false,
      melee: false,
      zoom: false,
      releaseJump: false,
    };
    this.cosmetics = opts.cosmetics || { color: 'cherry', hat: 'none', eyes: 'googly', rope: 0xff8a1f };
    this.char = new JellyCharacter({ ...this.cosmetics, transmission: game.quality.transmission, shadow: true });
    this.char.setVisible(false);
    game.scene.add(this.char.root);
    this.weaponModels = {};
    this.equipModel();
    this.contactInfo = { hit: false, ground: false, maxUpN: -1, groundNormal: new THREE.Vector3(), normals: [], surface: null };
    this.stepDist = 0;
    this.zoomed = false;
    this.headPos = new THREE.Vector3();
    this.lastGroundY = 0;
    this.fallStartY = 0;
    this.grappleTime = 0;
    this.aimAssistTarget = null;
  }

  get weapon() {
    return this.weapons[this.slot] || this.weapons[0];
  }

  get def() {
    return WEAPONS[this.weapon.id];
  }

  eyeHeight() {
    return this.sliding ? SLIDE_EYE : EYE;
  }

  eyePos(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + this.eyeHeight(), this.pos.z);
  }

  centerPos(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + 0.8, this.pos.z);
  }

  aim(out = new THREE.Vector3()) {
    return aimDir(this.yaw, this.pitch, out);
  }

  equipModel() {
    const id = this.weapon.id;
    if (!this.weaponModels[id]) this.weaponModels[id] = buildWeaponModel(id);
    this.char.setWeapon(this.weaponModels[id]);
  }

  setCosmetics(c) {
    this.cosmetics = { ...this.cosmetics, ...c };
    this.char.setCosmetics(this.cosmetics);
    this.equipModel();
  }

  // ---------- life cycle ----------
  spawn(pos, yaw) {
    this.pos.copy(pos);
    this.prevPos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.health = 100;
    this.armor = 0;
    this.alive = true;
    this.weapons = [newWeaponState('pistol'), null];
    this.slot = 0;
    this.switchT = 0.3;
    this.grenades = 2;
    this.grenadeT = 0;
    this.spawnProtect = 2.0;
    this.powerups.damage = 0;
    this.powerups.haste = 0;
    this.lastAttacker = null;
    this.grapple.state = 0;
    this.grapple.fighter = null;
    this.sliding = false;
    this.stats.streak = 0;
    this.char.setVisible(!this.isPlayer || this.game.thirdPerson);
    this.char.root.position.copy(this.pos);
    this.char.prevVel.set(0, 0, 0);
    this.char.kickSquash(-6);
    this.equipModel();
    this.fallStartY = pos.y;
    this.game.effects && this.game.effects.spawnBeam(pos, this.char.color);
  }

  // ---------- simulation ----------
  update(dt) {
    if (!this.alive) {
      if (this.respawnT > 0) {
        this.respawnT -= dt;
        if (this.respawnT <= 0) this.game.respawn(this);
      }
      return;
    }
    this.spawnProtect = Math.max(0, this.spawnProtect - dt);
    this.powerups.damage = Math.max(0, this.powerups.damage - dt);
    this.powerups.haste = Math.max(0, this.powerups.haste - dt);
    this.meleeT = Math.max(0, this.meleeT - dt);
    this.switchT = Math.max(0, this.switchT - dt);
    this.grapple.cooldown = Math.max(0, this.grapple.cooldown - dt);
    if (this.grenades < 2) {
      this.grenadeT += dt;
      if (this.grenadeT >= 9) {
        this.grenades++;
        this.grenadeT = 0;
      }
    }
    // health regen after a while
    if (this.game.time - this.lastDamageTime > 4.5 && this.health < 100) this.health = Math.min(100, this.health + 12 * dt);

    this.handleActions();
    // physics substeps for stability at high speeds
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const sdt = dt / steps;
    for (let i = 0; i < steps; i++) this.physicsStep(sdt);
    this.updateWeapon(dt);
    if (this.pos.y < this.game.map.killY) this.die(this.recentAttacker(), { type: 'void', weapon: 'void' });
  }

  recentAttacker() {
    return this.lastAttacker && this.game.time - this.lastAttackTime < 8 ? this.lastAttacker : null;
  }

  handleActions() {
    const inp = this.input;
    // jumping (buffered + coyote)
    if (inp.jumpPressed) this.jumpBuffer = 0.13;
    if (this.jumpBuffer > 0) {
      if (this.grapple.state === 2) {
        // jump off the rope with a pop
        this.releaseGrapple(true);
        this.jumpBuffer = 0;
      } else if (this.onGround || this.coyote > 0) {
        this.vel.y = Math.max(this.vel.y, 0) + 8.8;
        if (this.sliding) {
          // slide-jump keeps momentum and adds a little
          const h = _v.set(this.vel.x, 0, this.vel.z);
          h.multiplyScalar(1.06);
          this.vel.x = h.x;
          this.vel.z = h.z;
        }
        this.onGround = false;
        this.coyote = 0;
        this.jumpBuffer = 0;
        this.sliding = false;
        this.game.sfx('jump', this.pos, 0.8);
        this.char.kickSquash(5);
      } else if (this.jumpsLeft > 0) {
        this.jumpsLeft--;
        this.vel.y = Math.max(this.vel.y, 0) * 0.3 + 8.3;
        // air jump redirects some horizontal momentum toward input
        const wish = this.wishDir(_v2);
        if (wish.lengthSq() > 0.01) {
          const hs = Math.hypot(this.vel.x, this.vel.z);
          const nx = this.vel.x * 0.55 + wish.x * Math.max(hs * 0.45, 5);
          const nz = this.vel.z * 0.55 + wish.z * Math.max(hs * 0.45, 5);
          this.vel.x = nx;
          this.vel.z = nz;
        }
        this.jumpBuffer = 0;
        this.game.sfx('jump2', this.pos, 0.8);
        this.char.kickSquash(6);
        this.game.effects && this.game.effects.puff(this.pos, this.char.color, 10);
      }
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - 1 / 60);
    // grapple
    if (inp.grapplePressed && this.grapple.state === 0 && this.grapple.cooldown <= 0) this.fireGrapple();
    if (!inp.grapple && (this.grapple.state === 1 || this.grapple.state === 2)) this.releaseGrapple(false);
    // weapon switching
    if (inp.swap || (inp.slot >= 0 && inp.slot !== this.slot)) {
      const target = inp.swap ? 1 - this.slot : inp.slot;
      if (this.weapons[target]) this.switchTo(target);
    }
    if (inp.reload) this.startReload();
    if (inp.melee && this.meleeT <= 0) this.melee();
    if (inp.grenade && this.grenades > 0 && this.meleeT <= 0) this.throwGrenade();
  }

  wishDir(out) {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    // forward = (-s, 0, -c), right = (c, 0, -s)
    out.set(-s * this.input.mz + c * this.input.mx, 0, -c * this.input.mz - s * this.input.mx);
    const l = out.length();
    if (l > 1) out.multiplyScalar(1 / l);
    return out;
  }

  physicsStep(dt) {
    const inp = this.input;
    const g = this.grapple;
    const haste = this.powerups.haste > 0 ? 1.3 : 1;
    const wish = this.wishDir(_v2);
    const wishLen = wish.length();
    // sliding
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (inp.crouch && this.onGround && hSpeed > 6.5 && !this.sliding) {
      this.sliding = true;
      this.slideT = 0;
      const boost = Math.min(3, 18 - hSpeed);
      if (boost > 0 && hSpeed > 0.1) {
        this.vel.x += (this.vel.x / hSpeed) * boost;
        this.vel.z += (this.vel.z / hSpeed) * boost;
      }
      this.game.sfx('swing', this.pos, 0.5);
    }
    if (this.sliding) {
      this.slideT += dt;
      if (!inp.crouch || hSpeed < 3 || (this.slideT > 1.6 && this.onGround)) this.sliding = false;
    }

    if (this.onGround && g.state !== 2) {
      // ground movement
      const fr = this.sliding ? 0.55 : 9;
      const drop = Math.max(hSpeed, 1.5) * fr * dt;
      const ns = Math.max(0, hSpeed - drop);
      if (hSpeed > 0) {
        this.vel.x *= ns / hSpeed;
        this.vel.z *= ns / hSpeed;
      }
      if (!this.sliding && wishLen > 0.01) {
        const wishSpeed = 8.6 * haste * wishLen;
        const cur = this.vel.x * wish.x / wishLen + this.vel.z * wish.z / wishLen;
        const add = wishSpeed - cur;
        if (add > 0) {
          const acc = Math.min(add, 75 * dt * wishSpeed / 8.6);
          this.vel.x += (wish.x / wishLen) * acc;
          this.vel.z += (wish.z / wishLen) * acc;
        }
      }
      if (this.sliding && wishLen > 0.01) {
        // slight steering while sliding
        this.vel.x += wish.x * 4 * dt;
        this.vel.z += wish.z * 4 * dt;
      }
    } else {
      // air control: preserves momentum, allows steering
      if (wishLen > 0.01) {
        const wx = wish.x / wishLen;
        const wz = wish.z / wishLen;
        const wishSpeed = 9 * haste;
        const cur = this.vel.x * wx + this.vel.z * wz;
        const add = wishSpeed - cur;
        if (add > 0) {
          const acc = Math.min(add, 26 * dt);
          this.vel.x += wx * acc;
          this.vel.z += wz * acc;
        }
        // gentle air strafe curving at high speed
        if (hSpeed > 10) {
          const perp = this.vel.x * -wz + this.vel.z * wx;
          void perp;
          this.vel.x += wx * 3 * dt;
          this.vel.z += wz * 3 * dt;
        }
      }
      this.vel.y -= GRAVITY * dt;
      // light air drag at extreme speeds
      const sp = this.vel.length();
      if (sp > 40) this.vel.multiplyScalar(1 - (sp - 40) * 0.0006 * dt * 60);
    }
    if (this.onGround && g.state === 2) this.vel.y -= GRAVITY * dt * 0.5;

    // grapple hook flight + constraint
    this.updateGrapple(dt);

    if (this.vel.lengthSq() > MAX_SPEED * MAX_SPEED) this.vel.setLength(MAX_SPEED);

    // integrate + collide
    this.prevPos.copy(this.pos);
    this.pos.addScaledVector(this.vel, dt);
    this.collide(dt);
  }

  collide(dt) {
    const world = this.game.world;
    const info = this.contactInfo;
    let grounded = false;
    let groundN = null;
    const wasGround = this.onGround;
    for (let iter = 0; iter < 2; iter++) {
      for (const off of [RADIUS, HEIGHT - RADIUS - (this.sliding ? 0.45 : 0)]) {
        _c.set(this.pos.x, this.pos.y + off, this.pos.z);
        info.normals.length = 0;
        world.resolveSphere(_c, RADIUS, info, 2);
        if (info.hit) {
          this.pos.x = _c.x;
          this.pos.y = _c.y - off;
          this.pos.z = _c.z;
          for (const n of info.normals) {
            const vn = this.vel.dot(n);
            if (vn < 0) {
              // high-speed wall impacts bounce slightly (jelly!)
              const bounce = vn < -18 && n.y < 0.5 ? 0.25 : 0;
              this.vel.addScaledVector(n, -vn * (1 + bounce));
              if (vn < -14 && n.y < 0.5) this.onWallSplat(-vn);
            }
            if (n.y > 0.6 && off === RADIUS) {
              grounded = true;
              groundN = n;
              this.groundSurface = info.surface || 'concrete';
            }
          }
        }
      }
    }
    // ground snap when walking down small steps
    if (!grounded && wasGround && this.vel.y <= 0.5 && this.grapple.state !== 2) {
      const h = world.raycast(_v.set(this.pos.x, this.pos.y + 0.2, this.pos.z), _v3.set(0, -1, 0), 0.55);
      if (h && h.normal.y > 0.6) {
        this.pos.y = h.point.y;
        grounded = true;
        groundN = h.normal;
        if (this.vel.y < 0) this.vel.y = 0;
      }
    }
    if (grounded) {
      if (!this.onGround) this.onLand();
      this.onGround = true;
      this.groundNormal.copy(groundN);
      this.jumpsLeft = 1;
      this.coyote = 0.12;
      this.airTime = 0;
      this.lastGroundY = this.pos.y;
      this.fallStartY = this.pos.y;
    } else {
      if (this.onGround && this.vel.y <= 0) this.coyote = 0.12;
      this.onGround = false;
      this.coyote = Math.max(0, this.coyote - dt);
      this.airTime += dt;
      this.fallStartY = Math.max(this.fallStartY, this.pos.y);
    }
    // fighters push each other apart
    for (const o of this.game.fighters) {
      if (o === this || !o.alive) continue;
      const dx = this.pos.x - o.pos.x;
      const dz = this.pos.z - o.pos.z;
      const dy = this.pos.y - o.pos.y;
      if (Math.abs(dy) > 1.4) continue;
      const d2 = dx * dx + dz * dz;
      const min = RADIUS * 2;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (min - d) * 0.5;
        this.pos.x += (dx / d) * push;
        this.pos.z += (dz / d) * push;
      }
    }
  }

  onLand() {
    const impact = -this.vel.y;
    const fallH = this.fallStartY - this.pos.y;
    if (impact > 4 || fallH > 1.5) {
      this.game.sfx('land', this.pos, clamp(impact / 18, 0.3, 1));
      this.game.effects && this.game.effects.landPuff(this.pos, impact, this.char.color);
      if (this.isPlayer) this.game.player.onLand(impact);
    }
  }

  onWallSplat(speed) {
    this.game.sfx('land', this.pos, clamp(speed / 25, 0.4, 1));
    this.char.kickSquash(-speed * 0.3);
    if (this.isPlayer) this.game.player.shake(Math.min(0.5, speed * 0.015));
  }

  // ---------- grapple ----------
  fireGrapple() {
    const g = this.grapple;
    const eye = this.eyePos(_v);
    const dir = this.aim(_v2);
    const target = this.game.findGrappleTarget(this, eye, dir, GRAPPLE_RANGE);
    this.char.getHookOrigin(g.hook);
    if (this.isPlayer) this.game.player.getHookOrigin(g.hook);
    g.state = 1;
    g.t = 0;
    g.fighter = null;
    if (target) {
      g.hit = true;
      g.target.copy(target.point);
      g.normal.copy(target.normal);
      g.fighter = target.fighter || null;
      g.surface = target.surface || 'concrete';
    } else {
      g.hit = false;
      g.target.copy(eye).addScaledVector(dir, GRAPPLE_RANGE * 0.6);
    }
    this.game.sfx('grappleFire', this.pos, 0.9);
    if (this.isPlayer) this.game.player.onGrappleFire();
  }

  attachGrapple() {
    const g = this.grapple;
    g.state = 2;
    g.t = 0;
    g.anchor.copy(g.target);
    const c = this.centerPos(_v3);
    const d = c.distanceTo(g.anchor);
    // shorten a bit on attach for an immediate satisfying tug
    g.len = Math.max(2.5, d * 0.88);
    this.grappleTime = this.game.time;
    this.game.sfx('grappleHit', g.anchor, 1);
    this.game.effects && this.game.effects.hookImpact(g.anchor, g.normal, g.surface);
    if (g.fighter) {
      g.yankT = 0.18;
      const f = g.fighter;
      if (f.alive && !this.isTeammate(f)) {
        const dir = _v.subVectors(this.pos, f.pos);
        dir.y = 0;
        dir.normalize();
        f.vel.multiplyScalar(0.3);
        f.vel.addScaledVector(dir, 21).add(_v2.set(0, 7, 0));
        f.releaseGrapple(false);
        f.takeDamage(8, this, { weapon: 'hook', point: f.centerPos(new THREE.Vector3()), dir: dir.clone().negate(), knock: 0 });
        this.vel.addScaledVector(dir, -5);
        if (this.isPlayer) this.game.player.onYank();
      } else {
        g.yankT = 0.01;
      }
    } else if (this.isPlayer) this.game.player.onGrappleAttach();
  }

  releaseGrapple(jump) {
    const g = this.grapple;
    if (g.state === 2 && !g.fighter) {
      const sp = this.vel.length();
      if (jump) {
        this.vel.y = Math.max(this.vel.y + 6.5, 7);
        this.vel.multiplyScalar(1.04);
        this.game.sfx('jump', this.pos, 0.8);
        this.char.kickSquash(5);
      } else if (sp > 9 && this.vel.y > -6) {
        this.vel.y += 2.5;
        this.vel.multiplyScalar(1.03);
      }
      this.game.sfx('grappleRelease', this.pos, 0.6);
      if (this.isPlayer) this.game.player.onGrappleRelease(sp);
    }
    if (g.state !== 0) g.state = 3;
    g.fighter = null;
    g.t = 0;
    g.cooldown = 0.12;
  }

  updateGrapple(dt) {
    const g = this.grapple;
    if (g.state === 0) return;
    if (g.state === 1) {
      g.t += dt;
      if (g.fighter && g.fighter.alive) g.target.copy(g.fighter.centerPos(_v3));
      const to = _v.subVectors(g.target, g.hook);
      const dist = to.length();
      const step = HOOK_SPEED * dt;
      if (dist <= step) {
        g.hook.copy(g.target);
        if (g.hit) this.attachGrapple();
        else {
          g.state = 3;
          g.t = 0;
        }
      } else g.hook.addScaledVector(to, step / dist);
      return;
    }
    if (g.state === 3) {
      // retract hook
      this.char.getHookOrigin(_v3);
      if (this.isPlayer) this.game.player.getHookOrigin(_v3);
      const to = _v.subVectors(_v3, g.hook);
      const dist = to.length();
      const step = HOOK_SPEED * 1.2 * dt;
      if (dist <= step + 0.3) g.state = 0;
      else g.hook.addScaledVector(to, step / dist);
      return;
    }
    // attached
    g.t += dt;
    if (g.fighter) {
      g.yankT -= dt;
      if (g.fighter.alive) g.anchor.copy(g.fighter.centerPos(_v3));
      g.hook.copy(g.anchor);
      if (g.yankT <= 0) this.releaseGrapple(false);
      return;
    }
    g.hook.copy(g.anchor);
    const c = this.centerPos(_v3);
    const to = _v.subVectors(g.anchor, c);
    const dist = to.length();
    if (dist < 0.01) return;
    const n = to.multiplyScalar(1 / dist);
    // reel in / auto-tension
    if (this.input.reel) {
      g.len = Math.max(1.8, g.len - 24 * dt);
      this.vel.addScaledVector(n, 34 * dt);
    } else {
      g.len = Math.max(2.0, Math.min(g.len, dist) - 1.6 * dt);
    }
    // swing assist: steer within the plane perpendicular to the rope
    const wish = this.wishDir(_v2);
    if (wish.lengthSq() > 0.01) {
      const along = wish.dot(n);
      wish.addScaledVector(n, -along);
      this.vel.addScaledVector(wish, 16 * dt);
    }
    // forward camera pump when holding forward and looking: extra speed through the bottom of the arc
    if (this.input.mz > 0 && this.vel.y < 0) {
      const f = this.aim(_v2);
      f.addScaledVector(n, -f.dot(n));
      this.vel.addScaledVector(f, 5 * dt);
    }
    if (dist > g.len) {
      const vr = this.vel.dot(n);
      if (vr < 0) this.vel.addScaledVector(n, -vr);
      // springy positional correction (slightly elastic rope = juicy)
      const err = dist - g.len;
      this.pos.addScaledVector(n, Math.min(err, err * 0.6 + 0.02));
      this.vel.addScaledVector(n, err * 18 * dt);
    }
    if (this.onGround && n.y > 0.5 && this.input.reel) {
      this.vel.y = Math.max(this.vel.y, 6);
      this.onGround = false;
    }
  }

  // ---------- weapons ----------
  switchTo(slot) {
    if (!this.weapons[slot] || slot === this.slot) return;
    const w = this.weapon;
    w.reloading = false;
    w.charge = 0;
    this.slot = slot;
    this.switchT = 0.35;
    this.equipModel();
    if (this.isPlayer) this.game.player.onSwitch();
    this.game.sfx('rack', this.pos, 0.4);
  }

  giveWeapon(id, ammo = null, reserve = null) {
    const cur = this.weapons[1];
    if (cur && cur.id === id) {
      cur.reserve = Math.min(WEAPONS[id].reserve * 2, cur.reserve + (ammo ?? WEAPONS[id].mag) + (reserve ?? 0));
      if (this.isPlayer) this.game.hud.toast(`+AMMO ${WEAPONS[id].name}`, '#8affc1');
      return 'ammo';
    }
    this.weapons[1] = newWeaponState(id, ammo, reserve);
    this.slot = 1;
    this.switchT = 0.4;
    this.equipModel();
    if (this.isPlayer) this.game.player.onSwitch(true);
    return 'weapon';
  }

  startReload() {
    const w = this.weapon;
    const d = WEAPONS[w.id];
    if (w.reloading || w.ammo >= d.mag || w.reserve <= 0) return;
    w.reloading = true;
    w.reloadT = d.reload;
    w.charge = 0;
    this.game.sfx(d.perShell ? 'shellIn' : 'magOut', this.pos, 0.6);
    if (this.isPlayer) this.game.player.onReloadStart(d);
  }

  updateWeapon(dt) {
    const w = this.weapon;
    const d = WEAPONS[w.id];
    const inp = this.input;
    w.cooldown -= dt;
    w.bloom = Math.max(0, w.bloom - dt * 3);
    w.pumpT = Math.max(0, w.pumpT - dt);
    this.zoomed = !!(inp.zoom && d.zoom && !w.reloading && this.switchT <= 0);
    if (w.reloading) {
      w.reloadT -= dt;
      if (inp.firePressed && d.perShell && w.ammo > 0) {
        w.reloading = false;
      } else if (w.reloadT <= 0) {
        if (d.perShell) {
          w.ammo++;
          if (w.reserve !== Infinity) w.reserve--;
          this.game.sfx('shellIn', this.pos, 0.6);
          if (w.ammo < d.mag && w.reserve > 0) w.reloadT = d.reload;
          else {
            w.reloading = false;
            this.game.sfx('pump', this.pos, 0.6);
          }
        } else {
          const need = d.mag - w.ammo;
          const take = Math.min(need, w.reserve);
          w.ammo += take;
          if (w.reserve !== Infinity) w.reserve -= take;
          w.reloading = false;
          this.game.sfx('magIn', this.pos, 0.6);
          this.game.sfx('rack', this.pos, 0.5, 0.12);
        }
      }
    }
    // minigun spin
    if (d.spinup) {
      const want = (inp.fire || inp.zoom) && !w.reloading && this.switchT <= 0;
      w.spin = clamp(w.spin + (want ? dt / d.spinup : -dt / (d.spinup * 1.5)), 0, 1);
    }
    if (this.switchT > 0 || w.reloading || this.meleeT > 0.45) {
      w.charge = 0;
      return;
    }
    if (w.ammo <= 0) {
      if (inp.firePressed) {
        if (w.reserve > 0) this.startReload();
        else if (this.slot === 1) {
          this.weapons[1] = null;
          this.switchTo(0);
          this.slot = 0;
          this.equipModel();
        } else this.game.sfx('dry', this.pos, 0.6);
      } else if (w.reserve > 0 && w.cooldown < -0.25) this.startReload();
      return;
    }
    if (d.charge) {
      if (inp.fire && w.cooldown <= 0) {
        if (w.charge === 0) this.game.sfx('charge', this.pos, 0.7);
        w.charge += dt;
        if (w.charge >= d.charge) {
          w.charge = 0;
          this.fire(d, w);
        }
      } else w.charge = 0;
      return;
    }
    const want = d.auto ? inp.fire : inp.firePressed;
    if (want && w.cooldown <= 0 && (!d.spinup || w.spin >= 1)) this.fire(d, w);
  }

  fire(d, w) {
    w.ammo--;
    w.cooldown = 1 / d.rate;
    const eye = this.eyePos(_fireEye);
    const dir = this.aim(_fireDir);
    const speed = this.vel.length();
    let spread = d.spread + Math.min(1, speed / 9) * d.moveSpread + (this.onGround ? 0 : 0.6) + w.bloom;
    if (this.zoomed) spread = d.adsSpread ?? spread * 0.35;
    if (this.sliding) spread *= 0.8;
    w.bloom = Math.min(3, w.bloom + d.recoil * 0.25);
    const muzzle = this.getMuzzle(_v3);
    const dmgMul = this.powerups.damage > 0 ? 2 : 1;
    if (d.projectile) {
      this.game.combat.spawnProjectile(d.projectile, this, muzzle, dir, d, dmgMul);
    } else {
      const pellets = d.pellets || 1;
      for (let i = 0; i < pellets; i++) {
        const pd = spreadDir(dir, spread * DEG, _n);
        this.game.combat.hitscan(this, eye, pd, d, { muzzle, dmgMul, first: i === 0 });
      }
    }
    if (d.selfKnock) {
      this.vel.addScaledVector(dir, -d.selfKnock);
      if (dir.y < -0.5 && this.onGround) {
        this.vel.y = Math.max(this.vel.y, d.selfKnock * 0.9);
        this.onGround = false;
      }
    }
    if (d.hover && !this.onGround) {
      this.vel.addScaledVector(dir, -d.hover);
      if (this.vel.y < -12) this.vel.y *= 0.98;
    }
    if (d.pump) w.pumpT = 0.5;
    this.game.sfx(d.sound, this.pos, 1, 0, this.isPlayer ? 1 : 0.85);
    this.game.effects && this.game.effects.muzzleFlash(this, muzzle, dir, d);
    if (d.pump) this.game.sfx('pump', this.pos, 0.6, 0.35);
    if (d.bolt) this.game.sfx('bolt', this.pos, 0.6, 0.3);
    this.char.firePulse(Math.min(2, d.recoil * 0.5));
    if (this.isPlayer) this.game.player.onFire(d);
    if (w.ammo === 0 && w.reserve > 0 && !d.perShell) w.cooldown = Math.max(w.cooldown, 0.2);
    this.revealT = 2;
  }

  getMuzzle(out) {
    if (this.isPlayer && !this.game.thirdPerson) return this.game.player.getMuzzleWorld(out);
    const m = this.weaponModels[this.weapon.id];
    const mz = m && m.getObjectByName('muzzle');
    if (mz) {
      mz.updateWorldMatrix(true, false);
      return out.setFromMatrixPosition(mz.matrixWorld);
    }
    return this.eyePos(out);
  }

  melee() {
    this.meleeT = 0.65;
    this.game.sfx('swing', this.pos, 0.7);
    const eye = this.eyePos(new THREE.Vector3());
    const dir = this.aim(new THREE.Vector3());
    let hitAny = false;
    for (const f of this.game.fighters) {
      if (f === this || !f.alive || this.isTeammate(f)) continue;
      const c = f.centerPos(_v);
      const to = _v3.subVectors(c, eye);
      const d = to.length();
      if (d > 2.7) continue;
      to.multiplyScalar(1 / d);
      if (to.dot(dir) < 0.45) continue;
      const kdir = dir.clone();
      kdir.y = Math.max(kdir.y, 0.25);
      kdir.normalize();
      f.takeDamage(38 * (this.powerups.damage > 0 ? 2 : 1), this, { weapon: 'slap', point: c.clone(), dir: kdir, knock: 17, melee: true });
      f.vel.y = Math.max(f.vel.y, 5);
      hitAny = true;
    }
    if (hitAny) {
      this.game.sfx('slap', this.pos, 1);
      if (this.isPlayer) this.game.player.shake(0.25);
    }
    if (this.isPlayer) this.game.player.onMelee(hitAny);
  }

  throwGrenade() {
    this.grenades--;
    this.meleeT = 0.5;
    const dir = this.aim(new THREE.Vector3());
    const pos = this.eyePos(new THREE.Vector3()).addScaledVector(dir, 0.6);
    this.game.combat.spawnProjectile('handnade', this, pos, dir, { dmg: 85, splash: 5, knock: 18, speed: 24 }, this.powerups.damage > 0 ? 2 : 1);
    this.game.sfx('swing', this.pos, 0.6);
    if (this.isPlayer) this.game.player.onThrow();
  }

  isTeammate(f) {
    return this.team >= 0 && f.team === this.team && f !== this;
  }

  // ---------- damage ----------
  rayHit(o, d, maxT) {
    // head sphere + 2 body spheres; returns {t, head} or null
    let best = maxT;
    let head = false;
    const test = (cy, r, isHead) => {
      _c.set(this.pos.x, this.pos.y + cy, this.pos.z);
      _rv.subVectors(o, _c);
      const b = _rv.dot(d);
      const c = _rv.lengthSq() - r * r;
      const disc = b * b - c;
      if (disc < 0) return;
      const t = -b - Math.sqrt(disc);
      if (t > 0 && t < best) {
        best = t;
        head = isHead;
      }
    };
    const sq = this.sliding ? 0.6 : 1;
    test(0.45 * sq, 0.5, false);
    test(0.92 * sq, 0.5, false);
    test(1.27 * sq, 0.36, true);
    return best < maxT ? { t: best, head } : null;
  }

  takeDamage(amount, attacker, info) {
    if (!this.alive) return 0;
    if (this.spawnProtect > 0 && attacker !== this) return 0;
    if (this.isPlayer && this.game.match && this.game.match.state !== 'playing') return 0;
    if (attacker && attacker !== this && this.isTeammate(attacker)) return 0;
    let dmg = amount;
    if (attacker === this) dmg *= 0.35;
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, dmg * 0.6);
      this.armor -= absorb;
      dmg -= absorb;
    }
    this.health -= dmg;
    this.lastDamageTime = this.game.time;
    if (attacker && attacker !== this) {
      this.lastAttacker = attacker;
      this.lastAttackTime = this.game.time;
    }
    if (info.knock && info.dir) {
      const k = info.knock * (this.onGround ? 0.8 : 1.1);
      this.vel.addScaledVector(info.dir, k);
      if (this.onGround && info.dir.y > -0.2) this.vel.y += k * 0.25;
      if (k > 3) this.onGround = false;
    }
    if (info.point) this.char.hit(info.point, info.dir, Math.min(2, amount / 30));
    this.game.onDamage(this, attacker, amount, info);
    if (this.health <= 0) this.die(attacker, info);
    return dmg;
  }

  die(killer, info) {
    if (!this.alive) return;
    this.alive = false;
    this.health = 0;
    this.respawnT = 3.2;
    this.grapple.state = 0;
    this.grapple.fighter = null;
    this.char.setVisible(false);
    this.stats.deaths++;
    this.lastStreak = this.stats.streak;
    this.stats.streak = 0;
    // drop held pickup weapon
    const w = this.weapons[1];
    if (w && (w.ammo > 0 || w.reserve > 0) && info.type !== 'void') this.game.pickups.drop(w.id, this.pos, w.ammo, w.reserve);
    this.game.onKill(killer, this, info);
  }
}

const _rv = new THREE.Vector3();
const _fireEye = new THREE.Vector3();
const _fireDir = new THREE.Vector3();
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();
export function spreadDir(dir, rad, out) {
  if (rad <= 0) return out.copy(dir);
  // random direction inside cone (gaussian-ish distribution, denser at centre)
  const r = rad * Math.sqrt(Math.random()) * (0.5 + Math.random() * 0.5);
  const a = Math.random() * Math.PI * 2;
  _t1.set(0, 1, 0);
  if (Math.abs(dir.y) > 0.95) _t1.set(1, 0, 0);
  _t2.crossVectors(dir, _t1).normalize();
  _t1.crossVectors(_t2, dir).normalize();
  out.copy(dir).addScaledVector(_t2, Math.cos(a) * Math.tan(r)).addScaledVector(_t1, Math.sin(a) * Math.tan(r)).normalize();
  return out;
}

void rand;
void UP;
