// Visual effects: instanced billboard particles, physical debris (shells, goo chunks),
// impact decals, energy beams, fireballs and a pooled dynamic light system.
import * as THREE from 'three';
import { rand } from './util.js';

const STRIDE = 22;

const billboardVert = /* glsl */ `
  attribute vec3 aPos;
  attribute vec3 aVel;
  attribute vec4 aColor;
  attribute vec3 aParams; // size, stretch, rotation
  varying vec2 vUv;
  varying vec4 vColor;
  void main(){
    vUv = uv;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
    vec2 corner = position.xy;
    float size = aParams.x;
    if (aParams.y > 0.0) {
      vec3 vv = (modelViewMatrix * vec4(aVel, 0.0)).xyz;
      vec2 dir = vv.xy;
      float l = length(dir);
      dir = l > 1e-4 ? dir / l : vec2(1.0, 0.0);
      vec2 perp = vec2(-dir.y, dir.x);
      float len = size + aParams.y * l;
      mv.xy += dir * (corner.x - 0.5) * len + perp * corner.y * size;
    } else {
      float c = cos(aParams.z); float s = sin(aParams.z);
      mv.xy += mat2(c, s, -s, c) * corner * size;
    }
    gl_Position = projectionMatrix * mv;
  }
`;
const billboardFrag = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  void main(){
    vec4 t = texture2D(map, vUv);
    gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);
    if (gl_FragColor.a < 0.003) discard;
  }
`;

export class Particles {
  constructor(scene, { max = 800, texture, additive = true, renderOrder = 10 }) {
    this.max = max;
    this.count = 0;
    this.data = new Float32Array(max * STRIDE);
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aParams = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.aPos);
    g.setAttribute('aVel', this.aVel);
    g.setAttribute('aColor', this.aColor);
    g.setAttribute('aParams', this.aParams);
    g.instanceCount = 0;
    this.geometry = g;
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture } },
      vertexShader: billboardVert,
      fragmentShader: billboardFrag,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    scene.add(this.mesh);
  }

  spawn(o) {
    if (this.count >= this.max) return;
    const i = this.count++ * STRIDE;
    const d = this.data;
    d[i] = o.pos.x;
    d[i + 1] = o.pos.y;
    d[i + 2] = o.pos.z;
    d[i + 3] = o.vel ? o.vel.x : 0;
    d[i + 4] = o.vel ? o.vel.y : 0;
    d[i + 5] = o.vel ? o.vel.z : 0;
    d[i + 6] = 0; // age
    d[i + 7] = o.life || 1;
    d[i + 8] = o.size ?? 0.3;
    d[i + 9] = o.size1 ?? d[i + 8];
    const c = o.color || [1, 1, 1];
    const c1 = o.color1 || c;
    d[i + 10] = c[0];
    d[i + 11] = c[1];
    d[i + 12] = c[2];
    d[i + 13] = c1[0];
    d[i + 14] = c1[1];
    d[i + 15] = c1[2];
    d[i + 16] = o.alpha ?? 1;
    d[i + 17] = o.gravity ?? 0;
    d[i + 18] = o.drag ?? 0;
    d[i + 19] = o.stretch ?? 0;
    d[i + 20] = o.rot ?? Math.random() * 6.28;
    d[i + 21] = o.rotSpeed ?? 0;
  }

  update(dt) {
    const d = this.data;
    let n = this.count;
    const P = this.aPos.array;
    const Vv = this.aVel.array;
    const C = this.aColor.array;
    const R = this.aParams.array;
    let w = 0;
    for (let k = 0; k < n; k++) {
      const i = k * STRIDE;
      d[i + 6] += dt;
      if (d[i + 6] >= d[i + 7]) continue;
      // integrate
      const drag = Math.exp(-d[i + 18] * dt);
      d[i + 3] *= drag;
      d[i + 4] = d[i + 4] * drag - d[i + 17] * dt;
      d[i + 5] *= drag;
      d[i] += d[i + 3] * dt;
      d[i + 1] += d[i + 4] * dt;
      d[i + 2] += d[i + 5] * dt;
      d[i + 20] += d[i + 21] * dt;
      // compact
      if (w !== k) {
        const j = w * STRIDE;
        for (let s = 0; s < STRIDE; s++) d[j + s] = d[i + s];
      }
      const j = w * STRIDE;
      const t = d[j + 6] / d[j + 7];
      P[w * 3] = d[j];
      P[w * 3 + 1] = d[j + 1];
      P[w * 3 + 2] = d[j + 2];
      Vv[w * 3] = d[j + 3];
      Vv[w * 3 + 1] = d[j + 4];
      Vv[w * 3 + 2] = d[j + 5];
      const fadeIn = Math.min(1, d[j + 6] / 0.04 + 0.3);
      const a = d[j + 16] * (1 - t) * (1 - t * 0.3) * fadeIn;
      C[w * 4] = d[j + 10] + (d[j + 13] - d[j + 10]) * t;
      C[w * 4 + 1] = d[j + 11] + (d[j + 14] - d[j + 11]) * t;
      C[w * 4 + 2] = d[j + 12] + (d[j + 15] - d[j + 12]) * t;
      C[w * 4 + 3] = a;
      R[w * 3] = d[j + 8] + (d[j + 9] - d[j + 8]) * t;
      R[w * 3 + 1] = d[j + 19];
      R[w * 3 + 2] = d[j + 20];
      w++;
    }
    this.count = w;
    this.geometry.instanceCount = w;
    if (w > 0) {
      this.aPos.needsUpdate = true;
      this.aVel.needsUpdate = true;
      this.aColor.needsUpdate = true;
      this.aParams.needsUpdate = true;
      this.aPos.clearUpdateRanges();
      this.aPos.addUpdateRange(0, w * 3);
      this.aVel.clearUpdateRanges();
      this.aVel.addUpdateRange(0, w * 3);
      this.aColor.clearUpdateRanges();
      this.aColor.addUpdateRange(0, w * 4);
      this.aParams.clearUpdateRanges();
      this.aParams.addUpdateRange(0, w * 3);
    }
  }

  clear() {
    this.count = 0;
    this.geometry.instanceCount = 0;
  }
}

// ---------- Physical debris via InstancedMesh ----------
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qd = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

export class Debris {
  constructor(scene, world, geometry, material, { max = 64, bounce = 0.35, friction = 0.6, radius = 0.05, life = 6, castShadow = false, onBounce = null } = {}) {
    this.world = world;
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.max = max;
    this.items = [];
    this.bounce = bounce;
    this.friction = friction;
    this.radius = radius;
    this.life = life;
    this.onBounce = onBounce;
    // init colours
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, _c.set(1, 1, 1));
    scene.add(this.mesh);
  }

  spawn(pos, vel, { scale = 1, color = null, spin = 10, life = null, squash = false } = {}) {
    if (this.items.length >= this.max) this.items.shift();
    this.items.push({
      p: pos.clone(),
      v: vel.clone(),
      q: new THREE.Quaternion().setFromEuler(_e.set(rand(0, 6), rand(0, 6), rand(0, 6))),
      w: new THREE.Vector3(rand(-spin, spin), rand(-spin, spin), rand(-spin, spin)),
      s: scale,
      age: 0,
      life: life ?? this.life * rand(0.8, 1.2),
      color: color ? new THREE.Color(color) : null,
      rest: false,
      bounces: 0,
      squash,
      sq: 0,
    });
  }

  update(dt) {
    const hit = this._hit || (this._hit = { t: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null });
    let n = 0;
    for (let k = 0; k < this.items.length; k++) {
      const it = this.items[k];
      it.age += dt;
      if (it.age > it.life) continue;
      if (!it.rest) {
        it.v.y -= 22 * dt;
        const spd = it.v.length();
        if (spd > 0.0001) {
          _dir.copy(it.v).multiplyScalar(1 / spd);
          const step = spd * dt + this.radius;
          const h = this.world.raycast(it.p, _dir, step, hit);
          if (h) {
            it.p.copy(h.point).addScaledVector(h.normal, this.radius);
            const vn = it.v.dot(h.normal);
            it.v.addScaledVector(h.normal, -(1 + this.bounce) * vn);
            it.v.multiplyScalar(this.friction);
            it.w.multiplyScalar(0.6);
            it.bounces++;
            it.sq = 1;
            if (this.onBounce && Math.abs(vn) > 2 && it.bounces < 4) this.onBounce(it, Math.abs(vn));
            if (it.v.lengthSq() < 0.4 && h.normal.y > 0.6) {
              it.rest = true;
              it.v.set(0, 0, 0);
            }
          } else {
            it.p.addScaledVector(it.v, dt);
          }
        }
        const wl = it.w.length();
        if (wl > 0.001) {
          _qd.setFromAxisAngle(_s.copy(it.w).multiplyScalar(1 / wl), wl * dt);
          it.q.premultiply(_qd);
        }
        if (it.p.y < -200) it.age = it.life;
      }
      it.sq *= Math.exp(-dt * 8);
      const fade = Math.min(1, (it.life - it.age) / 0.6);
      const sc = it.s * fade;
      if (it.squash) _s.set(sc * (1 + it.sq * 0.4), sc * (1 - it.sq * 0.4), sc * (1 + it.sq * 0.4));
      else _s.set(sc, sc, sc);
      _m.compose(it.p, it.q, _s);
      this.mesh.setMatrixAt(n, _m);
      if (it.color) this.mesh.setColorAt(n, it.color);
      this.items[n] = it;
      n++;
    }
    this.items.length = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.items.length = 0;
    this.mesh.count = 0;
  }
}

// ---------- Decals ----------
export class Decals {
  constructor(scene, atlas, max = 400) {
    this.max = max;
    const g = new THREE.PlaneGeometry(1, 1);
    this.aTile = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    g.setAttribute('aTile', this.aTile);
    const mat = new THREE.MeshStandardMaterial({
      map: atlas,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      roughness: 0.4,
      metalness: 0,
    });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aTile;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = uv * 0.5 + aTile;\n#endif');
    };
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, _c.set(1, 1, 1));
    this.next = 0;
    scene.add(this.mesh);
  }

  // tile: 0 hole, 1 scorch, 2 splatA, 3 splatB
  add(point, normal, size, tile, color = 0xffffff) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    if (this.mesh.count < this.max) this.mesh.count++;
    _p.copy(point).addScaledVector(normal, 0.015);
    _q.setFromUnitVectors(_s.set(0, 0, 1), normal);
    _qd.setFromAxisAngle(normal, Math.random() * Math.PI * 2);
    _q.premultiply(_qd);
    _s.set(size, size, size);
    _m.compose(_p, _q, _s);
    this.mesh.setMatrixAt(i, _m);
    this.mesh.setColorAt(i, _c.set(color));
    const tx = tile % 2;
    const ty = tile < 2 ? 1 : 0; // canvas rows flipped (flipY)
    this.aTile.setXY(i, tx * 0.5, ty * 0.5);
    this.aTile.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.mesh.count = 0;
    this.next = 0;
  }
}

// ---------- Beams (rail / sniper trails) ----------
export class Beams {
  constructor(scene, max = 12) {
    this.items = [];
    this.pool = [];
    this.scene = scene;
    const geo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, 0.5);
    this.geo = geo;
    for (let i = 0; i < max; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 11;
      scene.add(m);
      this.pool.push(m);
    }
  }

  add(a, b, color, width = 0.05, life = 0.4, intensity = 4) {
    const m = this.pool.find((x) => !x.visible);
    if (!m) return;
    m.visible = true;
    m.position.copy(a);
    m.lookAt(b);
    const len = a.distanceTo(b);
    m.scale.set(width, width, len);
    m.material.color.set(color).multiplyScalar(intensity);
    this.items.push({ m, age: 0, life, width, intensity, color: new THREE.Color(color) });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      const t = it.age / it.life;
      if (t >= 1) {
        it.m.visible = false;
        this.items.splice(i, 1);
        continue;
      }
      const w = it.width * (1 + t * 3);
      it.m.scale.x = it.m.scale.y = w;
      it.m.material.color.copy(it.color).multiplyScalar(it.intensity * (1 - t) * (1 - t));
    }
  }
}

// ---------- Fireballs ----------
const fireVert = /* glsl */ `
  varying vec3 vN; varying vec3 vP; varying vec3 vView;
  uniform float uTime;
  float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
  float n3(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  void main(){
    vN = normal;
    float d = n3(position * 2.5 + uTime * 3.0) * 0.5 + n3(position * 5.0 - uTime * 2.0) * 0.25;
    vec3 p = position * (1.0 + d * 0.5);
    vP = p;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = normalize(-mv.xyz);
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;
const fireFrag = /* glsl */ `
  varying vec3 vN; varying vec3 vP; varying vec3 vView;
  uniform float uTime; uniform float uLife;
  float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
  float n3(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  void main(){
    float n = n3(vP * 4.0 + uTime * 4.0) * 0.6 + n3(vP * 9.0 - uTime * 6.0) * 0.4;
    float rim = pow(1.0 - abs(dot(vN, vView)), 1.5);
    float heat = clamp(1.0 - uLife * 1.3 + n * 0.5 - rim * 0.4, 0.0, 1.0);
    vec3 col = mix(vec3(0.15, 0.05, 0.02), vec3(1.0, 0.35, 0.05), smoothstep(0.1, 0.5, heat));
    col = mix(col, vec3(1.0, 0.85, 0.5), smoothstep(0.55, 0.9, heat));
    col *= 1.0 + heat * 6.0;
    float a = (1.0 - smoothstep(0.6, 1.0, uLife)) * (0.6 + n * 0.4) * (1.0 - rim * 0.5);
    // smoky dark shell late in life
    col = mix(col, vec3(0.08, 0.07, 0.07), smoothstep(0.35, 0.8, uLife) * (1.0 - heat));
    gl_FragColor = vec4(col, a);
  }
`;

export class Fireballs {
  constructor(scene, max = 6) {
    this.pool = [];
    this.items = [];
    const geo = new THREE.IcosahedronGeometry(1, 3);
    for (let i = 0; i < max; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uLife: { value: 0 } },
        vertexShader: fireVert,
        fragmentShader: fireFrag,
        transparent: true,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.renderOrder = 9;
      scene.add(m);
      this.pool.push(m);
    }
  }
  spawn(pos, radius, life = 0.9) {
    const m = this.pool.find((x) => !x.visible);
    if (!m) return;
    m.visible = true;
    m.position.copy(pos);
    m.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    this.items.push({ m, age: 0, life, radius, t0: rand(0, 100) });
  }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      const t = it.age / it.life;
      if (t >= 1) {
        it.m.visible = false;
        this.items.splice(i, 1);
        continue;
      }
      const s = it.radius * (0.3 + (1 - Math.pow(1 - Math.min(1, t * 2.5), 3)) * 0.8 + t * 0.2);
      it.m.scale.setScalar(s);
      it.m.position.y += dt * 1.5;
      it.m.material.uniforms.uTime.value = it.t0 + it.age;
      it.m.material.uniforms.uLife.value = t;
    }
  }
}

// ---------- Pooled point lights (fixed count => no shader recompiles) ----------
export class LightPool {
  constructor(scene, count = 3) {
    this.lights = [];
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 12, 2);
      l.castShadow = false;
      scene.add(l);
      this.lights.push({ l, age: 0, life: 0, peak: 0 });
    }
  }
  flash(pos, color, intensity, distance, life = 0.08) {
    // reuse the dimmest light
    let best = this.lights[0];
    for (const it of this.lights) if (it.l.intensity < best.l.intensity) best = it;
    best.l.position.copy(pos);
    best.l.color.set(color);
    best.l.distance = distance;
    best.peak = intensity;
    best.age = 0;
    best.life = life;
    best.l.intensity = intensity;
  }
  update(dt) {
    for (const it of this.lights) {
      if (it.l.intensity <= 0) continue;
      it.age += dt;
      const t = it.age / it.life;
      it.l.intensity = t >= 1 ? 0 : it.peak * (1 - t) * (1 - t);
    }
  }
}
