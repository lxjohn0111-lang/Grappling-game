// Pickups: weapon pedestals, jelly hearts (health), shields (armor), power-ups, dropped weapons
// and explosive barrels (with chain reactions).
import * as THREE from 'three';
import { rand, pick, clamp } from '../engine/util.js';
import { MAT } from './materials.js';
import { WEAPONS, PICKUP_WEAPONS, buildWeaponModel } from './weapons.js';
import { mergeStatic } from './character.js';
import { labelTexture } from '../engine/textures.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
export const RARITY_COLORS = [0xe8eef5, 0x3dffa8, 0xb26bff, 0xffc93a];
const RESPAWN = { weapon: 16, health: 14, armor: 24, damage: 45, haste: 40 };

function heartShape(s = 1) {
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.5 * s);
  sh.bezierCurveTo(0.12 * s, -0.38 * s, 0.55 * s, -0.12 * s, 0.55 * s, 0.17 * s);
  sh.bezierCurveTo(0.55 * s, 0.42 * s, 0.34 * s, 0.55 * s, 0.2 * s, 0.55 * s);
  sh.bezierCurveTo(0.08 * s, 0.55 * s, 0.02 * s, 0.47 * s, 0, 0.38 * s);
  sh.bezierCurveTo(-0.02 * s, 0.47 * s, -0.08 * s, 0.55 * s, -0.2 * s, 0.55 * s);
  sh.bezierCurveTo(-0.34 * s, 0.55 * s, -0.55 * s, 0.42 * s, -0.55 * s, 0.17 * s);
  sh.bezierCurveTo(-0.55 * s, -0.12 * s, -0.12 * s, -0.38 * s, 0, -0.5 * s);
  return sh;
}

function shieldShape(s = 1) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0.55 * s);
  sh.bezierCurveTo(0.2 * s, 0.45 * s, 0.38 * s, 0.45 * s, 0.48 * s, 0.48 * s);
  sh.bezierCurveTo(0.5 * s, 0.05 * s, 0.4 * s, -0.3 * s, 0, -0.55 * s);
  sh.bezierCurveTo(-0.4 * s, -0.3 * s, -0.5 * s, 0.05 * s, -0.48 * s, 0.48 * s);
  sh.bezierCurveTo(-0.38 * s, 0.45 * s, -0.2 * s, 0.45 * s, 0, 0.55 * s);
  return sh;
}

function boltShape(s = 1) {
  const sh = new THREE.Shape();
  const pts = [[0.12, 0.6], [-0.3, 0.02], [-0.04, 0.02], [-0.16, -0.6], [0.3, 0.06], [0.04, 0.06], [0.12, 0.6]];
  sh.moveTo(pts[0][0] * s, pts[0][1] * s);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0] * s, pts[i][1] * s);
  return sh;
}

function extrude(shape, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 24 });
  g.center();
  return g;
}

function jellyMat(color, emissive = 0) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    sheen: 0.6,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5),
    emissive: new THREE.Color(color),
    emissiveIntensity: emissive,
    envMapIntensity: 1.5,
    iridescence: 0.25,
  });
}

export class Pickups {
  constructor(game) {
    this.game = game;
    this.items = [];
    this.dropped = [];
    this.barrels = [];
    this.group = new THREE.Group();
    this.group.name = 'pickups';
    game.scene.add(this.group);
    this.forceWeapon = null;
    this.models = {};
    this.time = 0;
    this.buildTemplates();
  }

  // ---------- templates ----------
  buildTemplates() {
    // pad base used under every pickup
    const pad = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.LatheGeometry(
        [[0, 0], [0.95, 0], [1.0, 0.05], [1.0, 0.14], [0.92, 0.2], [0.75, 0.22], [0.7, 0.26], [0, 0.26]].map((p) => new THREE.Vector2(p[0], p[1])),
        40
      ),
      MAT.metalDark || MAT.steel
    );
    base.castShadow = true;
    base.receiveShadow = true;
    pad.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.69, 0.69, 0.02, 40), MAT.carbon || MAT.blackMetal);
    top.position.y = 0.265;
    top.receiveShadow = true;
    pad.add(top);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8), MAT.metalDark || MAT.steel);
      bolt.position.set(Math.cos(a) * 0.86, 0.21, Math.sin(a) * 0.86);
      pad.add(bolt);
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.02), MAT.carbon || MAT.blackMetal);
      vent.position.set(Math.cos(a + 0.4) * 0.995, 0.09, Math.sin(a + 0.4) * 0.995);
      vent.rotation.y = -(a + 0.4) + Math.PI / 2;
      pad.add(vent);
    }
    mergeStatic(pad);
    this.padTemplate = pad;
    this.ringGeo = new THREE.TorusGeometry(0.72, 0.035, 10, 48);
    this.ringGeo.rotateX(Math.PI / 2);
    this.beamGeo = new THREE.CylinderGeometry(0.55, 0.7, 2.2, 32, 1, true);
    this.beamGeo.translate(0, 1.1, 0);
    const beamTex = (() => {
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.25)');
      g.addColorStop(1, 'rgba(255,255,255,0.9)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    this.beamTex = beamTex;

    // pickup icons
    const heart = new THREE.Mesh(extrude(heartShape(0.9), 0.18, 0.09), jellyMat(0xff2d55, 0.25));
    const plus = new THREE.Group();
    const pm = jellyMat(0xffffff, 0.4);
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.06), pm);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.06), pm);
    plus.add(p1, p2);
    plus.position.set(0, 0.04, 0.17);
    heart.add(plus);
    this.models.health = heart;

    const shield = new THREE.Group();
    const sh = new THREE.Mesh(extrude(shieldShape(0.95), 0.14, 0.07), jellyMat(0x2f8cff, 0.2));
    shield.add(sh);
    const rim = new THREE.Mesh(extrude(shieldShape(1.08), 0.06, 0.03), MAT.chrome);
    rim.position.z = -0.04;
    shield.add(rim);
    const star = new THREE.Mesh(extrude(boltShape(0.45), 0.06, 0.02), MAT.gold);
    star.position.z = 0.14;
    shield.add(star);
    this.models.armor = shield;

    const dmg = new THREE.Group();
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 3), jellyMat(0xff2a1a, 0.6));
    dmg.add(core);
    const spikeGeo = new THREE.ConeGeometry(0.07, 0.3, 10);
    spikeGeo.translate(0, 0.42, 0);
    const spikeMat = MAT.blackMetal;
    const ico = new THREE.IcosahedronGeometry(1, 0);
    const pos = ico.getAttribute('position');
    const seen = new Set();
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).normalize();
      const k = _v.toArray().map((x) => x.toFixed(2)).join();
      if (seen.has(k)) continue;
      seen.add(k);
      const s = new THREE.Mesh(spikeGeo, spikeMat);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v);
      dmg.add(s);
    }
    const x2 = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: labelTexture('x2', { w: 128, h: 64, bg: 'rgba(0,0,0,0)', fg: '#ffffff', font: 'bold 54px sans-serif', border: null }), transparent: true, depthWrite: false }));
    x2.position.set(0, 0, 0.36);
    dmg.add(x2);
    this.models.damage = dmg;

    const haste = new THREE.Group();
    const bolt = new THREE.Mesh(extrude(boltShape(1.0), 0.16, 0.06), jellyMat(0xffd21a, 0.6));
    haste.add(bolt);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 10, 40), MAT.chrome);
    haste.add(ring);
    this.models.haste = haste;
  }

  makePad(color) {
    const pad = this.padTemplate.clone();
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color(color), emissiveIntensity: 4, roughness: 0.4 });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.y = 0.24;
    pad.add(ring);
    const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5), map: this.beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.55 });
    const beam = new THREE.Mesh(this.beamGeo, beamMat);
    beam.position.y = 0.26;
    beam.renderOrder = 5;
    pad.add(beam);
    pad.userData.ring = ringMat;
    pad.userData.beam = beamMat;
    return pad;
  }

  // ---------- setup from map metadata ----------
  setup(list, barrels) {
    this.clear();
    for (const p of list) {
      const [type, arg] = p.type.split(':');
      const item = { type, arg, pos: p.pos.clone(), active: true, respawnT: 0, model: null, phase: Math.random() * 10, weapon: null };
      const color = type === 'weapon' ? 0xffffff : type === 'health' ? 0xff3355 : type === 'armor' ? 0x3a90ff : type === 'damage' ? 0xff3a1a : 0xffd21a;
      item.pad = this.makePad(color);
      item.pad.position.copy(item.pos);
      this.group.add(item.pad);
      item.holder = new THREE.Group();
      item.holder.position.copy(item.pos).add(_v.set(0, 1.25, 0));
      this.group.add(item.holder);
      this.items.push(item);
      this.activate(item);
    }
    for (const bp of barrels) this.addBarrel(bp);
  }

  // colliders must exist before the physics BVH is built; call before builder.build()
  addBarrel(pos) {
    const b = { pos: pos.clone(), alive: true, health: 40, respawnT: 0, mesh: this.barrelMesh(), hissT: 0, burn: 0 };
    b.mesh.position.copy(pos);
    b.mesh.rotation.y = Math.random() * Math.PI * 2;
    this.group.add(b.mesh);
    b.collider = this.game.world.addCylinder(pos.clone().add(_v.set(0, 0.62, 0)), 0.45, 1.24, null, { surface: 'metal', grapple: true });
    b.collider.userData = { barrel: b };
    this.barrels.push(b);
  }

  barrelMesh() {
    if (!this.barrelTemplate) {
      const g = new THREE.Group();
      const red = MAT.metalRed || MAT.gloss(0xc0201a);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.18, 28, 1, true), red);
      body.position.y = 0.62;
      g.add(body);
      for (const y of [0.05, 0.42, 0.82, 1.19]) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.02, 8, 32), red);
        rib.rotation.x = Math.PI / 2;
        rib.position.y = y + 0.02;
        g.add(rib);
      }
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.02, 28), MAT.metalDark || MAT.steel);
      lid.position.y = 1.2;
      g.add(lid);
      const bottom = lid.clone();
      bottom.position.y = 0.04;
      g.add(bottom);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), MAT.chrome);
      cap.position.set(0.22, 1.22, 0);
      g.add(cap);
      const cap2 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), MAT.chrome);
      cap2.position.set(-0.22, 1.215, 0.05);
      g.add(cap2);
      // hazard label band
      const labelMat = new THREE.MeshStandardMaterial({ map: labelTexture('☢ DANGER ☢', { w: 512, h: 96, bg: '#f2c21a', fg: '#1a1a1a', font: 'bold 52px sans-serif', border: '#1a1a1a' }), roughness: 0.5, metalness: 0.1 });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.423, 0.423, 0.26, 28, 1, true), labelMat);
      band.position.y = 0.62;
      g.add(band);
      g.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      mergeStatic(g);
      this.barrelTemplate = g;
    }
    return this.barrelTemplate.clone();
  }

  chooseWeapon(item) {
    if (this.forceWeapon) return this.forceWeapon;
    if (item.arg && WEAPONS[item.arg]) return item.arg;
    // weighted by rarity: common more often
    const weights = PICKUP_WEAPONS.map((id) => [4, 4, 2.2, 1.2][WEAPONS[id].rarity] || 1);
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < PICKUP_WEAPONS.length; i++) {
      r -= weights[i];
      if (r <= 0) return PICKUP_WEAPONS[i];
    }
    return pick(PICKUP_WEAPONS);
  }

  activate(item) {
    item.active = true;
    while (item.holder.children.length) item.holder.remove(item.holder.children[0]);
    let model;
    let color;
    if (item.type === 'weapon') {
      item.weapon = this.chooseWeapon(item);
      model = buildWeaponModel(item.weapon);
      mergeStatic(model); // display-only: collapse moving parts into one mesh per material
      model.scale.setScalar(2.1);
      // center the gun over the pad
      const box = new THREE.Box3().setFromObject(model);
      const c = box.getCenter(_v);
      model.position.set(-c.x, -c.y, -c.z);
      const wrap = new THREE.Group();
      wrap.add(model);
      model = wrap;
      color = RARITY_COLORS[WEAPONS[item.weapon].rarity];
    } else {
      model = this.models[item.type].clone();
      model.scale.setScalar(item.type === 'health' ? 1.0 : 0.95);
      color = item.type === 'health' ? 0xff3355 : item.type === 'armor' ? 0x3a90ff : item.type === 'damage' ? 0xff3a1a : 0xffd21a;
    }
    model.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    item.model = model;
    item.holder.add(model);
    item.holder.visible = true;
    item.color = color;
    item.pad.userData.ring.emissive.set(color);
    item.pad.userData.beam.color.set(color).multiplyScalar(1.4);
    item.pop = 1;
    if (this.game.effects && this.time > 1) this.game.effects.pickupFx(item.holder.position, color);
  }

  // ---------- dropped weapons ----------
  drop(id, pos, ammo, reserve) {
    if (id === 'pistol') return;
    const model = buildWeaponModel(id);
    model.scale.setScalar(1.6);
    model.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    const g = new THREE.Group();
    g.add(model);
    g.position.copy(pos).add(_v.set(0, 1, 0));
    this.group.add(g);
    this.dropped.push({ id, ammo, reserve, mesh: g, vel: new THREE.Vector3(rand(-2, 2), 5, rand(-2, 2)), life: 18, rest: false, spin: rand(-6, 6) });
  }

  // ---------- barrels ----------
  raycastBarrels(o, d, maxT) {
    let best = maxT;
    let hit = null;
    for (const b of this.barrels) {
      if (!b.alive) continue;
      // ray vs vertical cylinder (infinite) then clamp height
      const ox = o.x - b.pos.x;
      const oz = o.z - b.pos.z;
      const a = d.x * d.x + d.z * d.z;
      if (a < 1e-6) continue;
      const bb = ox * d.x + oz * d.z;
      const c = ox * ox + oz * oz - 0.45 * 0.45;
      const disc = bb * bb - a * c;
      if (disc < 0) continue;
      const t = (-bb - Math.sqrt(disc)) / a;
      if (t < 0 || t > best) continue;
      const y = o.y + d.y * t - b.pos.y;
      if (y < 0 || y > 1.25) continue;
      best = t;
      hit = b;
    }
    return hit ? { t: best, barrel: hit } : null;
  }

  damageBarrel(b, dmg, attacker, dir) {
    if (!b.alive) return;
    b.health -= dmg;
    b.lastAttacker = attacker;
    b.mesh.position.addScaledVector(_v.copy(dir).setY(0), 0.02);
    const p = b.pos.clone().add(_v.set(0, 0.7, 0));
    this.game.effects.impact(p.addScaledVector(dir, -0.45), dir.clone().negate(), 'metal', { small: true });
    if (b.health <= 0) {
      // short fuse for drama when not killed by an explosion
      if (!b.fuse) {
        b.fuse = 0.18;
        this.game.sfx('charge', b.pos, 0.5, 0, 2);
      }
    } else if (b.health < 25 && b.burn <= 0) {
      b.burn = 4; // starts leaking flames, then explodes
    }
  }

  explodeBarrel(b, owner = null) {
    if (!b.alive) return;
    b.alive = false;
    b.fuse = 0;
    b.burn = 0;
    b.mesh.visible = false;
    b.collider.enabled = false;
    b.respawnT = 22;
    const center = b.pos.clone().add(_v.set(0, 0.7, 0));
    const killer = owner || b.lastAttacker || null;
    this.game.combat.explode(center, 6, 115, 24, killer, 'barrel', 1, null);
    const fx = this.game.effects;
    // barrel shrapnel
    for (let i = 0; i < 6; i++) fx.metalBits.spawn(center.clone(), new THREE.Vector3(rand(-1, 1), rand(0.6, 1.6), rand(-1, 1)).multiplyScalar(rand(6, 13)), { scale: rand(0.8, 1.6), spin: 18, life: 6 });
    // the lid flies sky high
    fx.metalBits.spawn(center.clone().add(_v.set(0, 0.6, 0)), new THREE.Vector3(rand(-2, 2), 22, rand(-2, 2)), { scale: 3, spin: 10, life: 8 });
  }

  blast(pos, radius) {
    for (const d of this.dropped) {
      const dist = d.mesh.position.distanceTo(pos);
      if (dist < radius * 1.5) {
        _v.subVectors(d.mesh.position, pos).normalize();
        d.vel.addScaledVector(_v, 12 * (1 - dist / (radius * 1.5))).add(_v2.set(0, 6, 0));
        d.rest = false;
      }
    }
  }

  // ---------- per frame ----------
  update(dt) {
    this.time += dt;
    const t = this.time;
    const game = this.game;
    for (const it of this.items) {
      if (!it.active) {
        it.respawnT -= dt;
        const k = clamp(1 - it.respawnT / RESPAWN[it.type], 0, 1);
        it.pad.userData.ring.emissiveIntensity = 0.3 + k * 1.2 + (it.respawnT < 2 ? Math.sin(t * 20) * 0.8 + 0.8 : 0);
        it.pad.userData.beam.opacity = 0.05;
        if (it.respawnT <= 0) this.activate(it);
        continue;
      }
      it.pop = Math.max(0, (it.pop || 0) - dt * 3);
      const s = 1 + Math.sin(it.pop * Math.PI) * 0.4;
      it.holder.position.y = it.pos.y + 1.25 + Math.sin(t * 2.2 + it.phase) * 0.12;
      it.holder.rotation.y = t * 1.6 + it.phase;
      if (it.type === 'weapon') it.holder.rotation.z = Math.sin(t * 1.3 + it.phase) * 0.08;
      it.holder.scale.setScalar(s);
      it.pad.userData.ring.emissiveIntensity = 3 + Math.sin(t * 4 + it.phase) * 1.2;
      it.pad.userData.beam.opacity = 0.4 + Math.sin(t * 3 + it.phase) * 0.12;
      // sparkles
      if (Math.random() < dt * 8) {
        const a = Math.random() * Math.PI * 2;
        const c = new THREE.Color(it.color);
        game.effects.glows.spawn({ pos: _v.set(it.pos.x + Math.cos(a) * 0.6, it.pos.y + 0.3, it.pos.z + Math.sin(a) * 0.6), vel: _v2.set(0, rand(0.8, 1.6), 0), life: rand(0.8, 1.4), size: 0.06, color: [c.r * 3, c.g * 3, c.b * 3] });
      }
      // collection
      for (const f of game.fighters) {
        if (!f.alive) continue;
        const dx = f.pos.x - it.pos.x;
        const dz = f.pos.z - it.pos.z;
        const dy = f.pos.y - it.pos.y;
        if (dx * dx + dz * dz > 1.5 * 1.5 || dy < -1.2 || dy > 2.4) continue;
        if (this.tryCollect(f, it)) break;
      }
    }
    // dropped weapons
    for (let i = this.dropped.length - 1; i >= 0; i--) {
      const d = this.dropped[i];
      d.life -= dt;
      const m = d.mesh;
      if (!d.rest) {
        d.vel.y -= 22 * dt;
        const sp = d.vel.length();
        if (sp > 1e-4) {
          _v.copy(d.vel).multiplyScalar(1 / sp);
          const h = game.world.raycast(m.position, _v, sp * dt + 0.25);
          if (h) {
            m.position.copy(h.point).addScaledVector(h.normal, 0.25);
            const vn = d.vel.dot(h.normal);
            d.vel.addScaledVector(h.normal, -1.3 * vn).multiplyScalar(0.5);
            if (h.normal.y > 0.6 && d.vel.lengthSq() < 1) d.rest = true;
          } else m.position.addScaledVector(d.vel, dt);
        }
      } else {
        m.position.y += Math.sin(t * 3 + i) * 0.002;
      }
      m.rotation.y += d.spin * dt * (d.rest ? 0.2 : 1);
      if (d.life < 3) m.visible = Math.sin(d.life * 20) > -0.3;
      if (m.position.y < game.map.killY || d.life <= 0) {
        this.group.remove(m);
        this.dropped.splice(i, 1);
        continue;
      }
      for (const f of game.fighters) {
        if (!f.alive) continue;
        if (f.pos.distanceToSquared(m.position) > 2.2) continue;
        const cur = f.weapons[1];
        if (cur && cur.id !== d.id && !f.isPlayer) continue; // bots don't swap for drops
        f.giveWeapon(d.id, d.ammo, d.reserve);
        game.sfx('pickup', m.position, 0.9);
        game.effects.pickupFx(m.position, RARITY_COLORS[WEAPONS[d.id].rarity]);
        if (f.isPlayer) game.hud.toast(`${WEAPONS[d.id].name}`, '#ffffff');
        this.group.remove(m);
        this.dropped.splice(i, 1);
        break;
      }
    }
    // barrels
    for (const b of this.barrels) {
      if (!b.alive) {
        b.respawnT -= dt;
        if (b.respawnT <= 0) {
          // don't respawn inside someone
          let blocked = false;
          for (const f of game.fighters) if (f.alive && f.pos.distanceToSquared(b.pos) < 1.5) blocked = true;
          if (!blocked) {
            b.alive = true;
            b.health = 40;
            b.mesh.visible = true;
            b.mesh.position.copy(b.pos);
            b.mesh.scale.setScalar(0.01);
            b.collider.enabled = true;
            game.effects.puff(b.pos, 0xff4422, 10);
          }
        }
        continue;
      }
      b.mesh.scale.lerp(_v.set(1, 1, 1), 1 - Math.exp(-dt * 10));
      b.mesh.position.lerp(b.pos, 1 - Math.exp(-dt * 6));
      if (b.fuse > 0) {
        b.fuse -= dt;
        b.mesh.scale.setScalar(1 + Math.sin(t * 60) * 0.06);
        if (b.fuse <= 0) this.explodeBarrel(b, b.lastAttacker);
        continue;
      }
      if (b.burn > 0) {
        b.burn -= dt;
        const top = _v.copy(b.pos).add(_v2.set(0, 1.25, 0));
        game.effects.sparks.spawn({ pos: top, vel: _v2.set(rand(-0.5, 0.5), rand(3, 5), rand(-0.5, 0.5)), life: rand(0.2, 0.4), size: 0.25, size1: 0.05, color: [6, 2.5, 0.6], drag: 1 });
        if (Math.random() < 0.3) game.effects.smoke.spawn({ pos: top, vel: _v2.set(0, 2, 0), life: 1.5, size: 0.2, size1: 0.9, color: [0.2, 0.2, 0.2], alpha: 0.4, drag: 1 });
        if (Math.random() < 0.2) game.effects.lights.flash(top, 0xff7a20, 10, 5, 0.1);
        b.hissT -= dt;
        if (b.hissT <= 0) {
          b.hissT = 0.5;
          game.sfx('charge', b.pos, 0.25, 0, 0.6);
        }
        if (b.burn <= 0) this.explodeBarrel(b, b.lastAttacker);
      }
    }
  }

  tryCollect(f, it) {
    const game = this.game;
    switch (it.type) {
      case 'health':
        if (f.health >= 100) return false;
        f.health = Math.min(100, f.health + 50);
        game.sfx('health', it.pos, 0.9);
        if (f.isPlayer) game.hud.toast('+50 HEALTH', '#ff5a7a');
        break;
      case 'armor':
        if (f.armor >= 100) return false;
        f.armor = Math.min(100, f.armor + 50);
        game.sfx('armor', it.pos, 0.9);
        if (f.isPlayer) game.hud.toast('+50 ARMOR', '#5aa8ff');
        break;
      case 'damage':
        f.powerups.damage = 15;
        game.sfx('powerup', it.pos, 1);
        if (f.isPlayer) game.hud.toast('DOUBLE DAMAGE!', '#ff4a2a', true);
        break;
      case 'haste':
        f.powerups.haste = 15;
        game.sfx('powerup', it.pos, 1, 0, 1.3);
        if (f.isPlayer) game.hud.toast('HASTE!', '#ffd21a', true);
        break;
      case 'weapon': {
        const res = f.giveWeapon(it.weapon);
        game.sfx('pickup', it.pos, 0.9);
        game.sfx('rack', it.pos, 0.6, 0.1);
        if (f.isPlayer && res === 'weapon') game.hud.toast(WEAPONS[it.weapon].name.toUpperCase(), '#' + new THREE.Color(RARITY_COLORS[WEAPONS[it.weapon].rarity]).getHexString());
        break;
      }
    }
    it.active = false;
    it.respawnT = RESPAWN[it.type];
    it.holder.visible = false;
    game.effects.pickupFx(it.holder.position, it.color);
    if (f.isPlayer && game.player) game.player.onPickup(it.type);
    return true;
  }

  // closest available pickup of a type (used by bots)
  nearest(pos, filter) {
    let best = null;
    let bd = Infinity;
    for (const it of this.items) {
      if (!it.active || (filter && !filter(it))) continue;
      const d = it.pos.distanceToSquared(pos);
      if (d < bd) {
        bd = d;
        best = it;
      }
    }
    return best;
  }

  clear() {
    for (const it of this.items) {
      this.group.remove(it.pad);
      this.group.remove(it.holder);
    }
    for (const d of this.dropped) this.group.remove(d.mesh);
    for (const b of this.barrels) this.group.remove(b.mesh);
    this.items.length = 0;
    this.dropped.length = 0;
    this.barrels.length = 0;
  }

  resetForMatch() {
    for (const d of this.dropped) this.group.remove(d.mesh);
    this.dropped.length = 0;
    for (const it of this.items) this.activate(it);
    for (const b of this.barrels) {
      b.alive = true;
      b.health = 40;
      b.fuse = 0;
      b.burn = 0;
      b.mesh.visible = true;
      b.collider.enabled = true;
    }
  }
}
