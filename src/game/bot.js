// Bot AI: perception, goal selection (pickups / hunting / roaming), rooftop traversal with
// ballistic grapple swings, combat aiming with human-like error, strafing and utility usage.
import * as THREE from 'three';
import { clamp, rand, pick, noise1, angleDiff } from '../engine/util.js';
import { WEAPONS } from './weapons.js';
import { aimDir } from './fighter.js';

export const BOT_NAMES = [
  'Wobbles', 'Sir Jiggles', 'Gelatina', 'Blobert', 'Squishface', 'Jellybean Jim', 'Captain Goo', 'Mr. Wiggles',
  'Gloopy', 'Flan Solo', "Puddin'", 'Agar Agar', 'Marmalade', 'Slimey Pete', 'Bouncy Castle', 'Wibble Wobble',
  'Lady Gelatin', 'Count Jamula', 'Jelly Kelly', 'Splodge', 'Dr. Dessert', 'Goober', 'Mochi Mike', 'Panna Cotta',
  'Sproing', 'The Custard', 'Boing Boing', 'Gummy Bearington', 'Jigglypants', 'Big Wobbler',
];

export const DIFFICULTY = {
  easy: { react: 0.55, aimErr: 0.065, turn: 4.5, cone: 0.09, head: 0.08, lead: 0.4, grapple: 0.7, nade: 0.04, yank: 0.02, strafe: 0.6, dmgTaken: 1 },
  normal: { react: 0.32, aimErr: 0.034, turn: 7.5, cone: 0.06, head: 0.18, lead: 0.75, grapple: 0.9, nade: 0.07, yank: 0.04, strafe: 0.85, dmgTaken: 1 },
  hard: { react: 0.2, aimErr: 0.018, turn: 11, cone: 0.045, head: 0.32, lead: 0.95, grapple: 1, nade: 0.1, yank: 0.06, strafe: 1, dmgTaken: 1 },
};

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

export class Bot {
  constructor(game, fighter, difficulty = 'normal') {
    this.game = game;
    this.f = fighter;
    this.setDifficulty(difficulty);
    this.target = null;
    this.visibleT = 0;
    this.trackT = 0;
    this.lastSeen = new THREE.Vector3();
    this.lastSeenT = -99;
    this.goal = new THREE.Vector3();
    this.goalType = 'roam';
    this.goalT = 0;
    this.thinkT = 0;
    this.perceiveT = 0;
    this.seed = Math.floor(Math.random() * 200);
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = 0;
    this.stuckT = 0;
    this.plan = null; // grapple plan {point, phase, t}
    this.aimYaw = 0;
    this.aimPitch = 0;
    this.meleeCd = 0;
    this.nadeCd = rand(3, 8);
    this.yankCd = rand(4, 10);
    this.jumpCd = 0;
    this.fireHold = 0;
    this._hit = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null };
    this.t = Math.random() * 100;
    this.wantJump = false;
  }

  setDifficulty(d) {
    this.diffKey = d;
    this.D = DIFFICULTY[d] || DIFFICULTY.normal;
  }

  onSpawn() {
    this.target = null;
    this.plan = null;
    this.visibleT = 0;
    this.goalT = 0;
    this.aimYaw = this.f.yaw;
    this.aimPitch = 0;
  }

  // ---------- perception ----------
  perceive() {
    const game = this.game;
    const f = this.f;
    const eye = f.eyePos(_v);
    let best = null;
    let bestScore = Infinity;
    for (const o of game.fighters) {
      if (o === f || !o.alive || f.isTeammate(o)) continue;
      if (o.isPlayer && game.match && game.match.state !== 'playing') continue;
      const c = o.centerPos(_v2);
      const d = c.distanceTo(eye);
      if (d > 110) continue;
      // field of view check (bots notice things behind them only when close or when shot)
      const fwd = aimDir(f.yaw, 0, _v3);
      _dir.subVectors(c, eye).normalize();
      const facing = fwd.dot(_dir);
      const attacker = f.lastAttacker === o && game.time - f.lastAttackTime < 3;
      if (facing < -0.2 && d > 14 && !attacker && o !== this.target) continue;
      if (!game.world.lineOfSight(eye, c)) continue;
      let score = d;
      if (o === this.target) score -= 15;
      if (attacker) score -= 25;
      if (o.isPlayer) score -= game.botPlayerBias || 4;
      if (o.health < 40) score -= 8;
      if (score < bestScore) {
        bestScore = score;
        best = o;
      }
    }
    if (best) {
      if (best !== this.target) {
        this.target = best;
        this.visibleT = 0;
        this.trackT = 0;
      }
      this.targetVisible = true;
      this.lastSeen.copy(best.pos);
      this.lastSeenT = game.time;
    } else {
      this.targetVisible = false;
      if (this.target && (!this.target.alive || game.time - this.lastSeenT > 6)) this.target = null;
    }
  }

  // ---------- goals ----------
  currentZone(pos) {
    for (const z of this.game.map.zones) {
      if (pos.x >= z.min.x - 0.5 && pos.x <= z.max.x + 0.5 && pos.z >= z.min.y - 0.5 && pos.z <= z.max.y + 0.5 && Math.abs(pos.y - z.y) < 2.2) return z;
    }
    return null;
  }

  randomZonePoint(out, avoid = null) {
    const zones = this.game.map.zones;
    // weight by area, avoid tiny + current zone
    let total = 0;
    for (const z of zones) if (z !== avoid) total += Math.sqrt((z.max.x - z.min.x) * (z.max.y - z.min.y));
    let r = Math.random() * total;
    let zone = zones[0];
    for (const z of zones) {
      if (z === avoid) continue;
      r -= Math.sqrt((z.max.x - z.min.x) * (z.max.y - z.min.y));
      if (r <= 0) {
        zone = z;
        break;
      }
    }
    const m = 1.2;
    out.set(rand(zone.min.x + m, Math.max(zone.min.x + m, zone.max.x - m)), zone.y, rand(zone.min.y + m, Math.max(zone.min.y + m, zone.max.y - m)));
    return out;
  }

  chooseGoal() {
    const game = this.game;
    const f = this.f;
    const pk = game.pickups;
    this.goalT = rand(4, 8);
    if (f.health < 45) {
      const h = pk.nearest(f.pos, (it) => it.type === 'health' || it.type === 'armor');
      if (h && h.pos.distanceTo(f.pos) < 80) {
        this.goal.copy(h.pos);
        this.goalType = 'pickup';
        return;
      }
    }
    if (!f.weapons[1] && Math.random() < 0.8) {
      const w = pk.nearest(f.pos, (it) => it.type === 'weapon');
      if (w && w.pos.distanceTo(f.pos) < 90) {
        this.goal.copy(w.pos);
        this.goalType = 'pickup';
        return;
      }
    }
    if (Math.random() < 0.15) {
      const p = pk.nearest(f.pos, (it) => it.type === 'damage' || it.type === 'haste' || it.type === 'armor');
      if (p && p.pos.distanceTo(f.pos) < 60) {
        this.goal.copy(p.pos);
        this.goalType = 'pickup';
        return;
      }
    }
    if (this.target && !this.targetVisible && game.time - this.lastSeenT < 6) {
      this.goal.copy(this.lastSeen);
      this.goalType = 'hunt';
      return;
    }
    // hunt someone: pick a random enemy and move towards their area
    if (Math.random() < 0.55) {
      const enemies = game.fighters.filter((o) => o !== f && o.alive && !f.isTeammate(o));
      if (enemies.length) {
        const e = pick(enemies);
        const z = this.currentZone(e.pos);
        if (z) {
          this.goal.copy(e.pos);
          this.goal.y = z.y;
          this.goalType = 'hunt';
          return;
        }
      }
    }
    this.randomZonePoint(this.goal, this.currentZone(f.pos));
    this.goalType = 'roam';
  }

  // ---------- grapple planning ----------
  findAnchor(toward, emergency = false) {
    const game = this.game;
    const f = this.f;
    const eye = f.eyePos(_v);
    const distGoal = Math.hypot(toward.x - f.pos.x, toward.z - f.pos.z);
    let best = null;
    let bestScore = -Infinity;
    for (const a of game.map.anchors) {
      const d = a.distanceTo(eye);
      if (d > 72 || d < 5) continue;
      if (a.y < f.pos.y + (emergency ? 0.5 : 2.5)) continue;
      const da = Math.hypot(toward.x - a.x, toward.z - a.z);
      const progress = distGoal - da;
      if (!emergency && progress < 3) continue;
      // prefer anchors roughly ahead and above, not absurdly far
      let score = progress - d * 0.25 + Math.min(12, a.y - f.pos.y) * 0.6;
      if (emergency) score = -d + (a.y - f.pos.y) * 0.5;
      if (score <= bestScore) continue;
      _dir.subVectors(a, eye).normalize();
      const h = game.world.raycast(eye, _dir, d + 0.5, this._hit);
      if (h && h.t < d - 1.2) continue; // blocked
      bestScore = score;
      best = a;
    }
    if (best) return best.clone();
    // fallback: probe geometry up-forward towards the goal
    const dx = toward.x - f.pos.x;
    const dz = toward.z - f.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    for (const up of emergency ? [0.9, 0.6, 1.2] : [0.6, 0.9, 0.4]) {
      _dir.set(dx / l, up, dz / l).normalize();
      const h = game.world.raycast(eye, _dir, 70, this._hit);
      if (h && h.t > 6 && h.collider && h.collider.grapple !== false && h.point.y > f.pos.y + 1) return h.point.clone();
    }
    return null;
  }

  startPlan(point) {
    this.plan = { point, phase: 0, t: 0 };
  }

  // ---------- main update ----------
  update(dt) {
    const f = this.f;
    const game = this.game;
    const I = f.input;
    this.t += dt;
    I.jumpPressed = false;
    I.firePressed = false;
    I.grapplePressed = false;
    I.reload = false;
    I.swap = false;
    I.melee = false;
    I.grenade = false;
    I.slot = -1;
    if (!f.alive || game.state !== 'playing') {
      I.mx = I.mz = 0;
      I.fire = false;
      I.grapple = false;
      I.reel = false;
      return;
    }
    this.perceiveT -= dt;
    if (this.perceiveT <= 0) {
      this.perceiveT = 0.12 + Math.random() * 0.08;
      this.perceive();
    }
    if (this.targetVisible) {
      this.visibleT += dt;
      this.trackT += dt;
    } else {
      this.visibleT = Math.max(0, this.visibleT - dt * 2);
      this.trackT = 0;
    }
    this.goalT -= dt;
    const hd = Math.hypot(this.goal.x - f.pos.x, this.goal.z - f.pos.z);
    if (this.goalT <= 0 || hd < 1.8 || (this.goalType === 'pickup' && Math.abs(this.goal.y - f.pos.y) < 2 && hd < 1.2)) this.chooseGoal();

    this.meleeCd -= dt;
    this.nadeCd -= dt;
    this.yankCd -= dt;
    this.jumpCd -= dt;

    // ----- movement intent (world space) -----
    const move = _v2.set(this.goal.x - f.pos.x, 0, this.goal.z - f.pos.z);
    const ml = move.length();
    if (ml > 0.01) move.multiplyScalar(1 / ml);
    const tv = this.targetVisible && this.target;
    if (tv) {
      const td = this.target.pos.distanceTo(f.pos);
      const d = WEAPONS[f.weapon.id];
      const pref = d.id === 'shotgun' ? 5 : d.id === 'sniper' || d.id === 'rail' ? 30 : d.id === 'rocket' || d.id === 'grenade' ? 16 : 12;
      const toT = _v.subVectors(this.target.pos, f.pos).setY(0).normalize();
      const side = _v3.set(-toT.z, 0, toT.x).multiplyScalar(this.strafeDir * this.D.strafe);
      this.strafeT -= dt;
      if (this.strafeT <= 0) {
        this.strafeT = rand(0.5, 1.6);
        if (Math.random() < 0.6) this.strafeDir *= -1;
      }
      const approach = td > pref + 4 ? 1 : td < pref - 3 ? -0.7 : 0;
      // blend goal direction with combat movement
      move.multiplyScalar(this.goalType === 'pickup' ? 0.7 : 0.25).addScaledVector(toT, approach).add(side);
      if (move.lengthSq() > 1) move.normalize();
      // jump around while fighting
      if (f.onGround && this.jumpCd <= 0 && Math.random() < dt * 0.8 * this.D.strafe) {
        I.jumpPressed = true;
        this.jumpCd = rand(0.8, 2);
      }
    }

    // ----- traversal -----
    const g = f.grapple;
    let lookAt = null;
    if (this.plan) {
      const p = this.plan;
      p.t += dt;
      lookAt = p.point;
      if (p.phase === 0) {
        // aim at the anchor, then fire when lined up
        const eye = f.eyePos(_v);
        _dir.subVectors(p.point, eye).normalize();
        const cur = aimDir(f.yaw, f.pitch, _v3);
        if (cur.dot(_dir) > 0.985 || p.t > 0.45) {
          I.grapplePressed = true;
          I.grapple = true;
          p.phase = 1;
          p.t = 0;
        }
      } else if (p.phase === 1) {
        I.grapple = true;
        if (g.state === 0 || g.state === 3 || p.t > 1.2 && g.state !== 2) {
          this.plan = null; // missed
          I.grapple = false;
        } else if (g.state === 2) {
          p.phase = 2;
          p.t = 0;
        }
      } else if (p.phase === 2 && g.state !== 2) {
        this.plan = null;
        I.grapple = false;
        lookAt = null;
      } else if (p.phase === 2) {
        I.grapple = true;
        lookAt = null;
        // swing toward the goal; release with momentum carrying us there
        const toGoal = _v.set(this.goal.x - f.pos.x, 0, this.goal.z - f.pos.z);
        const dg = toGoal.length();
        toGoal.normalize();
        const hv = _v3.set(f.vel.x, 0, f.vel.z);
        const along = hv.dot(toGoal);
        const anchorAhead = (g.anchor.x - f.pos.x) * toGoal.x + (g.anchor.z - f.pos.z) * toGoal.z;
        I.reel = f.pos.y < this.goal.y - 1.5 || f.pos.distanceTo(g.anchor) > 30;
        move.copy(toGoal);
        let release = false;
        if (p.t > 4) release = true;
        if (anchorAhead < -1 && along > 6 && f.vel.y > -3) release = true;
        if (f.pos.y > this.goal.y + 1.5 && dg < 10) release = true;
        if (f.pos.distanceTo(g.anchor) < 3.5) release = true;
        if (release) {
          I.grapple = false;
          I.reel = false;
          this.plan = null;
          if (f.pos.y < this.goal.y + 3 && Math.random() < this.D.grapple) I.jumpPressed = true;
        }
      }
    } else {
      I.grapple = false;
      I.reel = false;
      if (g.state === 2) I.grapple = false;
      const needGoal = Math.hypot(this.goal.x - f.pos.x, this.goal.z - f.pos.z) > 4;
      if (f.onGround) {
        // probe for a gap ahead
        if (needGoal && move.lengthSq() > 0.1) {
          const probe = _v.copy(f.pos).addScaledVector(move, 1.8).add(_v3.set(0, 1, 0));
          const h = game.world.raycast(probe, DOWN, 5, this._hit);
          const gapAhead = !h;
          const goalAbove = this.goal.y > f.pos.y + 1.5;
          if (gapAhead || (goalAbove && Math.random() < dt * 2)) {
            const a = Math.random() < this.D.grapple ? this.findAnchor(this.goal) : null;
            if (a) this.startPlan(a);
            else if (gapAhead) {
              const dist = Math.hypot(this.goal.x - f.pos.x, this.goal.z - f.pos.z);
              if (dist < 10 && this.goal.y <= f.pos.y + 0.5) I.jumpPressed = true;
              else {
                // don't walk off: back off and pick a new goal
                move.multiplyScalar(-0.5);
                this.goalT = Math.min(this.goalT, 0.3);
              }
            }
          }
        }
      } else if (g.state === 0) {
        // airborne: save ourselves / extend
        const falling = f.vel.y < -2;
        const belowGoal = f.pos.y < this.goal.y - 0.5;
        const danger = f.pos.y < game.map.killY + 30 && falling;
        if (danger || (falling && belowGoal && needGoal)) {
          const a = this.findAnchor(this.goal, danger);
          if (a) this.startPlan(a);
          else if (f.jumpsLeft > 0 && falling) I.jumpPressed = true;
        } else if (falling && f.jumpsLeft > 0 && needGoal && f.pos.y < this.goal.y + 1 && Math.random() < dt * 3) {
          I.jumpPressed = true;
        }
      }
    }

    // stuck detection
    const hs = Math.hypot(f.vel.x, f.vel.z);
    if (f.onGround && move.lengthSq() > 0.25 && hs < 1.2) {
      this.stuckT += dt;
      if (this.stuckT > 0.8) {
        I.jumpPressed = true;
        if (this.stuckT > 2) {
          this.stuckT = 0;
          this.chooseGoal();
        }
      }
    } else this.stuckT = 0;

    // ----- aiming -----
    const d = WEAPONS[f.weapon.id];
    let wantYaw = f.yaw;
    let wantPitch = 0;
    let aimPoint = null;
    if (lookAt) aimPoint = lookAt;
    else if (tv) {
      const T = this.target;
      const eye = f.eyePos(_v);
      aimPoint = _v3.copy(T.pos);
      const headshot = !d.projectile && Math.random() < this.D.head;
      aimPoint.y += d.projectile === 'rocket' && T.onGround ? 0.15 : headshot ? 1.27 : 0.85;
      // projectile leading
      if (d.projectile || d.speed) {
        const sp = d.speed || 50;
        const tFlight = aimPoint.distanceTo(eye) / sp;
        aimPoint.addScaledVector(T.vel, tFlight * this.D.lead);
        if (d.projectile === 'grenade') aimPoint.y += tFlight * tFlight * 9;
      } else {
        aimPoint.addScaledVector(T.vel, 0.04 * this.D.lead);
      }
      aimPoint = aimPoint.clone();
    } else if (this.target && game.time - this.lastSeenT < 3) {
      aimPoint = this.lastSeen.clone().add(_v.set(0, 1, 0));
    }
    if (aimPoint) {
      const eye = f.eyePos(_v);
      _dir.subVectors(aimPoint, eye);
      const l = _dir.length();
      wantYaw = Math.atan2(-_dir.x, -_dir.z);
      wantPitch = Math.asin(clamp(_dir.y / Math.max(l, 1e-3), -1, 1));
      if (tv && !lookAt) {
        // human-like wobble that settles while tracking
        const settle = 1 / (1 + this.trackT * 1.6);
        const tSpeed = this.target.vel.length();
        const err = this.D.aimErr * (0.35 + settle) * (1 + tSpeed / 45) * (f.onGround ? 1 : 1.2);
        wantYaw += noise1(this.t * 1.3, this.seed) * err;
        wantPitch += noise1(this.t * 1.1, this.seed + 50) * err * 0.7;
      }
    } else if (ml > 0.1 || move.lengthSq() > 0.1) {
      wantYaw = Math.atan2(-move.x, -move.z);
      wantPitch = -0.05;
    }
    const turn = this.D.turn * (lookAt ? 1.6 : 1);
    const dy = angleDiff(f.yaw, wantYaw);
    const dp = wantPitch - f.pitch;
    const maxStep = turn * dt;
    f.yaw += clamp(dy * Math.min(1, dt * 12), -maxStep, maxStep);
    f.pitch += clamp(dp * Math.min(1, dt * 12), -maxStep, maxStep);
    f.pitch = clamp(f.pitch, -1.5, 1.5);

    // convert world move to local input
    const s = Math.sin(f.yaw);
    const c = Math.cos(f.yaw);
    I.mz = clamp(-s * move.x - c * move.z, -1, 1);
    I.mx = clamp(c * move.x - s * move.z, -1, 1);
    I.crouch = f.onGround && hs > 9 && !tv && Math.random() < 0.02 ? true : f.sliding && hs > 6;

    // ----- shooting -----
    I.fire = false;
    I.zoom = false;
    const w = f.weapon;
    if (tv && !lookAt) {
      const eye = f.eyePos(_v);
      const td = this.target.centerPos(_v3).distanceTo(eye);
      const err = Math.abs(angleDiff(f.yaw, Math.atan2(-(_v3.x - eye.x), -(_v3.z - eye.z)))) + Math.abs(f.pitch - Math.asin(clamp((_v3.y - eye.y) / Math.max(td, 1e-3), -1, 1)));
      const cone = Math.max(this.D.cone, 0.9 / Math.max(td, 1));
      const inRange = td < d.range * 0.8;
      const ready = this.visibleT > this.D.react;
      if (d.spinup && td < 50) I.zoom = true; // keep minigun spinning
      if ((d.id === 'sniper' || d.id === 'rail') && td > 18) I.zoom = true;
      if (ready && inRange && err < cone * (d.charge ? 2 : 1)) {
        // don't waste rockets point blank
        if (!(d.projectile && td < 3.5)) {
          if (d.auto || d.charge || d.spinup) I.fire = true;
          else {
            this.fireHold -= dt;
            if (this.fireHold <= 0) {
              I.firePressed = true;
              I.fire = true;
              this.fireHold = 1 / d.rate + rand(0.02, 0.25) * (this.diffKey === 'hard' ? 0.4 : 1);
            }
          }
        }
      }
      // melee when hugging
      if (td < 2.3 && this.meleeCd <= 0) {
        I.melee = true;
        this.meleeCd = rand(0.9, 1.5);
      }
      // grenades at medium range
      if (this.nadeCd <= 0 && td > 8 && td < 26 && f.grenades > 0 && Math.random() < this.D.nade) {
        I.grenade = true;
        this.nadeCd = rand(5, 10);
      } else if (this.nadeCd <= 0) this.nadeCd = rand(1, 3);
      // grapple-yank: pull the target off their feet
      if (this.yankCd <= 0 && td > 6 && td < 32 && g.state === 0 && !this.plan) {
        if (Math.random() < this.D.yank * 4) {
          I.grapplePressed = true;
          I.grapple = true;
          this.plan = { point: this.target.centerPos(new THREE.Vector3()), phase: 1, t: 0, yank: true };
        }
        this.yankCd = rand(5, 12);
      }
    }
    // reload discipline
    if (w.ammo === 0 && w.reserve > 0 && !w.reloading) I.reload = true;
    else if (!tv && w.ammo < WEAPONS[w.id].mag * 0.4 && w.reserve > 0 && !w.reloading) I.reload = true;
    // prefer the picked-up weapon
    if (f.weapons[1] && f.slot === 0 && f.switchT <= 0) I.slot = 1;
  }
}
