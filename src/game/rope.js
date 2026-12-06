// Dynamic grapple rope (braided tube rebuilt each frame) + claw hook head. The rope whips while
// flying, twangs when it catches, sags when slack and goes taut under load.
import * as THREE from 'three';
import { MAT } from './materials.js';

const SEG = 36;
const RAD = 7;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);

let CLAW = null;
function clawTemplate() {
  if (CLAW) return CLAW;
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.22, 12), MAT.gunMetal);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -0.08;
  g.add(shaft);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 8, 16), MAT.steel);
  eye.position.z = -0.2;
  g.add(eye);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14), MAT.brass);
  collar.rotation.x = Math.PI / 2;
  collar.position.z = 0.02;
  g.add(collar);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 12), MAT.chrome);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.1;
  g.add(tip);
  for (let i = 0; i < 3; i++) {
    const prong = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 8, 14, Math.PI * 0.6), MAT.chrome);
    arc.rotation.y = Math.PI / 2;
    arc.position.set(0, 0.1, 0.03);
    prong.add(arc);
    const point = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 8), MAT.chrome);
    point.position.set(0, 0.17, -0.05);
    point.rotation.x = -2.2;
    prong.add(point);
    prong.rotation.z = (i / 3) * Math.PI * 2;
    g.add(prong);
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  CLAW = g;
  return g;
}

export class Rope {
  constructor(scene, color = 0xff8a1f, thin = false) {
    this.scene = scene;
    const verts = (SEG + 1) * RAD;
    this.positions = new Float32Array(verts * 3);
    this.normals = new Float32Array(verts * 3);
    this.uvs = new Float32Array(verts * 2);
    const idx = [];
    for (let i = 0; i < SEG; i++) {
      for (let j = 0; j < RAD; j++) {
        const a = i * RAD + j;
        const b = i * RAD + ((j + 1) % RAD);
        const c = (i + 1) * RAD + j;
        const d = (i + 1) * RAD + ((j + 1) % RAD);
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.geometry = g;
    this.material = MAT.rope.clone();
    this.material.color.set(color);
    this.material.roughness = 0.75;
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.claw = clawTemplate().clone();
    this.claw.visible = false;
    scene.add(this.claw);
    this.radius = thin ? 0.018 : 0.026;
    this.t = 0;
    this.attachT = 0;
    this.lastState = 0;
  }

  setColor(c) {
    this.material.color.set(c);
  }

  update(dt, fighter, start) {
    const g = fighter.grapple;
    this.t += dt;
    if (g.state === 0 || !fighter.alive) {
      this.mesh.visible = false;
      this.claw.visible = false;
      this.lastState = 0;
      return;
    }
    if (g.state === 2 && this.lastState !== 2) this.attachT = 0;
    this.lastState = g.state;
    this.attachT += dt;
    this.mesh.visible = true;
    this.claw.visible = true;
    _a.copy(start);
    _b.copy(g.hook);
    _dir.subVectors(_b, _a);
    const dist = _dir.length();
    if (dist < 1e-3) {
      this.mesh.visible = false;
      return;
    }
    _dir.multiplyScalar(1 / dist);
    _side.crossVectors(_dir, Math.abs(_dir.y) > 0.98 ? _n.set(1, 0, 0) : _n.set(0, 1, 0)).normalize();
    _up.crossVectors(_side, _dir).normalize();
    const t = this.t;
    let waveAmp = 0;
    let waveFreq = 3;
    let waveSpeed = 30;
    let sag = 0;
    if (g.state === 1) {
      waveAmp = Math.min(0.5, dist * 0.02) * (1 + Math.sin(t * 7) * 0.2);
      waveFreq = 2.5;
      waveSpeed = 40;
      sag = Math.min(1.2, dist * 0.02);
    } else if (g.state === 2) {
      // twang on catch, decaying vibration
      waveAmp = 0.35 * Math.exp(-this.attachT * 7) * Math.min(1, dist / 10);
      waveFreq = 1;
      waveSpeed = 70;
      const slack = Math.max(0, g.len - dist);
      sag = Math.min(4, slack * 0.6);
    } else {
      waveAmp = 0.25;
      waveFreq = 2;
      sag = Math.min(2, dist * 0.06);
    }
    const P = this.positions;
    const N = this.normals;
    const U = this.uvs;
    const r = this.radius;
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG;
      _p.copy(_a).addScaledVector(_dir, dist * s);
      const env = Math.sin(Math.PI * s);
      const w = Math.sin(s * Math.PI * 2 * waveFreq - t * waveSpeed) * waveAmp * env;
      const w2 = Math.cos(s * Math.PI * 2 * waveFreq * 0.7 - t * waveSpeed * 0.8) * waveAmp * 0.6 * env;
      _p.addScaledVector(_side, w).addScaledVector(_up, w2);
      _p.y -= sag * 4 * s * (1 - s);
      for (let j = 0; j < RAD; j++) {
        const ang = (j / RAD) * Math.PI * 2 + s * 40; // twist for braided look
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        _n.copy(_side).multiplyScalar(c).addScaledVector(_up, sn);
        const k = (i * RAD + j) * 3;
        // taper the very start so it disappears into the launcher
        const rr = r * (s < 0.02 ? 0.6 : 1);
        P[k] = _p.x + _n.x * rr;
        P[k + 1] = _p.y + _n.y * rr;
        P[k + 2] = _p.z + _n.z * rr;
        N[k] = _n.x;
        N[k + 1] = _n.y;
        N[k + 2] = _n.z;
        const ku = (i * RAD + j) * 2;
        U[ku] = j / RAD;
        U[ku + 1] = s * dist * 6;
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
    this.geometry.attributes.uv.needsUpdate = true;
    // claw
    this.claw.position.copy(_b);
    if (g.state === 2 && !g.fighter) {
      _q.setFromUnitVectors(Z, _n.copy(g.normal).negate());
      this.claw.quaternion.copy(_q);
      this.claw.position.addScaledVector(g.normal, 0.05);
    } else {
      _q.setFromUnitVectors(Z, _dir);
      this.claw.quaternion.copy(_q);
      this.claw.rotateZ(t * (g.state === 1 ? 25 : 0));
    }
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.scene.remove(this.claw);
    this.geometry.dispose();
    this.material.dispose();
  }
}
