// Level builder: authoring API for maps & props. Collects geometry into material batches
// (merged into few draw calls, chunked spatially for culling), creates colliders, and records
// gameplay metadata (zones, grapple anchors, spawns, pickups).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeo } from './materials.js';

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);

function normalizeGeometry(g) {
  // keep only position/normal/uv, ensure indexed
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  }
  if (!g.index) {
    const n = g.getAttribute('position').count;
    const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.morphAttributes = {};
  return g;
}

export class Builder {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.batches = new Map();
    this.stack = [new THREE.Matrix4()];
    this.zones = [];
    this.anchors = [];
    this.spawns = [];
    this.pickups = [];
    this.barrels = [];
    this.navPoints = [];
    this.dynamic = new THREE.Group();
    this.dynamic.name = 'dynamic';
    scene.add(this.dynamic);
    this.meshes = [];
    this.chunk = 160;
    this.animated = [];
  }

  get M() {
    return this.stack[this.stack.length - 1];
  }

  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(1, 1, 1));
    this.stack.push(this.M.clone().multiply(_m));
    return this;
  }

  pop() {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  // transform local point to world
  wp(x, y, z) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.M);
  }

  worldQuat(local = null) {
    const q = new THREE.Quaternion();
    this.M.decompose(_p, q, _s);
    if (local) q.multiply(local);
    return q;
  }

  /** Add an arbitrary geometry (ownership taken). opts: shadow, receive */
  geo(geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, opts = {}) {
    _m2.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
    _m.multiplyMatrices(this.M, _m2);
    const g = geometry.index || geometry.attributes.position.count < 60000 ? geometry : geometry;
    g.applyMatrix4(_m);
    normalizeGeometry(g);
    const shadow = opts.shadow !== false;
    const key = material.uuid + (shadow ? '|s' : '|n');
    let b = this.batches.get(key);
    if (!b) {
      b = { material, shadow, receive: opts.receive !== false, chunks: new Map() };
      this.batches.set(key, b);
    }
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(_p);
    const ck = opts.nochunk ? 'all' : `${Math.floor(c.x / this.chunk)},${Math.floor(c.z / this.chunk)}`;
    let arr = b.chunks.get(ck);
    if (!arr) b.chunks.set(ck, (arr = []));
    arr.push(g);
    return g;
  }

  /** Axis-aligned (in local frame) box with metre-scaled UVs and an optional collider */
  box(x, y, z, w, h, d, mat, opts = {}) {
    const ry = opts.ry || 0;
    const rx = opts.rx || 0;
    const rz = opts.rz || 0;
    if (opts.visible !== false) this.geo(boxGeo(w, h, d, mat, opts.uvOffset), mat, x, y, z, rx, ry, rz, 1, 1, 1, opts);
    if (opts.collide !== false) {
      const lq = new THREE.Quaternion().setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
      const c = this.world.addBox(this.wp(x, y, z), new THREE.Vector3(w, h, d), this.worldQuat(lq), {
        surface: opts.surface || (mat && mat.userData.surface) || 'concrete',
        grapple: opts.grapple !== false,
      });
      if (opts.onCollider) opts.onCollider(c);
    }
    return this;
  }

  colBox(x, y, z, w, h, d, opts = {}) {
    return this.box(x, y, z, w, h, d, null, { ...opts, visible: false });
  }

  /** Cylinder along local Y (or rotated with rx/rz) */
  cyl(x, y, z, r, h, mat, opts = {}) {
    const seg = opts.seg || 16;
    const g = new THREE.CylinderGeometry(opts.rTop ?? r, opts.rBot ?? r, h, seg, opts.hseg || 1, !!opts.open);
    const tile = mat.userData.tile || [1, 1];
    const circ = 2 * Math.PI * r;
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (circ / tile[0]), uv.getY(i) * (h / tile[1]));
    const rx = opts.rx || 0;
    const ry = opts.ry || 0;
    const rz = opts.rz || 0;
    if (opts.visible !== false) this.geo(g, mat, x, y, z, rx, ry, rz, 1, 1, 1, opts);
    if (opts.collide) {
      const lq = new THREE.Quaternion().setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
      this.world.addCylinder(this.wp(x, y, z), Math.max(opts.rTop ?? r, opts.rBot ?? r), h, this.worldQuat(lq), {
        surface: opts.surface || 'metal',
        grapple: opts.grapple !== false,
      });
    }
    return this;
  }

  sphere(x, y, z, r, mat, opts = {}) {
    const g = new THREE.SphereGeometry(r, opts.seg || 16, opts.hseg || 12, 0, Math.PI * 2, 0, opts.thetaLen || Math.PI);
    this.geo(g, mat, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0, opts.sx || 1, opts.sy || 1, opts.sz || 1, opts);
    if (opts.collide) this.world.addSphere(this.wp(x, y, z), r * Math.max(opts.sx || 1, opts.sy || 1, opts.sz || 1), { surface: opts.surface || 'concrete' });
    return this;
  }

  torus(x, y, z, R, r, mat, opts = {}) {
    const g = new THREE.TorusGeometry(R, r, opts.rseg || 8, opts.tseg || 24, opts.arc || Math.PI * 2);
    this.geo(g, mat, x, y, z, opts.rx ?? Math.PI / 2, opts.ry || 0, opts.rz || 0, 1, 1, 1, opts);
    return this;
  }

  /** Strut between two local points: square (box) or round (cylinder) */
  beam(a, b, t, mat, opts = {}) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) return this;
    dir.normalize();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(_up, dir);
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    let g;
    if (opts.round) {
      g = new THREE.CylinderGeometry(t, t, len, opts.seg || 8, 1, false);
    } else {
      g = boxGeo(t, len, opts.depth || t, mat, [0, 0]);
    }
    this.geo(g, mat, mid.x, mid.y, mid.z, e.x, e.y, e.z, 1, 1, 1, opts);
    if (opts.collide) {
      this.world.addBox(this.wp(mid.x, mid.y, mid.z), new THREE.Vector3(Math.max(t, 0.25) * 2, len, Math.max(opts.depth || t, 0.25) * 2), this.worldQuat(q), {
        surface: opts.surface || 'metal',
        grapple: true,
      });
    }
    return this;
  }

  lathe(points, x, y, z, mat, opts = {}) {
    const g = new THREE.LatheGeometry(points.map((p) => new THREE.Vector2(p[0], p[1])), opts.seg || 24);
    this.geo(g, mat, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0, opts.sx || 1, opts.sy || 1, opts.sz || 1, opts);
    return this;
  }

  // ---------- gameplay metadata (all in world space) ----------
  zone(x0, z0, x1, z1, y, opts = {}) {
    const a = this.wp(x0, y, z0);
    const b = this.wp(x1, y, z1);
    const z = {
      min: new THREE.Vector2(Math.min(a.x, b.x), Math.min(a.z, b.z)),
      max: new THREE.Vector2(Math.max(a.x, b.x), Math.max(a.z, b.z)),
      y: a.y,
      id: this.zones.length,
      name: opts.name || '',
    };
    this.zones.push(z);
    return z;
  }

  anchor(x, y, z) {
    this.anchors.push(this.wp(x, y, z));
    return this;
  }

  spawn(x, y, z, yaw = 0) {
    this.spawns.push({ pos: this.wp(x, y, z), yaw });
    return this;
  }

  pickup(type, x, y, z) {
    this.pickups.push({ type, pos: this.wp(x, y, z) });
    return this;
  }

  barrel(x, y, z) {
    this.barrels.push(this.wp(x, y, z));
    return this;
  }

  nav(x, y, z) {
    this.navPoints.push(this.wp(x, y, z));
    return this;
  }

  /** Add a non-merged object (animated / dynamic) */
  add(obj) {
    obj.applyMatrix4(this.M);
    this.dynamic.add(obj);
    return obj;
  }

  build() {
    for (const b of this.batches.values()) {
      for (const [ck, list] of b.chunks) {
        // merge in groups to keep index sizes sane
        let group = [];
        let verts = 0;
        const flush = () => {
          if (!group.length) return;
          const merged = mergeGeometries(group, false);
          if (merged) {
            merged.computeBoundingSphere();
            merged.computeBoundingBox();
            const mesh = new THREE.Mesh(merged, b.material);
            mesh.castShadow = b.shadow;
            mesh.receiveShadow = b.receive;
            mesh.matrixAutoUpdate = false;
            mesh.updateMatrix();
            this.scene.add(mesh);
            this.meshes.push(mesh);
          }
          for (const g of group) g.dispose();
          group = [];
          verts = 0;
        };
        for (const g of list) {
          const n = g.getAttribute('position').count;
          if (verts + n > 400000) flush();
          group.push(g);
          verts += n;
        }
        flush();
      }
    }
    this.batches.clear();
    this.world.build();
  }

  dispose() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.meshes.length = 0;
    this.scene.remove(this.dynamic);
    this.dynamic.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
