// Static collision world: oriented boxes, spheres and oriented cylinders in a BVH.
// Supports sphere push-out (character controller), ray casts (bullets / grapple) and AABB queries.
import * as THREE from 'three';

const EPS = 1e-6;
let nextId = 1;

export const SURF = {
  CONCRETE: 'concrete',
  METAL: 'metal',
  WOOD: 'wood',
  GLASS: 'glass',
  STONE: 'stone',
  GRASS: 'grass',
  WATER: 'water',
  JELLY: 'jelly',
};

class ColliderBase {
  constructor() {
    this.id = nextId++;
    this.enabled = true;
    this.surface = SURF.CONCRETE;
    this.grapple = true;
    this.min = new THREE.Vector3();
    this.max = new THREE.Vector3();
    this.userData = null;
  }
}

export class BoxCollider extends ColliderBase {
  constructor(center, half, quat = null) {
    super();
    this.type = 0;
    this.c = center.clone();
    this.h = half.clone();
    this.ax = new THREE.Vector3(1, 0, 0);
    this.ay = new THREE.Vector3(0, 1, 0);
    this.az = new THREE.Vector3(0, 0, 1);
    if (quat) {
      this.ax.applyQuaternion(quat);
      this.ay.applyQuaternion(quat);
      this.az.applyQuaternion(quat);
    }
    this.computeAABB();
  }
  computeAABB() {
    const ex = Math.abs(this.ax.x) * this.h.x + Math.abs(this.ay.x) * this.h.y + Math.abs(this.az.x) * this.h.z;
    const ey = Math.abs(this.ax.y) * this.h.x + Math.abs(this.ay.y) * this.h.y + Math.abs(this.az.y) * this.h.z;
    const ez = Math.abs(this.ax.z) * this.h.x + Math.abs(this.ay.z) * this.h.y + Math.abs(this.az.z) * this.h.z;
    this.min.set(this.c.x - ex, this.c.y - ey, this.c.z - ez);
    this.max.set(this.c.x + ex, this.c.y + ey, this.c.z + ez);
  }
}

export class SphereCollider extends ColliderBase {
  constructor(center, radius) {
    super();
    this.type = 1;
    this.c = center.clone();
    this.r = radius;
    this.min.set(center.x - radius, center.y - radius, center.z - radius);
    this.max.set(center.x + radius, center.y + radius, center.z + radius);
  }
}

export class CylinderCollider extends ColliderBase {
  // axis = local Y rotated by quat
  constructor(center, radius, halfHeight, quat = null) {
    super();
    this.type = 2;
    this.c = center.clone();
    this.r = radius;
    this.hh = halfHeight;
    this.ax = new THREE.Vector3(1, 0, 0);
    this.ay = new THREE.Vector3(0, 1, 0);
    this.az = new THREE.Vector3(0, 0, 1);
    if (quat) {
      this.ax.applyQuaternion(quat);
      this.ay.applyQuaternion(quat);
      this.az.applyQuaternion(quat);
    }
    const ex = Math.abs(this.ay.x) * this.hh + Math.sqrt(Math.max(0, 1 - this.ay.x * this.ay.x)) * this.r;
    const ey = Math.abs(this.ay.y) * this.hh + Math.sqrt(Math.max(0, 1 - this.ay.y * this.ay.y)) * this.r;
    const ez = Math.abs(this.ay.z) * this.hh + Math.sqrt(Math.max(0, 1 - this.ay.z * this.ay.z)) * this.r;
    this.min.set(center.x - ex, center.y - ey, center.z - ez);
    this.max.set(center.x + ex, center.y + ey, center.z + ez);
  }
}

// ---------- BVH ----------
class Node {
  constructor() {
    this.min = new THREE.Vector3(Infinity, Infinity, Infinity);
    this.max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    this.left = null;
    this.right = null;
    this.items = null;
  }
}

function buildNode(items, depth) {
  const n = new Node();
  for (const it of items) {
    n.min.min(it.min);
    n.max.max(it.max);
  }
  if (items.length <= 4 || depth > 24) {
    n.items = items;
    return n;
  }
  const ext = new THREE.Vector3().subVectors(n.max, n.min);
  const axis = ext.x > ext.y && ext.x > ext.z ? 'x' : ext.y > ext.z ? 'y' : 'z';
  items.sort((a, b) => a.min[axis] + a.max[axis] - (b.min[axis] + b.max[axis]));
  const mid = items.length >> 1;
  n.left = buildNode(items.slice(0, mid), depth + 1);
  n.right = buildNode(items.slice(mid), depth + 1);
  return n;
}

const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _o = new THREE.Vector3();
const _q = new THREE.Vector3();
const _n = new THREE.Vector3();
const _los = new THREE.Vector3();

export class PhysicsWorld {
  constructor() {
    this.colliders = [];
    this.root = null;
    this._stack = [];
    this._result = [];
  }

  add(c) {
    this.colliders.push(c);
    return c;
  }

  addBox(center, size, quat = null, opts = {}) {
    const c = new BoxCollider(center, new THREE.Vector3(size.x / 2, size.y / 2, size.z / 2), quat);
    Object.assign(c, opts);
    return this.add(c);
  }

  addSphere(center, r, opts = {}) {
    const c = new SphereCollider(center, r);
    Object.assign(c, opts);
    return this.add(c);
  }

  addCylinder(center, r, height, quat = null, opts = {}) {
    const c = new CylinderCollider(center, r, height / 2, quat);
    Object.assign(c, opts);
    return this.add(c);
  }

  clear() {
    this.colliders = [];
    this.root = null;
  }

  build() {
    this.root = this.colliders.length ? buildNode(this.colliders.slice(), 0) : null;
  }

  queryAABB(min, max, out) {
    out.length = 0;
    if (!this.root) return out;
    const stack = this._stack;
    stack.length = 0;
    stack.push(this.root);
    while (stack.length) {
      const n = stack.pop();
      if (n.max.x < min.x || n.min.x > max.x || n.max.y < min.y || n.min.y > max.y || n.max.z < min.z || n.min.z > max.z) continue;
      if (n.items) {
        for (const c of n.items) {
          if (!c.enabled) continue;
          if (c.max.x < min.x || c.min.x > max.x || c.max.y < min.y || c.min.y > max.y || c.max.z < min.z || c.min.z > max.z) continue;
          out.push(c);
        }
      } else {
        stack.push(n.left, n.right);
      }
    }
    return out;
  }

  // closest point on collider to p, writes into out; returns true if p is inside
  closestPoint(c, p, out, normalOut) {
    if (c.type === 0) {
      _d.subVectors(p, c.c);
      const lx = _d.dot(c.ax);
      const ly = _d.dot(c.ay);
      const lz = _d.dot(c.az);
      const cx = Math.max(-c.h.x, Math.min(c.h.x, lx));
      const cy = Math.max(-c.h.y, Math.min(c.h.y, ly));
      const cz = Math.max(-c.h.z, Math.min(c.h.z, lz));
      const inside = cx === lx && cy === ly && cz === lz;
      if (inside) {
        // push to nearest face
        const dx = c.h.x - Math.abs(lx);
        const dy = c.h.y - Math.abs(ly);
        const dz = c.h.z - Math.abs(lz);
        if (dx <= dy && dx <= dz) {
          normalOut.copy(c.ax).multiplyScalar(lx < 0 ? -1 : 1);
          out.copy(p).addScaledVector(normalOut, dx);
          return dx;
        } else if (dy <= dz) {
          normalOut.copy(c.ay).multiplyScalar(ly < 0 ? -1 : 1);
          out.copy(p).addScaledVector(normalOut, dy);
          return dy;
        }
        normalOut.copy(c.az).multiplyScalar(lz < 0 ? -1 : 1);
        out.copy(p).addScaledVector(normalOut, dz);
        return dz;
      }
      out.copy(c.c).addScaledVector(c.ax, cx).addScaledVector(c.ay, cy).addScaledVector(c.az, cz);
      return -1;
    } else if (c.type === 1) {
      _d.subVectors(p, c.c);
      const len = _d.length();
      if (len < EPS) {
        normalOut.set(0, 1, 0);
        out.copy(c.c).addScaledVector(normalOut, c.r);
        return c.r;
      }
      normalOut.copy(_d).multiplyScalar(1 / len);
      out.copy(c.c).addScaledVector(normalOut, c.r);
      return len < c.r ? c.r - len : -1;
    } else {
      _d.subVectors(p, c.c);
      const lx = _d.dot(c.ax);
      const ly = _d.dot(c.ay);
      const lz = _d.dot(c.az);
      const rl = Math.sqrt(lx * lx + lz * lz);
      const cy = Math.max(-c.hh, Math.min(c.hh, ly));
      const inside = rl <= c.r && Math.abs(ly) <= c.hh;
      if (inside) {
        const dSide = c.r - rl;
        const dCap = c.hh - Math.abs(ly);
        if (dCap < dSide) {
          normalOut.copy(c.ay).multiplyScalar(ly < 0 ? -1 : 1);
          out.copy(p).addScaledVector(normalOut, dCap);
          return dCap;
        }
        if (rl < EPS) normalOut.copy(c.ax);
        else normalOut.set(0, 0, 0).addScaledVector(c.ax, lx / rl).addScaledVector(c.az, lz / rl);
        out.copy(p).addScaledVector(normalOut, dSide);
        return dSide;
      }
      let px = lx;
      let pz = lz;
      if (rl > c.r) {
        px = (lx / rl) * c.r;
        pz = (lz / rl) * c.r;
      }
      out.copy(c.c).addScaledVector(c.ax, px).addScaledVector(c.ay, cy).addScaledVector(c.az, pz);
      return -1;
    }
  }

  /**
   * Push a sphere out of the world. Modifies pos. Returns info about contacts.
   * info: { hit, ground, groundNormal, maxUpN, lastNormal, surface }
   */
  resolveSphere(pos, r, info, iterations = 3) {
    info.hit = false;
    info.ground = false;
    info.maxUpN = -1;
    info.surface = null;
    if (!this.root) return info;
    const res = this._result;
    _v.set(pos.x - r - 0.1, pos.y - r - 0.1, pos.z - r - 0.1);
    _o.set(pos.x + r + 0.1, pos.y + r + 0.1, pos.z + r + 0.1);
    this.queryAABB(_v, _o, res);
    if (!res.length) return info;
    const list = res.slice();
    for (let it = 0; it < iterations; it++) {
      let any = false;
      for (const c of list) {
        const insideDepth = this.closestPoint(c, pos, _q, _n);
        let depth;
        if (insideDepth >= 0) {
          depth = insideDepth + r;
        } else {
          _d.subVectors(pos, _q);
          const dist = _d.length();
          if (dist >= r || dist < EPS) continue;
          _n.copy(_d).multiplyScalar(1 / dist);
          depth = r - dist;
        }
        pos.addScaledVector(_n, depth + 0.0005);
        any = true;
        info.hit = true;
        if (_n.y > info.maxUpN) {
          info.maxUpN = _n.y;
          if (info.groundNormal) info.groundNormal.copy(_n);
          info.surface = c.surface;
        }
        if (info.normals && info.normals.length < 8) info.normals.push(_n.clone());
      }
      if (!any) break;
    }
    info.ground = info.maxUpN > 0.6;
    return info;
  }

  overlapsSphere(pos, r) {
    _v.set(pos.x - r, pos.y - r, pos.z - r);
    _o.set(pos.x + r, pos.y + r, pos.z + r);
    const res = this.queryAABB(_v, _o, this._result);
    for (const c of res) {
      const inside = this.closestPoint(c, pos, _q, _n);
      if (inside >= 0) return true;
      if (_q.distanceToSquared(pos) < r * r) return true;
    }
    return false;
  }

  // Ray against a single collider; returns t or -1, writes normal
  rayCollider(c, o, d, tMax, nOut) {
    if (c.type === 0) {
      _d.subVectors(o, c.c);
      const ox = _d.dot(c.ax);
      const oy = _d.dot(c.ay);
      const oz = _d.dot(c.az);
      const dx = d.dot(c.ax);
      const dy = d.dot(c.ay);
      const dz = d.dot(c.az);
      let tmin = -Infinity;
      let tmax = Infinity;
      let axis = -1;
      let sgn = 1;
      const slab = (oo, dd, h, ax) => {
        if (Math.abs(dd) < EPS) {
          return !(oo < -h || oo > h);
        }
        let t1 = (-h - oo) / dd;
        let t2 = (h - oo) / dd;
        let s = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          s = 1;
        }
        if (t1 > tmin) {
          tmin = t1;
          axis = ax;
          sgn = s;
        }
        if (t2 < tmax) tmax = t2;
        return tmin <= tmax;
      };
      if (!slab(ox, dx, c.h.x, 0)) return -1;
      if (!slab(oy, dy, c.h.y, 1)) return -1;
      if (!slab(oz, dz, c.h.z, 2)) return -1;
      if (tmax < 0 || tmin > tMax) return -1;
      if (tmin < 0) {
        // origin inside: report exit as hit at 0
        nOut.copy(d).negate();
        return 0;
      }
      const a = axis === 0 ? c.ax : axis === 1 ? c.ay : c.az;
      nOut.copy(a).multiplyScalar(sgn);
      return tmin;
    } else if (c.type === 1) {
      _d.subVectors(o, c.c);
      const b = _d.dot(d);
      const cc = _d.lengthSq() - c.r * c.r;
      const disc = b * b - cc;
      if (disc < 0) return -1;
      const t = -b - Math.sqrt(disc);
      if (t < 0 || t > tMax) return cc < 0 ? (nOut.copy(d).negate(), 0) : -1;
      nOut.copy(o).addScaledVector(d, t).sub(c.c).multiplyScalar(1 / c.r);
      return t;
    } else {
      _d.subVectors(o, c.c);
      const ox = _d.dot(c.ax);
      const oy = _d.dot(c.ay);
      const oz = _d.dot(c.az);
      const dx = d.dot(c.ax);
      const dy = d.dot(c.ay);
      const dz = d.dot(c.az);
      let best = Infinity;
      let bn = 0; // 0 side, 1 top, -1 bottom
      let bx = 0;
      let bz = 0;
      const A = dx * dx + dz * dz;
      if (A > EPS) {
        const B = 2 * (ox * dx + oz * dz);
        const C = ox * ox + oz * oz - c.r * c.r;
        const disc = B * B - 4 * A * C;
        if (disc >= 0) {
          const t = (-B - Math.sqrt(disc)) / (2 * A);
          if (t >= 0) {
            const y = oy + dy * t;
            if (Math.abs(y) <= c.hh && t < best) {
              best = t;
              bn = 0;
              bx = ox + dx * t;
              bz = oz + dz * t;
            }
          }
        }
      }
      if (Math.abs(dy) > EPS) {
        for (const s of [1, -1]) {
          const t = (s * c.hh - oy) / dy;
          if (t >= 0 && t < best) {
            const x = ox + dx * t;
            const z = oz + dz * t;
            if (x * x + z * z <= c.r * c.r) {
              best = t;
              bn = s;
            }
          }
        }
      }
      if (best === Infinity || best > tMax) return -1;
      if (bn === 0) {
        nOut.set(0, 0, 0).addScaledVector(c.ax, bx / c.r).addScaledVector(c.az, bz / c.r);
      } else nOut.copy(c.ay).multiplyScalar(bn);
      return best;
    }
  }

  /**
   * Raycast. dir must be normalized. Returns hit object (reused unless out given) or null.
   */
  raycast(origin, dir, maxDist, out = null, filter = null) {
    if (!this.root) return null;
    const hit = out || this._hit || (this._hit = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null });
    let best = maxDist;
    let bestC = null;
    const invx = 1 / (Math.abs(dir.x) < EPS ? (dir.x < 0 ? -EPS : EPS) : dir.x);
    const invy = 1 / (Math.abs(dir.y) < EPS ? (dir.y < 0 ? -EPS : EPS) : dir.y);
    const invz = 1 / (Math.abs(dir.z) < EPS ? (dir.z < 0 ? -EPS : EPS) : dir.z);
    const stack = this._stack;
    stack.length = 0;
    stack.push(this.root);
    const tn = _n;
    while (stack.length) {
      const n = stack.pop();
      // slab test node
      let t1 = (n.min.x - origin.x) * invx;
      let t2 = (n.max.x - origin.x) * invx;
      let tmin = Math.min(t1, t2);
      let tmax = Math.max(t1, t2);
      t1 = (n.min.y - origin.y) * invy;
      t2 = (n.max.y - origin.y) * invy;
      tmin = Math.max(tmin, Math.min(t1, t2));
      tmax = Math.min(tmax, Math.max(t1, t2));
      t1 = (n.min.z - origin.z) * invz;
      t2 = (n.max.z - origin.z) * invz;
      tmin = Math.max(tmin, Math.min(t1, t2));
      tmax = Math.min(tmax, Math.max(t1, t2));
      if (tmax < 0 || tmin > tmax || tmin > best) continue;
      if (n.items) {
        for (const c of n.items) {
          if (!c.enabled) continue;
          if (filter && !filter(c)) continue;
          const t = this.rayCollider(c, origin, dir, best, tn);
          if (t >= 0 && t < best) {
            best = t;
            bestC = c;
            hit.normal.copy(tn);
          }
        }
      } else {
        stack.push(n.left, n.right);
      }
    }
    if (!bestC) return null;
    hit.t = best;
    hit.collider = bestC;
    hit.point.copy(origin).addScaledVector(dir, best);
    return hit;
  }

  // Swept sphere approximation via multiple rays (used for hook & projectiles with radius)
  lineOfSight(a, b) {
    _los.subVectors(b, a);
    const len = _los.length();
    if (len < EPS) return true;
    _los.multiplyScalar(1 / len);
    return !this.raycast(a, _los, len - 0.05, this._losHit || (this._losHit = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null }));
  }
}
