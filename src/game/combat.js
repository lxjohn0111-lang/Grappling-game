// Combat: hitscan bullets (pierce, falloff, headshots, near-miss whiz), physical projectiles
// (rockets, bouncy grenades, hand grenades) and explosions with line-of-sight damage + knockback.
import * as THREE from 'three';
import { clamp, rand } from '../engine/util.js';
import { rocketModel, grenadeModel, handGrenadeModel } from './weapons.js';
import { GRAVITY } from './fighter.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _end = new THREE.Vector3();
const _q = new THREE.Quaternion();
const FWD = new THREE.Vector3(0, 0, -1);

export class Combat {
  constructor(game) {
    this.game = game;
    this.projectiles = [];
    this.pending = []; // delayed explosions (barrel chains)
    this.pools = { rocket: [], grenade: [], handnade: [] };
    this.templates = { rocket: rocketModel(), grenade: grenadeModel(), handnade: handGrenadeModel() };
    this._hit = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null };
    this._hit2 = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null };
    this.rocketLight = [];
  }

  // ---------- hitscan ----------
  hitscan(shooter, origin, dir, def, opts = {}) {
    const game = this.game;
    const world = game.world;
    const range = def.range || 200;
    const pierceWorld = !!def.beam; // rail goes through walls
    const wh = world.raycast(origin, dir, range, this._hit);
    const worldT = wh ? wh.t : range;
    const maxT = pierceWorld ? range : worldT;
    // gather fighter hits along the ray
    const hits = [];
    for (const f of game.fighters) {
      if (f === shooter || !f.alive) continue;
      if (shooter.isTeammate(f)) continue;
      const r = f.rayHit(origin, dir, maxT);
      if (r) hits.push({ f, t: r.t, head: r.head });
    }
    hits.sort((a, b) => a.t - b.t);
    // barrels
    const bh = game.pickups ? game.pickups.raycastBarrels(origin, dir, maxT) : null;
    const dmgMul = opts.dmgMul || 1;
    let endT = maxT;
    let stopped = false;
    const pierce = !!def.pierce;
    let pierced = 0;
    for (const h of hits) {
      if (bh && bh.t < h.t && !pierce) break;
      const point = _v.copy(origin).addScaledVector(dir, h.t).clone();
      // damage falloff with distance
      const fall = h.t < range * 0.35 ? 1 : clamp(1 - ((h.t - range * 0.35) / (range * 0.65)) * 0.5, 0.5, 1);
      let dmg = def.dmg * fall * dmgMul * (h.head ? def.head : 1) * (pierced > 0 ? 0.8 : 1);
      // airborne target bonus for hitscan feels great vs swinging targets
      const info = { weapon: def.id, point, dir: dir.clone(), knock: def.knock || 0, head: h.head, dist: h.t, airborne: !h.f.onGround };
      h.f.takeDamage(dmg, shooter, info);
      game.effects.jellyHit(point, dir, h.f.char.color, dmg);
      pierced++;
      if (!pierce) {
        endT = h.t;
        stopped = true;
        break;
      }
    }
    if (bh && (!stopped || bh.t < endT)) {
      if (bh.t < endT || pierce) {
        game.pickups.damageBarrel(bh.barrel, def.dmg * dmgMul, shooter, dir);
        if (!pierce) {
          endT = Math.min(endT, bh.t);
          stopped = true;
        }
      }
    }
    _end.copy(origin).addScaledVector(dir, endT);
    // world impact
    if (!stopped && wh && !pierceWorld) {
      game.effects.impact(wh.point, wh.normal, (wh.collider && wh.collider.surface) || 'concrete', { small: def.pellets > 1 });
    }
    if (pierceWorld) {
      // scorch every wall we passed through (up to 3)
      let o = origin.clone();
      let left = range;
      for (let i = 0; i < 3; i++) {
        const h = world.raycast(o, dir, left, this._hit2);
        if (!h) break;
        game.effects.impact(h.point, h.normal, 'metal', {});
        game.effects.decals.add(h.point, h.normal, 0.35, 1, 0xffffff);
        o = h.point.clone().addScaledVector(dir, 0.6);
        left -= h.t + 0.6;
        if (left <= 0) break;
      }
    }
    // visuals from the muzzle
    const muzzle = opts.muzzle || origin;
    if (def.beam) {
      game.effects.railBeam(muzzle, _end, def.beam);
    } else {
      if (def.trail) game.effects.sniperTrail(muzzle, _end);
      if (def.tracer && (opts.first || Math.random() < 0.35)) game.effects.tracer(muzzle, _end, def.tracer, def.pellets > 1 ? 0.02 : 0.035);
    }
    // near-miss whiz for the local player
    const p = game.player && game.player.fighter;
    if (p && p !== shooter && p.alive) {
      const head = p.eyePos(_v3);
      const to = _v2.subVectors(head, origin);
      const t = to.dot(dir);
      if (t > 2 && t < endT) {
        const closest = _v.copy(origin).addScaledVector(dir, t);
        const d = closest.distanceTo(head);
        if (d < 2.2 && d > 0.4 && (opts.first || Math.random() < 0.3)) game.sfx('whiz', closest, 0.7);
      }
    }
    return pierced;
  }

  // ---------- projectiles ----------
  getMesh(kind) {
    const pool = this.pools[kind];
    let m = pool.pop();
    if (!m) {
      m = this.templates[kind].clone();
      m.traverse((o) => {
        if (o.isMesh) o.castShadow = true;
      });
    }
    m.visible = true;
    this.game.scene.add(m);
    return m;
  }

  releaseMesh(kind, m) {
    m.visible = false;
    this.game.scene.remove(m);
    this.pools[kind].push(m);
  }

  spawnProjectile(kind, shooter, pos, dir, def, dmgMul = 1) {
    const p = {
      kind,
      owner: shooter,
      pos: pos.clone(),
      prev: pos.clone(),
      vel: new THREE.Vector3(),
      def,
      dmgMul,
      age: 0,
      fuse: kind === 'rocket' ? 8 : kind === 'grenade' ? 2.0 : 2.4,
      bounces: 0,
      radius: kind === 'rocket' ? 0.18 : 0.14,
      mesh: this.getMesh(kind),
      spin: new THREE.Vector3(rand(-12, 12), rand(-12, 12), rand(-12, 12)),
      trailT: 0,
      beepT: 0,
      armed: kind !== 'handnade',
    };
    if (kind === 'rocket') {
      p.vel.copy(dir).multiplyScalar(def.speed || 52);
      // rockets start slightly ahead of the muzzle to avoid hitting the shooter's own geometry
      p.pos.addScaledVector(dir, 0.3);
    } else if (kind === 'grenade') {
      p.vel.copy(dir).multiplyScalar(def.speed || 34).add(_v.set(0, 3.5, 0)).addScaledVector(shooter.vel, 0.5);
    } else {
      p.vel.copy(dir).multiplyScalar(def.speed || 24).add(_v.set(0, 5, 0)).addScaledVector(shooter.vel, 0.7);
    }
    // don't spawn inside walls: pull back if muzzle is behind geometry
    const eye = shooter.eyePos(_v2);
    const toP = _v3.subVectors(p.pos, eye);
    const l = toP.length();
    if (l > 0.01) {
      const h = this.game.world.raycast(eye, toP.multiplyScalar(1 / l), l + p.radius, this._hit);
      if (h) p.pos.copy(h.point).addScaledVector(h.normal, p.radius + 0.02);
    }
    p.mesh.position.copy(p.pos);
    p.mesh.quaternion.setFromUnitVectors(FWD, _v.copy(p.vel).normalize());
    this.projectiles.push(p);
    return p;
  }

  updateProjectiles(dt) {
    const game = this.game;
    const world = game.world;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      p.prev.copy(p.pos);
      if (p.kind !== 'rocket') p.vel.y -= GRAVITY * 0.85 * dt;
      else p.vel.multiplyScalar(1 + dt * 0.25); // rockets accelerate a touch
      const speed = p.vel.length();
      const dir = _v.copy(p.vel).multiplyScalar(1 / Math.max(1e-5, speed));
      const step = speed * dt;
      let exploded = false;
      // fighters (direct hits)
      if (p.kind !== 'handnade' || p.bounces === 0) {
        for (const f of game.fighters) {
          if (!f.alive) continue;
          if (f === p.owner && p.age < 0.25) continue;
          if (p.owner.isTeammate(f)) continue;
          const r = f.rayHit(p.pos, dir, step + p.radius);
          if (r) {
            if (p.kind === 'handnade') {
              // bonk!
              f.takeDamage(10, p.owner, { weapon: 'bonk', point: p.pos.clone(), dir: dir.clone(), knock: 4 });
              game.sfx('bonk', p.pos, 1);
              p.vel.multiplyScalar(-0.3);
              p.bounces++;
            } else {
              p.pos.addScaledVector(dir, r.t);
              f.takeDamage(p.def.dmg * 0.35 * p.dmgMul, p.owner, { weapon: p.def.id || p.kind, point: p.pos.clone(), dir: dir.clone(), knock: 4, direct: true });
              this.explodeProjectile(p, i, f);
              exploded = true;
            }
            break;
          }
        }
      }
      if (exploded) continue;
      // barrels
      const bh = game.pickups ? game.pickups.raycastBarrels(p.pos, dir, step + p.radius) : null;
      if (bh && p.kind !== 'handnade') {
        p.pos.addScaledVector(dir, bh.t);
        this.explodeProjectile(p, i, null);
        continue;
      }
      // world
      const h = world.raycast(p.pos, dir, step + p.radius, this._hit);
      if (h) {
        if (p.kind === 'rocket') {
          p.pos.copy(h.point).addScaledVector(h.normal, 0.25);
          this.explodeProjectile(p, i, null);
          continue;
        }
        // bounce
        p.pos.copy(h.point).addScaledVector(h.normal, p.radius + 0.01);
        const vn = p.vel.dot(h.normal);
        const bounce = p.kind === 'grenade' ? 0.62 : 0.45;
        p.vel.addScaledVector(h.normal, -(1 + bounce) * vn);
        p.vel.multiplyScalar(h.normal.y > 0.6 ? 0.78 : 0.9);
        p.spin.multiplyScalar(0.7);
        if (Math.abs(vn) > 2.5) {
          game.sfx('bonk', p.pos, clamp(Math.abs(vn) / 15, 0.2, 0.9), 0, p.kind === 'grenade' ? 1.4 : 1.1);
          p.bounces++;
          p.mesh.scale.set(1.25, 0.8, 1.25);
        }
        if (h.collider && h.collider.surface === 'water') {
          game.effects.splash(h.point);
          game.sfx('splash', h.point, 0.6);
          p.fuse = Math.min(p.fuse, p.age + 0.05);
        }
        if (p.vel.lengthSq() < 0.5 && h.normal.y > 0.6) p.vel.set(0, 0, 0);
      } else {
        p.pos.addScaledVector(p.vel, dt);
      }
      // visuals
      const m = p.mesh;
      m.position.copy(p.pos);
      if (p.kind === 'rocket') {
        m.quaternion.setFromUnitVectors(FWD, dir);
        m.rotateZ(p.age * 12);
        p.trailT -= dt;
        while (p.trailT <= 0) {
          p.trailT += 0.012;
          game.effects.rocketTrail(_v2.copy(p.pos).addScaledVector(dir, -0.45), dir);
        }
        if (Math.random() < 0.4) game.effects.lights.flash(p.pos, 0xff8030, 8, 6, 0.04);
      } else {
        const w = p.spin.length();
        if (w > 0.01 && p.vel.lengthSq() > 0.1) {
          _q.setFromAxisAngle(_v2.copy(p.spin).multiplyScalar(1 / w), w * dt);
          m.quaternion.premultiply(_q);
        }
        m.scale.lerp(_v3.set(1, 1, 1), 1 - Math.exp(-dt * 12));
        // beeping blink as fuse runs out
        p.beepT -= dt;
        const left = p.fuse - p.age;
        if (p.beepT <= 0) {
          p.beepT = left < 0.6 ? 0.1 : left < 1.2 ? 0.22 : 0.4;
          game.sfx(left < 0.6 ? 'beepHi' : 'beep', p.pos, 0.35);
          const light = m.getObjectByName('light');
          if (light && light.material) light.material.emissiveIntensity = 8;
          game.effects.glows.spawn({ pos: p.pos, life: 0.08, size: 0.5, color: [4, 0.6, 0.4] });
        }
        const light = m.getObjectByName('light');
        if (light && light.material) light.material.emissiveIntensity = Math.max(1, light.material.emissiveIntensity - dt * 40);
        if (p.kind === 'grenade' && Math.random() < 0.5) game.effects.glows.spawn({ pos: p.pos, vel: _v2.set(0, 0.3, 0), life: 0.25, size: 0.12, color: [2.5, 0.5, 1.6] });
      }
      if (p.age >= p.fuse || p.pos.y < game.map.killY) {
        if (p.pos.y < game.map.killY) this.removeProjectile(i);
        else this.explodeProjectile(p, i, null);
      }
    }
  }

  removeProjectile(i) {
    const p = this.projectiles[i];
    this.releaseMesh(p.kind, p.mesh);
    this.projectiles.splice(i, 1);
  }

  explodeProjectile(p, i, directVictim) {
    const d = p.def;
    const isRocket = p.kind === 'rocket';
    this.explode(p.pos.clone(), d.splash || 5, (d.dmg || 90) * (isRocket ? 0.75 : 0.85), d.knock || 18, p.owner, d.id || p.kind, p.dmgMul, directVictim);
    this.removeProjectile(i);
  }

  // ---------- explosions ----------
  explode(pos, radius, dmg, knock, owner, weaponId, dmgMul = 1, directVictim = null) {
    const game = this.game;
    game.effects.explosion(pos, radius);
    game.sfx('explosion', pos, 1.2, 0, rand(0.9, 1.05));
    // camera shake for the local player by distance
    if (game.player) {
      const pd = game.camera.position.distanceTo(pos);
      game.player.shake(clamp(1.4 - pd / (radius * 4), 0, 1) * 0.9);
      if (pd < radius * 3) game.renderer.grade.uFlash.value = Math.max(game.renderer.grade.uFlash.value, 0.25 * (1 - pd / (radius * 3)));
    }
    for (const f of game.fighters) {
      if (!f.alive) continue;
      const c = f.centerPos(_v);
      const d = c.distanceTo(pos);
      if (d > radius + 0.5) continue;
      if (f !== directVictim && !game.world.lineOfSight(pos, c)) {
        // partial cover: test the head too
        if (!game.world.lineOfSight(pos, f.eyePos(_v2))) continue;
      }
      const t = clamp(1 - d / (radius + 0.5), 0, 1);
      const amount = dmg * dmgMul * (0.25 + 0.75 * Math.pow(t, 0.8));
      const dir = _v3.subVectors(c, pos);
      if (dir.lengthSq() < 1e-4) dir.set(0, 1, 0);
      dir.normalize();
      dir.y = Math.max(dir.y, 0.35);
      dir.normalize();
      const self = f === owner;
      const k = knock * (0.35 + 0.65 * t) * (self ? 1.25 : 1);
      if (self) {
        // rocket jumping: knock always applies, damage reduced in takeDamage
        f.vel.addScaledVector(dir, k);
        f.onGround = false;
        f.takeDamage(amount, owner, { weapon: weaponId, point: c.clone(), dir: dir.clone(), knock: 0, splash: true });
      } else {
        f.takeDamage(amount, owner, { weapon: weaponId, point: c.clone(), dir: dir.clone(), knock: k, splash: true, airborne: !f.onGround });
      }
      if (f.grapple.state === 2 && !self) f.releaseGrapple(false);
    }
    // chain reactions
    if (game.pickups) {
      for (const b of game.pickups.barrels) {
        if (!b.alive) continue;
        const d = b.pos.distanceTo(pos);
        if (d < radius + 0.8) this.pending.push({ t: rand(0.1, 0.22), barrel: b, owner });
      }
      // physics push for loose props (pickups bob)
      game.pickups.blast(pos, radius);
    }
  }

  update(dt) {
    this.updateProjectiles(dt);
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const e = this.pending[i];
      e.t -= dt;
      if (e.t <= 0) {
        this.pending.splice(i, 1);
        if (e.barrel.alive) this.game.pickups.explodeBarrel(e.barrel, e.owner);
      }
    }
  }

  clear() {
    for (let i = this.projectiles.length - 1; i >= 0; i--) this.removeProjectile(i);
    this.pending.length = 0;
  }
}
