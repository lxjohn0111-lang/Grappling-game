// Jelly character: translucent gummy body with subsurface glow, impact ripples, spring wobble,
// googly eyes with physically simulated pupils, floating mitten hands, sneakers and cosmetics.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEX } from '../engine/textures.js';
import { Spring, Spring3, clamp } from '../engine/util.js';
import { buildHat, buildEyes, COLORS, findItem } from './cosmetics.js';
import { MAT } from './materials.js';

export const BODY_H = 1.55;
export const BODY_R = 0.5;

const profR = (t) => BODY_R * Math.pow(Math.sin(Math.PI * t), 0.72) * (1 + 0.08 * Math.cos(Math.PI * t));
const profY = (t) => (BODY_H * (1 - Math.cos(Math.PI * t))) / 2;
export function radiusAtY(y) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (profY(m) < y) lo = m;
    else hi = m;
  }
  return profR((lo + hi) / 2);
}

let BODY_GEO = null;
let CORE_GEO = null;
let BUBBLE_GEO = null;
function bodyGeo() {
  if (BODY_GEO) return BODY_GEO;
  const pts = [];
  const N = 48;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push(new THREE.Vector2(Math.max(0.0001, profR(t)), profY(t)));
  }
  BODY_GEO = new THREE.LatheGeometry(pts, 56);
  CORE_GEO = BODY_GEO.clone();
  CORE_GEO.scale(0.78, 0.82, 0.78);
  CORE_GEO.translate(0, 0.1, 0);
  const bubbles = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 9; i++) {
    const s = new THREE.SphereGeometry(rnd(0.015, 0.04), 10, 8);
    const y = rnd(0.25, 1.25);
    const r = radiusAtY(y) * rnd(0.3, 0.75);
    const a = rnd(0, Math.PI * 2);
    s.translate(Math.cos(a) * r, y, Math.sin(a) * r);
    bubbles.push(s);
  }
  BUBBLE_GEO = mergeGeometries(bubbles);
  return BODY_GEO;
}

// ---------- jelly material ----------
const JELLY_VERT_PARS = /* glsl */ `
uniform vec3 uWobble;
uniform vec4 uImpacts[4];
uniform float uTime;
varying vec3 vJellyPos;
`;
const JELLY_VERT = /* glsl */ `
#include <begin_vertex>
{
  float jh = clamp(position.y / 1.55, 0.0, 1.0);
  transformed += uWobble * (jh * jh);
  float jig = sin(uTime * 7.0 + position.y * 5.0) * 0.012 * jh;
  transformed.xz *= 1.0 + jig;
  for (int i = 0; i < 4; i++) {
    vec4 im = uImpacts[i];
    if (im.w >= 0.0 && im.w < 1.4) {
      float d = distance(position, im.xyz);
      float t = im.w;
      float ripple = sin(d * 18.0 - t * 34.0) * exp(-t * 3.2) * exp(-d * 2.2) * 0.05;
      float dent = exp(-d * d * 28.0) * exp(-t * 7.0) * 0.11;
      transformed += objectNormal * (ripple - dent);
    }
  }
  vJellyPos = position;
}
`;
const JELLY_FRAG_PARS = /* glsl */ `
uniform vec3 uSSS;
uniform float uSSSAmt;
uniform vec3 uRim;
uniform float uRainbow;
uniform float uTime;
uniform float uFlash;
varying vec3 vJellyPos;
vec3 jHsv(vec3 c){ vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0); vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www); return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y); }
`;
const JELLY_COLOR = /* glsl */ `
#include <color_fragment>
if (uRainbow > 0.5) {
  diffuseColor.rgb = jHsv(vec3(fract(uTime * 0.12 + vJellyPos.y * 0.45 + vJellyPos.x * 0.2), 0.85, 1.0));
  diffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.2));
}
`;
const JELLY_FRAG = /* glsl */ `
{
  vec3 jN = normalize(normal);
  vec3 jV = normalize(vViewPosition);
  float jNV = clamp(dot(jN, jV), 0.0, 1.0);
  float jFres = pow(1.0 - jNV, 3.0);
  vec3 jBase = diffuseColor.rgb;
  #if NUM_DIR_LIGHTS > 0
    vec3 jL = directionalLights[0].direction;
    vec3 jH = normalize(jL + jN * 0.55);
    float jT = pow(clamp(dot(jV, -jH), 0.0, 1.0), 4.0) * 1.6;
    float jWrap = clamp(dot(jN, jL) * 0.5 + 0.5, 0.0, 1.0);
    outgoingLight += (uRainbow > 0.5 ? jBase : uSSS) * directionalLights[0].color * (jT + jWrap * 0.1) * uSSSAmt;
  #endif
  outgoingLight += uRim * jFres * 0.45;
  outgoingLight += jBase * (1.0 - jFres) * 0.07 * uSSSAmt;
  outgoingLight += vec3(1.0) * uFlash;
}
#include <opaque_fragment>
`;

export function makeJellyMaterial(colorHex, { transmission = false, rainbow = false, metallic = false, glow = false } = {}) {
  const c = new THREE.Color(colorHex);
  const white = new THREE.Color(1, 1, 1);
  const mat = new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: metallic ? 0.22 : 0.13,
    metalness: metallic ? 0.75 : 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    ior: 1.38,
    transmission: transmission && !metallic ? 0.6 : 0,
    thickness: 0.9,
    attenuationColor: c.clone().multiplyScalar(0.55),
    attenuationDistance: 0.5,
    sheen: 0.35,
    sheenColor: c.clone().lerp(white, 0.6),
    sheenRoughness: 0.35,
    normalMap: TEX.jellyMicro ? TEX.jellyMicro.normalMap : null,
    normalScale: new THREE.Vector2(0.12, 0.12),
    envMapIntensity: metallic ? 1.6 : 1.25,
    emissive: glow ? c : new THREE.Color(0),
    emissiveIntensity: glow ? 0.7 : 0,
  });
  const u = {
    uWobble: { value: new THREE.Vector3() },
    uImpacts: { value: [new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1)] },
    uTime: { value: 0 },
    uSSS: { value: c.clone().lerp(white, 0.15).multiplyScalar(0.3) },
    uSSSAmt: { value: transmission ? 0.55 : 1.0 },
    uRim: { value: c.clone().lerp(white, 0.5).multiplyScalar(0.6) },
    uRainbow: { value: rainbow ? 1 : 0 },
    uFlash: { value: 0 },
  };
  mat.userData.jelly = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + JELLY_VERT_PARS).replace('#include <begin_vertex>', JELLY_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + JELLY_FRAG_PARS)
      .replace('#include <color_fragment>', JELLY_COLOR)
      .replace('#include <opaque_fragment>', JELLY_FRAG);
  };
  mat.customProgramCacheKey = () => 'jelly-v2';
  return mat;
}

// Merge child meshes of a group by material (keeps named sub-groups intact)
export function mergeStatic(group, keep = []) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  const remove = [];
  group.traverse((o) => {
    if (!o.isMesh || o === group) return;
    let p = o.parent;
    while (p && p !== group) {
      if (keep.includes(p.name)) return;
      p = p.parent;
    }
    if (keep.includes(o.name)) return;
    const g = o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    const geo = g.index ? g.toNonIndexed() : g;
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const key = o.material.uuid;
    if (!byMat.has(key)) byMat.set(key, { mat: o.material, geos: [], cast: false });
    const e = byMat.get(key);
    e.geos.push(geo);
    e.cast = e.cast || o.castShadow;
    remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  for (const e of byMat.values()) {
    const merged = mergeGeometries(e.geos);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, e.mat);
    m.castShadow = e.cast;
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

// ---------- sneakers ----------
function buildSneaker(accent) {
  const g = new THREE.Group();
  const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.16, 6, 14), MAT.white);
  sole.rotation.x = Math.PI / 2;
  sole.scale.set(1.05, 1, 0.42);
  sole.position.set(0, 0.035, 0.03);
  g.add(sole);
  const tread = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.16, 4, 12), MAT.rubber);
  tread.rotation.x = Math.PI / 2;
  tread.scale.set(1.0, 0.97, 0.2);
  tread.position.set(0, 0.012, 0.03);
  g.add(tread);
  const upper = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), MAT.fabric(accent));
  upper.scale.set(0.95, 0.75, 1.45);
  upper.position.set(0, 0.09, 0.0);
  g.add(upper);
  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), MAT.white);
  toe.rotation.x = Math.PI / 2 + 0.3;
  toe.scale.set(1.1, 1.0, 0.7);
  toe.position.set(0, 0.07, 0.12);
  g.add(toe);
  for (let i = 0; i < 3; i++) {
    const lace = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 6), MAT.white);
    lace.rotation.z = Math.PI / 2;
    lace.position.set(0, 0.165 - i * 0.012, 0.02 + i * 0.035);
    lace.rotation.x = 0.4;
    g.add(lace);
  }
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 20, Math.PI * 0.8), MAT.white);
  for (const s of [-1, 1]) {
    const st = stripe.clone();
    st.position.set(s * 0.1, 0.085, 0.0);
    st.rotation.set(0, s * Math.PI / 2, 0.3);
    st.scale.set(1, 0.5, 1);
    g.add(st);
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 8, 18), MAT.rubber);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.155, -0.07);
  g.add(collar);
  mergeStatic(g);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

// ---------- grapple gauntlet (left wrist) ----------
export function buildGauntlet(ropeColor = 0xff8a1f) {
  const g = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.12, 20), MAT.gunMetal);
  band.rotation.x = Math.PI / 2;
  band.position.z = -0.04;
  g.add(band);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.012, 8, 24), MAT.brass);
  ring.position.z = 0.02;
  g.add(ring);
  const ring2 = ring.clone();
  ring2.position.z = -0.1;
  g.add(ring2);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.2, 14), MAT.steel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.085, 0.04);
  g.add(barrel);
  const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 16), MAT.plastic(0x1a1a1a, 0.5));
  spool.rotation.z = Math.PI / 2;
  spool.position.set(0.075, 0.03, -0.04);
  g.add(spool);
  const wound = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 8, 18), MAT.plastic(ropeColor, 0.7));
  wound.rotation.y = Math.PI / 2;
  wound.position.set(0.075, 0.03, -0.04);
  g.add(wound);
  const light = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.05), MAT.lampCyan);
  light.position.set(-0.05, 0.075, -0.03);
  g.add(light);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 3), MAT.chrome);
  tip.rotation.x = Math.PI / 2;
  tip.position.set(0, 0.085, 0.17);
  tip.name = 'hooktip';
  g.add(tip);
  mergeStatic(g, ['hooktip']);
  return g;
}

function buildHand(mat) {
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), mat);
  palm.scale.set(1.0, 0.85, 1.15);
  g.add(palm);
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), mat);
  thumb.position.set(-0.07, 0.04, 0.06);
  thumb.scale.set(1, 1, 1.4);
  g.add(thumb);
  mergeStatic(g);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _inv = new THREE.Matrix4();

export class JellyCharacter {
  constructor({ color = 'cherry', hat = 'none', eyes = 'googly', rope = 0xff8a1f, transmission = false, shadow = true } = {}) {
    bodyGeo();
    this.root = new THREE.Group();
    this.root.name = 'jelly';
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);
    this.armPivot = new THREE.Group();
    this.armPivot.position.set(0, 0.86, 0);
    this.root.add(this.armPivot);
    this.transmission = transmission;
    this.shadow = shadow;
    this.colorId = color;
    this.hatId = hat;
    this.eyesId = eyes;
    this.ropeColor = rope;
    this.springs = {
      leanX: new Spring(70, 9),
      leanZ: new Spring(70, 9),
      squash: new Spring(160, 10),
      wobble: new Spring3(85, 5.5),
      recoil: new Spring(260, 18),
      hat: new Spring3(60, 6),
    };
    this.prevVel = new THREE.Vector3();
    this.localAccel = new THREE.Vector3();
    this.phase = 0;
    this.time = Math.random() * 10;
    this.impactIdx = 0;
    this.flash = 0;
    this.expressionT = 0;
    this.wasGround = true;
    this.visible = true;
    this.build();
  }

  build() {
    const info = findItem(COLORS, this.colorId);
    this.colorInfo = info;
    this.color = new THREE.Color(info.color);
    this.mat = makeJellyMaterial(info.color, { transmission: this.transmission, rainbow: info.rainbow, metallic: info.metallic, glow: info.glow });
    this.shell = new THREE.Mesh(BODY_GEO, this.mat);
    this.shell.castShadow = this.shadow;
    this.shell.receiveShadow = true;
    this.bodyPivot.add(this.shell);
    const coreCol = this.color.clone().multiplyScalar(0.55);
    this.coreMat = new THREE.MeshStandardMaterial({ color: coreCol, roughness: 0.5, emissive: this.color.clone().multiplyScalar(0.12) });
    this.core = new THREE.Mesh(CORE_GEO, this.coreMat);
    this.core.visible = this.transmission;
    this.bodyPivot.add(this.core);
    this.bubbleMat = this.bubbleMat || new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.55, clearcoat: 1 });
    this.bubbles = new THREE.Mesh(BUBBLE_GEO, this.bubbleMat);
    this.bubbles.visible = this.transmission;
    this.bodyPivot.add(this.bubbles);

    // face
    this.face = new THREE.Group();
    this.bodyPivot.add(this.face);
    const eyeY = 1.13;
    const rEye = radiusAtY(eyeY);
    this.eyeRig = buildEyes(this.eyesId, info.color);
    this.eyeRig.group.position.set(0, eyeY, rEye - 0.035);
    this.eyeRig.group.rotation.x = -0.12;
    this.face.add(this.eyeRig.group);
    this.eyeRig.group.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    // brows
    const browMat = MAT.gloss(this.color.clone().multiplyScalar(0.35).getHex());
    this.brows = [];
    if (this.eyesId !== 'visor' && this.eyesId !== 'shades') {
      for (const s of [-1, 1]) {
        const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.1, 4, 8), browMat);
        b.rotation.z = Math.PI / 2;
        b.position.set(s * (this.eyesId === 'cyclops' ? 0.1 : 0.14), eyeY + (this.eyesId === 'cyclops' ? 0.22 : 0.16), radiusAtY(eyeY + 0.16) - 0.0);
        b.userData.side = s;
        this.face.add(b);
        this.brows.push(b);
      }
    }
    // mouth variants
    const mouthY = 0.9;
    const rm = radiusAtY(mouthY);
    this.mouths = {};
    const mouthMat = new THREE.MeshPhysicalMaterial({ color: 0x3a0612, roughness: 0.3, clearcoat: 1 });
    const tongueMat = new THREE.MeshPhysicalMaterial({ color: 0xff5a7a, roughness: 0.35, clearcoat: 0.6 });
    {
      const smile = new THREE.Group();
      const shape = new THREE.Shape();
      shape.moveTo(-0.13, 0.02);
      shape.quadraticCurveTo(0, -0.02, 0.13, 0.02);
      shape.quadraticCurveTo(0.1, -0.11, 0, -0.12);
      shape.quadraticCurveTo(-0.1, -0.11, -0.13, 0.02);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 16 });
      smile.add(new THREE.Mesh(geo, mouthMat));
      const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), tongueMat);
      tongue.scale.set(1.1, 0.5, 0.4);
      tongue.position.set(0.0, -0.085, 0.022);
      smile.add(tongue);
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.01), MAT.white);
      tooth.position.set(-0.03, 0.0, 0.028);
      smile.add(tooth);
      smile.position.set(0, mouthY, rm - 0.012);
      smile.rotation.x = 0.12;
      this.mouths.smile = smile;
    }
    {
      const open = new THREE.Group();
      const shape = new THREE.Shape();
      shape.absellipse(0, 0, 0.07, 0.09, 0, Math.PI * 2, false, 0);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 20 });
      open.add(new THREE.Mesh(geo, mouthMat));
      const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), tongueMat);
      tongue.scale.set(1, 0.6, 0.4);
      tongue.position.set(0, -0.045, 0.022);
      open.add(tongue);
      open.position.set(0, mouthY - 0.03, rm - 0.012);
      open.rotation.x = 0.12;
      open.visible = false;
      this.mouths.open = open;
    }
    {
      const grit = new THREE.Group();
      const shape = new THREE.Shape();
      shape.moveTo(-0.12, 0);
      shape.lineTo(0.12, 0);
      shape.quadraticCurveTo(0.13, -0.07, 0, -0.07);
      shape.quadraticCurveTo(-0.13, -0.07, -0.12, 0);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.005, bevelSegments: 2 });
      grit.add(new THREE.Mesh(geo, mouthMat));
      const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.012), MAT.white);
      teeth.position.set(0, -0.022, 0.026);
      grit.add(teeth);
      for (let i = -2; i <= 2; i++) {
        const gap = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.036, 0.014), mouthMat);
        gap.position.set(i * 0.04, -0.022, 0.027);
        grit.add(gap);
      }
      grit.position.set(0, mouthY, rm - 0.012);
      grit.rotation.x = 0.12;
      grit.visible = false;
      this.mouths.grit = grit;
    }
    for (const m of Object.values(this.mouths)) {
      this.face.add(m);
      m.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
    }
    this.mouth = 'smile';
    // cheeks
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0xff6a8a, transparent: true, opacity: 0.45, roughness: 0.6, depthWrite: false });
    for (const s of [-1, 1]) {
      const y = 0.98;
      const r = radiusAtY(y);
      const a = s * 0.62;
      const ch = new THREE.Mesh(new THREE.CircleGeometry(0.055, 18), cheekMat);
      ch.position.set(Math.sin(a) * (r + 0.003), y, Math.cos(a) * (r + 0.003));
      ch.rotation.y = a;
      ch.scale.set(1.3, 0.8, 1);
      this.face.add(ch);
    }
    // hat
    this.hatMount = new THREE.Group();
    this.hatMount.position.set(0, BODY_H - 0.06, 0);
    this.bodyPivot.add(this.hatMount);
    this.hat = buildHat(this.hatId);
    mergeStatic(this.hat, ['spinner', 'halo', 'earL', 'earR']);
    this.hatMount.add(this.hat);
    this.spinner = this.hat.getObjectByName('spinner');
    this.halo = this.hat.getObjectByName('halo');
    this.ears = [this.hat.getObjectByName('earL'), this.hat.getObjectByName('earR')].filter(Boolean);

    // hands
    this.handMat = this.mat;
    this.rightHand = buildHand(this.handMat);
    this.rightHand.position.set(0.3, -0.04, 0.32);
    this.armPivot.add(this.rightHand);
    this.leftHand = buildHand(this.handMat);
    this.leftHand.position.set(0.12, -0.08, 0.6);
    this.armPivot.add(this.leftHand);
    this.gauntlet = buildGauntlet(this.ropeColor);
    this.gauntlet.position.set(0, 0, -0.08);
    this.leftHand.add(this.gauntlet);
    this.hookTip = this.gauntlet.getObjectByName('hooktip');
    this.weaponMount = new THREE.Group();
    this.weaponMount.rotation.y = Math.PI;
    this.weaponMount.position.set(0, 0.02, 0.02);
    this.rightHand.add(this.weaponMount);
    this.leftRest = new THREE.Vector3(0.12, -0.08, 0.6);
    this.rightRest = new THREE.Vector3(0.3, -0.04, 0.32);

    // feet
    const accent = this.color.clone().lerp(new THREE.Color(0x000000), 0.15).getHex();
    this.feet = [buildSneaker(accent), buildSneaker(accent)];
    this.feet[0].position.set(-0.18, 0, 0.02);
    this.feet[1].position.set(0.18, 0, 0.02);
    for (const f of this.feet) this.root.add(f);
  }

  setCosmetics({ color, hat, eyes, rope }) {
    let changed = false;
    if (color && color !== this.colorId) {
      this.colorId = color;
      changed = true;
    }
    if (hat && hat !== this.hatId) {
      this.hatId = hat;
      changed = true;
    }
    if (eyes && eyes !== this.eyesId) {
      this.eyesId = eyes;
      changed = true;
    }
    if (rope && rope !== this.ropeColor) {
      this.ropeColor = rope;
      changed = true;
    }
    if (!changed) return;
    const weapon = this.weaponModel;
    this.clearParts();
    this.build();
    if (weapon) this.setWeapon(weapon);
  }

  clearParts() {
    for (const c of [...this.bodyPivot.children]) this.bodyPivot.remove(c);
    for (const c of [...this.armPivot.children]) this.armPivot.remove(c);
    for (const f of this.feet || []) this.root.remove(f);
  }

  setTransmission(on) {
    if (on === this.transmission) return;
    this.transmission = on;
    const weapon = this.weaponModel;
    this.clearParts();
    this.build();
    if (weapon) this.setWeapon(weapon);
  }

  setWeapon(model) {
    if (this.weaponModel && this.weaponModel.parent) this.weaponModel.parent.remove(this.weaponModel);
    this.weaponModel = model;
    if (model) this.weaponMount.add(model);
  }

  setVisible(v) {
    this.visible = v;
    this.root.visible = v;
  }

  // world-space hit → local ripple
  hit(worldPoint, dir = null, strength = 1) {
    this.shell.updateMatrixWorld();
    _inv.copy(this.shell.matrixWorld).invert();
    _v.copy(worldPoint).applyMatrix4(_inv);
    const imp = this.mat.userData.jelly.uImpacts.value[this.impactIdx];
    imp.set(_v.x, _v.y, _v.z, 0);
    this.impactIdx = (this.impactIdx + 1) % 4;
    if (dir) {
      _v2.copy(dir);
      _q.copy(this.root.quaternion).invert();
      _v2.applyQuaternion(_q);
      this.springs.wobble.kick(_v2.x * 0.9 * strength, 0, _v2.z * 0.9 * strength);
    }
    this.springs.squash.kick(-1.2 * strength);
    this.flash = 0.35;
    this.expressionT = 0.4;
    this.mouthOverride = 'open';
  }

  kickSquash(v) {
    this.springs.squash.kick(v);
  }

  firePulse(amount = 1) {
    this.springs.recoil.kick(amount * 6);
    this.firingT = 0.6;
  }

  setMouth(m) {
    if (this.mouth === m) return;
    for (const k of Object.keys(this.mouths)) this.mouths[k].visible = k === m;
    this.mouth = m;
  }

  /**
   * s: { vel, onGround, yaw, pitch, grapplePoint (world|null), sliding, dt }
   */
  update(dt, s) {
    if (!this.visible) return;
    this.time += dt;
    const S = this.springs;
    const ju = this.mat.userData.jelly;
    ju.uTime.value = this.time;
    // facing
    this.root.rotation.y = s.yaw + Math.PI;
    // local acceleration
    const accel = _v.subVectors(s.vel, this.prevVel).multiplyScalar(1 / Math.max(dt, 1e-3));
    this.prevVel.copy(s.vel);
    _q.copy(this.root.quaternion).invert();
    accel.applyQuaternion(_q);
    accel.clampLength(0, 90);
    this.localAccel.lerp(accel, 0.5);
    const lv = _v2.copy(s.vel).applyQuaternion(_q);
    const speedH = Math.hypot(s.vel.x, s.vel.z);
    // landing / jumping
    if (s.onGround && !this.wasGround) S.squash.kick(-Math.min(8, Math.abs(this.lastVy || 0) * 0.45));
    if (!s.onGround && this.wasGround && s.vel.y > 3) S.squash.kick(4.5);
    this.wasGround = s.onGround;
    this.lastVy = s.vel.y;
    // lean
    let lx = clamp(this.localAccel.z * 0.006 + lv.z * 0.012, -0.4, 0.4);
    let lz = clamp(-this.localAccel.x * 0.006 - lv.x * 0.012, -0.4, 0.4);
    if (s.grapplePoint) {
      _v.subVectors(s.grapplePoint, this.root.position).normalize().applyQuaternion(_q);
      lx = clamp(lx + _v.z * 0.35, -0.6, 0.6);
      lz = clamp(lz - _v.x * 0.35, -0.6, 0.6);
    }
    S.leanX.target = lx;
    S.leanZ.target = lz;
    S.leanX.update(dt);
    S.leanZ.update(dt);
    // squash
    S.squash.target = s.sliding ? -0.18 : 0;
    const sq = clamp(S.squash.update(dt) * 0.1, -0.32, 0.32);
    const stretch = s.onGround ? 0 : clamp(Math.abs(s.vel.y) * 0.004, 0, 0.08);
    const sy = 1 + sq + stretch;
    const sxz = 1 - (sq + stretch) * 0.5;
    this.bodyPivot.scale.set(sxz, sy, sxz);
    this.bodyPivot.rotation.set(S.leanX.x, 0, S.leanZ.x);
    // wobble
    S.wobble.v.addScaledVector(_v.set(this.localAccel.x, 0, this.localAccel.z), -0.0045 * 60 * dt);
    S.wobble.update(dt);
    S.wobble.x.clampLength(0, 0.28);
    ju.uWobble.value.copy(S.wobble.x);
    // face & hat follow the wobble of the upper body
    const fh = (1.13 / BODY_H) ** 2;
    this.face.position.set(S.wobble.x.x * fh, 0, S.wobble.x.z * fh);
    this.hatMount.position.set(S.wobble.x.x, BODY_H - 0.06, S.wobble.x.z);
    this.hatMount.rotation.set(S.wobble.x.z * 1.4, 0, -S.wobble.x.x * 1.4);
    // impacts age
    for (const im of ju.uImpacts.value) if (im.w >= 0) im.w += dt;
    // hit flash
    this.flash = Math.max(0, this.flash - dt * 2.5);
    ju.uFlash.value = this.flash * this.flash * 0.6;
    // walk cycle
    const ground = s.onGround && !s.sliding;
    if (ground && speedH > 0.4) {
      this.phase += dt * (5 + speedH * 0.95);
      const stride = Math.min(0.26, speedH * 0.03);
      for (let i = 0; i < 2; i++) {
        const ph = this.phase + i * Math.PI;
        const f = this.feet[i];
        f.position.z = 0.02 + Math.sin(ph) * stride;
        f.position.y = Math.max(0, Math.cos(ph)) * 0.13 * Math.min(1, speedH / 4);
        f.rotation.x = -Math.sin(ph) * 0.4 * Math.min(1, speedH / 5);
      }
      this.bodyPivot.position.y = Math.abs(Math.sin(this.phase)) * 0.045 * Math.min(1, speedH / 5);
    } else if (!s.onGround) {
      for (let i = 0; i < 2; i++) {
        const f = this.feet[i];
        const sway = Math.sin(this.time * 4 + i * 2) * 0.05;
        f.position.z += (clamp(-lv.z * 0.012, -0.25, 0.25) + sway - f.position.z) * Math.min(1, dt * 8);
        f.position.y += (-0.05 + i * 0.04 - f.position.y) * Math.min(1, dt * 8);
        f.rotation.x += (clamp(lv.y * 0.03, -0.6, 0.6) - f.rotation.x) * Math.min(1, dt * 6);
      }
      this.bodyPivot.position.y *= 0.9;
    } else {
      for (let i = 0; i < 2; i++) {
        const f = this.feet[i];
        const tz = s.sliding ? 0.3 : 0.02;
        f.position.z += (tz - f.position.z) * Math.min(1, dt * 12);
        f.position.y += (0 - f.position.y) * Math.min(1, dt * 12);
        f.rotation.x *= 0.85;
      }
      // idle breathing
      this.bodyPivot.position.y = Math.sin(this.time * 2.2) * 0.012;
    }
    // aim & hands
    this.armPivot.rotation.x = -s.pitch;
    this.armPivot.position.y = 0.86 + this.bodyPivot.position.y + sq * 0.5;
    const rec = S.recoil.update(dt);
    this.rightHand.position.set(this.rightRest.x, this.rightRest.y + rec * 0.005, this.rightRest.z - rec * 0.012);
    this.rightHand.rotation.x = -rec * 0.03;
    if (s.grapplePoint) {
      // reach toward the hook point
      this.armPivot.updateMatrixWorld();
      _inv.copy(this.armPivot.matrixWorld).invert();
      _v.copy(s.grapplePoint).applyMatrix4(_inv);
      _v.normalize().multiplyScalar(0.7);
      _v.y += 0.0;
      this.leftHand.position.lerp(_v.add(new THREE.Vector3(-0.2, 0, 0)), Math.min(1, dt * 14));
      this.leftHand.lookAt(s.grapplePoint);
    } else {
      this.leftHand.position.lerp(this.leftRest, Math.min(1, dt * 10));
      this.leftHand.rotation.set(0, 0, 0);
    }
    // googly pupils
    const g = -2.2; // eye-plane gravity
    for (const p of this.eyeRig.pupils) {
      p.v.x += (-this.localAccel.x * 0.0011 + Math.sin(this.time * 13 + p.radius * 99) * 0.0) * 60 * dt * 0.5;
      p.v.y += (g - this.localAccel.y * 0.004 - S.squash.v * 0.002) * dt;
      p.v.x -= this.localAccel.x * 0.004 * dt;
      p.v.multiplyScalar(Math.exp(-dt * 1.8));
      p.p.addScaledVector(p.v, dt);
      const l = p.p.length();
      if (l > p.max) {
        const nx = p.p.x / l;
        const ny = p.p.y / l;
        p.p.set(nx * p.max, ny * p.max);
        const vn = p.v.x * nx + p.v.y * ny;
        if (vn > 0) {
          p.v.x -= 1.55 * vn * nx;
          p.v.y -= 1.55 * vn * ny;
        }
      }
      p.mesh.position.x = p.p.x;
      p.mesh.position.y = p.p.y;
    }
    // expression
    this.expressionT = Math.max(0, this.expressionT - dt);
    this.firingT = Math.max(0, (this.firingT || 0) - dt);
    let mouth = 'smile';
    if (this.expressionT > 0) mouth = 'open';
    else if (!s.onGround && s.vel.length() > 22) mouth = 'open';
    else if (this.firingT > 0) mouth = 'grit';
    this.setMouth(mouth);
    for (const b of this.brows) {
      const angry = this.firingT > 0 ? 1 : 0;
      const scared = this.expressionT > 0 ? 1 : 0;
      b.rotation.z = Math.PI / 2 + b.userData.side * (angry * 0.45 - scared * 0.35);
      b.position.y = 1.29 + scared * 0.03 - angry * 0.015;
    }
    // hats
    if (this.spinner) this.spinner.rotation.y += dt * (6 + s.vel.length() * 2);
    if (this.halo) {
      this.halo.position.y = 0.25 + Math.sin(this.time * 2) * 0.03;
      this.halo.rotation.z += dt * 0.5;
    }
    for (let i = 0; i < this.ears.length; i++) {
      this.ears[i].rotation.x = clamp(-S.wobble.x.z * 3 + Math.sin(this.time * 3 + i) * 0.05, -0.8, 0.8);
    }
    if (this.eyeRig.lids.length) {
      for (const l of this.eyeRig.lids) l.rotation.x = 0.35 + Math.max(0, Math.sin(this.time * 0.7)) ** 30 * 1.0;
    }
  }

  // world position of the grapple launcher tip
  getHookOrigin(out) {
    this.hookTip.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.hookTip.matrixWorld);
  }

  dispose() {
    this.mat.dispose();
    this.coreMat.dispose();
  }
}
