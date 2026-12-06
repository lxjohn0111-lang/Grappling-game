// Cosmetic catalogue: body flavours, hats, eye styles and rope colours, with detailed models.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT } from './materials.js';
import { TEX } from '../engine/textures.js';

export const COLORS = [
  { id: 'cherry', name: 'Cherry', color: 0xff2a4d, level: 0, price: 0 },
  { id: 'lime', name: 'Lime', color: 0x7dff2a, level: 0, price: 0 },
  { id: 'blueberry', name: 'Blueberry', color: 0x2a7dff, level: 0, price: 0 },
  { id: 'orange', name: 'Orange', color: 0xff8a1a, level: 0, price: 0 },
  { id: 'grape', name: 'Grape', color: 0x9a3dff, level: 2, price: 0 },
  { id: 'lemon', name: 'Lemon', color: 0xffe02a, level: 3, price: 0 },
  { id: 'bubblegum', name: 'Bubblegum', color: 0xff6ad5, level: 4, price: 150 },
  { id: 'mint', name: 'Mint', color: 0x2affc0, level: 5, price: 200 },
  { id: 'cola', name: 'Cola', color: 0x7a3a1a, level: 6, price: 250 },
  { id: 'midnight', name: 'Midnight', color: 0x1a1f5a, level: 8, price: 400 },
  { id: 'snow', name: 'Coconut', color: 0xf4f6ff, level: 10, price: 500 },
  { id: 'toxic', name: 'Toxic', color: 0x9dff00, level: 12, price: 700, glow: true },
  { id: 'gold', name: 'Royal Gold', color: 0xffc23a, level: 15, price: 1500, metallic: true },
  { id: 'rainbow', name: 'Rainbow', color: 0xff3a3a, level: 20, price: 2500, rainbow: true },
];

export const HATS = [
  { id: 'none', name: 'No Hat', level: 0, price: 0 },
  { id: 'cap', name: 'Ball Cap', level: 0, price: 0 },
  { id: 'beanie', name: 'Pom Beanie', level: 1, price: 0 },
  { id: 'party', name: 'Party Hat', level: 2, price: 100 },
  { id: 'headphones', name: 'Headphones', level: 3, price: 200 },
  { id: 'propeller', name: 'Propeller Cap', level: 4, price: 300 },
  { id: 'cone', name: 'Traffic Cone', level: 5, price: 300 },
  { id: 'tophat', name: 'Top Hat', level: 6, price: 450 },
  { id: 'chef', name: 'Chef Toque', level: 7, price: 450 },
  { id: 'bunny', name: 'Bunny Ears', level: 8, price: 500 },
  { id: 'cowboy', name: 'Cowboy Hat', level: 9, price: 600 },
  { id: 'pirate', name: 'Pirate Tricorn', level: 11, price: 800 },
  { id: 'viking', name: 'Viking Helm', level: 13, price: 1000 },
  { id: 'halo', name: 'Halo', level: 16, price: 1600 },
  { id: 'crown', name: 'Crown', level: 18, price: 2400 },
];

export const EYES = [
  { id: 'googly', name: 'Googly', level: 0, price: 0 },
  { id: 'sleepy', name: 'Sleepy', level: 2, price: 100 },
  { id: 'shades', name: 'Cool Shades', level: 5, price: 350 },
  { id: 'cyclops', name: 'Cyclops', level: 9, price: 600 },
  { id: 'visor', name: 'Cyber Visor', level: 14, price: 1200 },
];

export const ROPES = [
  { id: 'orange', name: 'Safety Orange', color: 0xff8a1f, level: 0, price: 0 },
  { id: 'cyan', name: 'Ice Cyan', color: 0x2ae0ff, level: 1, price: 0 },
  { id: 'pink', name: 'Hot Pink', color: 0xff3ab0, level: 4, price: 150 },
  { id: 'lime', name: 'Lime Zest', color: 0x8aff2a, level: 7, price: 250 },
  { id: 'purple', name: 'Royal Purple', color: 0x9a4dff, level: 10, price: 400 },
  { id: 'gold', name: 'Gold Braid', color: 0xffc23a, level: 17, price: 1200 },
];

// ---------- helpers ----------
const fabric = {};
function fab(color) {
  if (!fabric[color]) fabric[color] = MAT.fabric(color);
  return fabric[color];
}
const glossCache = {};
function gloss(color) {
  if (!glossCache[color]) glossCache[color] = MAT.gloss(color);
  return glossCache[color];
}
function mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function lathe(points, seg = 32) {
  return new THREE.LatheGeometry(points.map((p) => new THREE.Vector2(p[0], p[1])), seg);
}

// Hats are built around origin = top of head, facing +Z
export function buildHat(id) {
  const g = new THREE.Group();
  g.name = 'hat';
  switch (id) {
    case 'cap': {
      const c = fab(0xd8262f);
      g.add(mesh(new THREE.SphereGeometry(0.3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), c, 0, -0.08, 0, 0, 0, 0, 1, 0.82, 1));
      // panel seams
      for (let i = 0; i < 6; i++) {
        const t = new THREE.TorusGeometry(0.3, 0.004, 4, 24, Math.PI / 2);
        g.add(mesh(t, fab(0x8a1218), 0, -0.08, 0, 0, (i / 6) * Math.PI * 2, Math.PI / 2, 1, 0.82, 1));
      }
      const brimShape = new THREE.Shape();
      brimShape.absarc(0, 0, 0.3, Math.PI * 0.05, Math.PI * 0.95, false);
      brimShape.absarc(0, 0.12, 0.38, Math.PI * 0.95, Math.PI * 0.05, true);
      const brim = new THREE.ExtrudeGeometry(brimShape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 24 });
      g.add(mesh(brim, c, 0, -0.07, 0, Math.PI / 2 - 0.12, 0, Math.PI, 1, 1, 1));
      g.add(mesh(new THREE.SphereGeometry(0.025, 10, 8), c, 0, 0.165, 0));
      // logo patch
      const patch = new THREE.CircleGeometry(0.07, 20);
      const pm = mesh(patch, gloss(0xffffff), 0, 0.03, 0.27, -0.45, 0, 0);
      g.add(pm);
      g.add(mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 20, Math.PI * 1.4), gloss(0xd8262f), 0, 0.035, 0.278, -0.45, 0, 0.5));
      break;
    }
    case 'beanie': {
      const c = fab(0x2a6dd8);
      g.add(mesh(new THREE.SphereGeometry(0.31, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), c, 0, -0.12, 0, 0, 0, 0, 1, 1.05, 1));
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4), fab(0x1d4fa0), Math.sin(a) * 0.3, 0.02, Math.cos(a) * 0.3, Math.cos(a) * -0.45, 0, Math.sin(a) * 0.45));
      }
      g.add(mesh(new THREE.TorusGeometry(0.305, 0.06, 12, 40), fab(0xf2f2f2), 0, -0.1, 0, Math.PI / 2, 0, 0));
      // pompom made of many little tufts
      const tufts = [];
      for (let i = 0; i < 40; i++) {
        const s = new THREE.SphereGeometry(0.035, 6, 5);
        const v = new THREE.Vector3().randomDirection().multiplyScalar(0.07);
        s.translate(v.x, v.y, v.z);
        tufts.push(s);
      }
      g.add(mesh(mergeGeometries(tufts), fab(0xf2f2f2), 0, 0.24, 0));
      break;
    }
    case 'party': {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      const ctx = cv.getContext('2d');
      const cols = ['#ff3a7a', '#ffd23a', '#3ad1ff', '#7aff3a'];
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = cols[i % 4];
        ctx.beginPath();
        ctx.moveTo(i * 32 - 128, 256);
        ctx.lineTo(i * 32 - 96, 256);
        ctx.lineTo(i * 32 + 32, 0);
        ctx.lineTo(i * 32, 0);
        ctx.fill();
      }
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(Math.random() * 256, Math.random() * 256, 4, 0, 7);
        ctx.fill();
      }
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.35, clearcoat: 0.8, sheen: 0.3 });
      g.add(mesh(new THREE.ConeGeometry(0.2, 0.55, 32, 1, true), m, 0, 0.2, 0, -0.1, 0, 0.15));
      g.add(mesh(new THREE.TorusGeometry(0.2, 0.02, 8, 32), gloss(0xffd23a), 0, -0.07, 0, Math.PI / 2 - 0.1, 0, 0.15));
      const tufts = [];
      for (let i = 0; i < 24; i++) {
        const s = new THREE.SphereGeometry(0.03, 6, 5);
        const v = new THREE.Vector3().randomDirection().multiplyScalar(0.04);
        s.translate(v.x, v.y, v.z);
        tufts.push(s);
      }
      g.add(mesh(mergeGeometries(tufts), fab(0xff3a7a), -0.075, 0.48, -0.03));
      break;
    }
    case 'headphones': {
      const band = new THREE.TorusGeometry(0.42, 0.03, 10, 40, Math.PI);
      g.add(mesh(band, gloss(0x1a1a1a), 0, -0.25, 0, 0, 0, 0));
      g.add(mesh(new THREE.TorusGeometry(0.42, 0.034, 10, 40, Math.PI * 0.5), fab(0x333333), 0, -0.25, 0, 0, 0, Math.PI * 0.25));
      for (const s of [-1, 1]) {
        g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 28), gloss(0xff2a4d), s * 0.43, -0.35, 0, 0, 0, Math.PI / 2));
        g.add(mesh(new THREE.TorusGeometry(0.12, 0.045, 12, 28), fab(0x222222), s * 0.38, -0.35, 0, 0, Math.PI / 2, 0));
        g.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 20), MAT.chrome, s * 0.485, -0.35, 0, 0, 0, Math.PI / 2));
        g.add(mesh(new THREE.BoxGeometry(0.04, 0.12, 0.05), MAT.chrome, s * 0.42, -0.2, 0));
      }
      break;
    }
    case 'propeller': {
      const segs = [0xff2a4d, 0xffe02a, 0x2a7dff, 0x7dff2a];
      for (let i = 0; i < 4; i++) {
        g.add(mesh(new THREE.SphereGeometry(0.3, 16, 12, (i * Math.PI) / 2, Math.PI / 2, 0, Math.PI / 2), fab(segs[i]), 0, -0.1, 0, 0, 0, 0, 1, 0.85, 1));
      }
      const brimShape = new THREE.Shape();
      brimShape.absarc(0, 0, 0.29, Math.PI * 0.1, Math.PI * 0.9, false);
      brimShape.absarc(0, 0.06, 0.34, Math.PI * 0.9, Math.PI * 0.1, true);
      g.add(mesh(new THREE.ExtrudeGeometry(brimShape, { depth: 0.015, bevelEnabled: false, curveSegments: 20 }), fab(0x2a7dff), 0, -0.09, 0, Math.PI / 2 - 0.1, 0, Math.PI));
      g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 8), MAT.chrome, 0, 0.2, 0));
      const prop = new THREE.Group();
      prop.name = 'spinner';
      prop.position.set(0, 0.26, 0);
      for (const s of [0, Math.PI]) {
        const blade = mesh(new THREE.BoxGeometry(0.26, 0.008, 0.07), gloss(s ? 0xff2a4d : 0x2a7dff), Math.cos(s) * 0.14, 0, 0, 0.3, s, 0);
        prop.add(blade);
      }
      prop.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), gloss(0xffe02a)));
      g.add(prop);
      break;
    }
    case 'cone': {
      const cv = document.createElement('canvas');
      cv.width = 64;
      cv.height = 256;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ff5a10';
      ctx.fillRect(0, 0, 64, 256);
      ctx.fillStyle = '#f4f4f4';
      ctx.fillRect(0, 60, 64, 40);
      ctx.fillRect(0, 140, 64, 30);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.4, clearcoat: 0.5 });
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.22, 0.6, 32, 1, true), m, 0, 0.18, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 16), m, 0, 0.48, 0));
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.04, 0.5), MAT.plastic(0x222222, 0.6), 0, -0.12, 0));
      break;
    }
    case 'tophat': {
      const satin = new THREE.MeshPhysicalMaterial({ color: 0x111114, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color(0x555566), clearcoat: 0.3 });
      g.add(mesh(lathe([[0, 0.5], [0.2, 0.5], [0.21, 0.48], [0.2, 0.05], [0, 0.05]]), satin, 0, -0.08, 0));
      g.add(mesh(lathe([[0.18, 0.06], [0.38, 0.07], [0.4, 0.1], [0.38, 0.09], [0.2, 0.05]], 40), satin, 0, -0.08, 0, 0, 0, 0, 1, 1, 0.92));
      g.add(mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 32, 1, true), fab(0xa01020), 0, 0.03, 0));
      g.add(mesh(new THREE.BoxGeometry(0.06, 0.07, 0.03), MAT.gold, 0.2, 0.03, 0.03, 0, 0.3, 0));
      break;
    }
    case 'chef': {
      const w = fab(0xfafafa);
      g.add(mesh(new THREE.CylinderGeometry(0.28, 0.27, 0.16, 32, 1, true), w, 0, -0.02, 0));
      const puffs = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const s = new THREE.SphereGeometry(0.17, 16, 12);
        s.translate(Math.cos(a) * 0.18, 0.28, Math.sin(a) * 0.18);
        puffs.push(s);
      }
      const top = new THREE.SphereGeometry(0.24, 20, 14);
      top.translate(0, 0.36, 0);
      puffs.push(top);
      g.add(mesh(mergeGeometries(puffs), w));
      g.add(mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.16, 32, 1, true), w, 0, 0.12, 0));
      break;
    }
    case 'bunny': {
      const band = new THREE.TorusGeometry(0.36, 0.025, 8, 32, Math.PI);
      g.add(mesh(band, gloss(0xffffff), 0, -0.22, 0));
      for (const s of [-1, 1]) {
        const ear = new THREE.Group();
        ear.position.set(s * 0.14, 0.05, 0);
        ear.rotation.z = -s * 0.25;
        ear.add(mesh(new THREE.CapsuleGeometry(0.07, 0.35, 8, 16), fab(0xffffff), 0, 0.22, 0, 0, 0, 0, 1, 1, 0.45));
        ear.add(mesh(new THREE.CapsuleGeometry(0.045, 0.28, 8, 12), fab(0xffa0c8), 0, 0.22, 0.022, 0, 0, 0, 1, 1, 0.3));
        ear.name = s < 0 ? 'earL' : 'earR';
        g.add(ear);
      }
      break;
    }
    case 'cowboy': {
      const felt = fab(0x8a5a2b);
      g.add(mesh(lathe([[0, 0.3], [0.12, 0.3], [0.16, 0.26], [0.22, 0.22], [0.24, 0.0], [0, 0]], 40), felt, 0, -0.06, 0, 0, 0, 0, 1, 1, 0.85));
      // pinch
      g.add(mesh(new THREE.BoxGeometry(0.02, 0.12, 0.2), fab(0x6a4220), 0, 0.22, 0.04));
      const brimPts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        brimPts.push([0.22 + t * 0.32, Math.pow(t, 2.2) * 0.12]);
      }
      brimPts.push([0.54, 0.135]);
      brimPts.push([0.22, 0.02]);
      g.add(mesh(lathe(brimPts, 48), felt, 0, -0.06, 0, 0, 0, 0, 1, 1, 0.85));
      g.add(mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.05, 40, 1, true), fab(0x2a1a0a), 0, -0.02, 0, 0, 0, 0, 1, 1, 0.85));
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 12), MAT.gold, 0, -0.02, 0.21, Math.PI / 2, 0, 0));
      break;
    }
    case 'pirate': {
      const felt = fab(0x1a1a1f);
      g.add(mesh(new THREE.SphereGeometry(0.29, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), felt, 0, -0.08, 0, 0, 0, 0, 1, 0.75, 1));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const wing = new THREE.SphereGeometry(0.32, 20, 10, -0.9, 1.8, 0, Math.PI / 2);
        g.add(mesh(wing, felt, 0, -0.05, 0, -0.35, a, 0, 1.15, 0.9, 1.15));
        g.add(mesh(new THREE.TorusGeometry(0.33, 0.012, 6, 24, 1.8), MAT.gold, 0, 0.04, 0, Math.PI / 2 - 0.35, a - 0.9 + Math.PI / 2, 0, 1.12, 1.12, 1));
      }
      const skull = new THREE.Group();
      skull.position.set(0, 0.06, 0.3);
      skull.rotation.x = -0.3;
      skull.add(mesh(new THREE.SphereGeometry(0.05, 12, 10), gloss(0xf5f0e6), 0, 0, 0, 0, 0, 0, 1, 1, 0.5));
      skull.add(mesh(new THREE.BoxGeometry(0.15, 0.02, 0.01), gloss(0xf5f0e6), 0, -0.05, 0, 0, 0, 0.6));
      skull.add(mesh(new THREE.BoxGeometry(0.15, 0.02, 0.01), gloss(0xf5f0e6), 0, -0.05, 0, 0, 0, -0.6));
      g.add(skull);
      break;
    }
    case 'viking': {
      const metal = MAT.steel;
      g.add(mesh(new THREE.SphereGeometry(0.31, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), metal, 0, -0.12, 0, 0, 0, 0, 1, 0.95, 1));
      g.add(mesh(new THREE.TorusGeometry(0.31, 0.03, 8, 40), MAT.brass, 0, -0.1, 0, Math.PI / 2, 0, 0));
      for (let i = 0; i < 4; i++) g.add(mesh(new THREE.TorusGeometry(0.31, 0.02, 6, 24, Math.PI / 2), MAT.brass, 0, -0.12, 0, 0, (i / 4) * Math.PI * 2, Math.PI / 2));
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        g.add(mesh(new THREE.SphereGeometry(0.015, 6, 5), MAT.brass, Math.sin(a) * 0.335, -0.1, Math.cos(a) * 0.335));
      }
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.2, 0.03), metal, 0, -0.18, 0.31));
      for (const s of [-1, 1]) {
        const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(s * 0.26, -0.02, 0), new THREE.Vector3(s * 0.5, 0.0, 0.02), new THREE.Vector3(s * 0.55, 0.25, 0.05), new THREE.Vector3(s * 0.45, 0.42, 0.08));
        const tube = new THREE.TubeGeometry(curve, 20, 0.06, 12, false);
        // taper radius
        const pos = tube.getAttribute('position');
        const segs = 21;
        for (let i = 0; i < pos.count; i++) {
          const ring = Math.floor(i / 13);
          const t = ring / (segs - 1);
          const c = curve.getPoint(t);
          const r = 1 - t * 0.9;
          pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * r, c.y + (pos.getY(i) - c.y) * r, c.z + (pos.getZ(i) - c.z) * r);
        }
        tube.computeVertexNormals();
        g.add(mesh(tube, MAT.plastic(0xf3ead6, 0.45)));
      }
      break;
    }
    case 'halo': {
      const m = new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0xffc23a, emissiveIntensity: 2.5, metalness: 1, roughness: 0.2 });
      const h = mesh(new THREE.TorusGeometry(0.26, 0.035, 14, 48), m, 0, 0.25, 0, Math.PI / 2, 0, 0);
      h.name = 'halo';
      h.castShadow = false;
      g.add(h);
      break;
    }
    case 'crown': {
      const gold = MAT.gold;
      const ring = new THREE.CylinderGeometry(0.25, 0.23, 0.12, 40, 1, true);
      g.add(mesh(ring, gold, 0, -0.02, 0));
      g.add(mesh(new THREE.TorusGeometry(0.235, 0.02, 8, 40), gold, 0, -0.08, 0, Math.PI / 2, 0, 0));
      g.add(mesh(new THREE.TorusGeometry(0.25, 0.015, 8, 40), gold, 0, 0.04, 0, Math.PI / 2, 0, 0));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.add(mesh(new THREE.ConeGeometry(0.045, 0.16, 8), gold, Math.sin(a) * 0.245, 0.12, Math.cos(a) * 0.245));
        g.add(mesh(new THREE.SphereGeometry(0.022, 10, 8), gold, Math.sin(a) * 0.245, 0.21, Math.cos(a) * 0.245));
        const jewel = new THREE.MeshPhysicalMaterial({ color: i % 2 ? 0xff1a40 : 0x1a6aff, roughness: 0.04, metalness: 0.1, ior: 2.4, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.6, emissive: i % 2 ? 0x700018 : 0x001870 });
        g.add(mesh(new THREE.OctahedronGeometry(0.03, 0), jewel, Math.sin(a + 0.39) * 0.255, -0.02, Math.cos(a + 0.39) * 0.255));
      }
      g.add(mesh(new THREE.SphereGeometry(0.22, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), fab(0x8a0a2a), 0, -0.05, 0, 0, 0, 0, 1, 0.5, 1));
      break;
    }
    default:
      break;
  }
  return g;
}

// ---------- Eyes ----------
export const EYE_MATS = {};
function eyeMats() {
  if (EYE_MATS.white) return EYE_MATS;
  EYE_MATS.white = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
  EYE_MATS.pupil = new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.15, clearcoat: 1 });
  EYE_MATS.dome = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.0, metalness: 0, transparent: true, opacity: 0.18, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 2.5, depthWrite: false });
  EYE_MATS.rim = new THREE.MeshPhysicalMaterial({ color: 0xe6e6e6, roughness: 0.2, clearcoat: 1 });
  EYE_MATS.lens = new THREE.MeshPhysicalMaterial({ color: 0x050508, roughness: 0.02, metalness: 0.5, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.8, envMapIntensity: 2 });
  EYE_MATS.frame = new THREE.MeshPhysicalMaterial({ color: 0x111111, roughness: 0.25, clearcoat: 1 });
  EYE_MATS.visor = new THREE.MeshStandardMaterial({ color: 0x001018, emissive: 0x20e8ff, emissiveIntensity: 2.2, roughness: 0.15, metalness: 0.6 });
  return EYE_MATS;
}

/**
 * Builds an eye rig. Returns { group, pupils: [{mesh, radius}], lids:[] }.
 * Origin: centre of face plane at eye height, facing +Z.
 */
export function buildEyes(id, bodyColor) {
  const m = eyeMats();
  const group = new THREE.Group();
  const pupils = [];
  const lids = [];
  const googly = (x, y, r, rotY) => {
    const e = new THREE.Group();
    e.position.set(x, y, 0);
    e.rotation.y = rotY;
    const white = mesh(new THREE.CylinderGeometry(r, r, 0.035, 32), m.white, 0, 0, 0.0, Math.PI / 2, 0, 0);
    e.add(white);
    e.add(mesh(new THREE.TorusGeometry(r, r * 0.09, 8, 32), m.rim, 0, 0, 0.018));
    const pupil = mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.48, 0.012, 24), m.pupil, 0, 0, 0.024, Math.PI / 2, 0, 0);
    e.add(pupil);
    // tiny specular catchlight sticker inside dome
    const dome = mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.dome, 0, 0, 0.018, Math.PI / 2, 0, 0, 1, 0.45, 1);
    dome.castShadow = false;
    e.add(dome);
    pupils.push({ mesh: pupil, radius: r * 0.48, max: r - r * 0.48 - r * 0.06, p: new THREE.Vector2(0, -0.01), v: new THREE.Vector2() });
    group.add(e);
    return e;
  };
  switch (id) {
    case 'cyclops':
      googly(0, 0.02, 0.17, 0);
      break;
    case 'shades': {
      googly(-0.14, 0, 0.11, -0.28);
      googly(0.14, 0, 0.11, 0.28);
      const s = new THREE.Group();
      s.position.z = 0.06;
      for (const sx of [-1, 1]) {
        const lens = new THREE.Shape();
        lens.moveTo(-0.11, 0.06);
        lens.lineTo(0.11, 0.06);
        lens.quadraticCurveTo(0.12, -0.08, 0.0, -0.08);
        lens.quadraticCurveTo(-0.12, -0.08, -0.11, 0.06);
        const geo = new THREE.ExtrudeGeometry(lens, { depth: 0.015, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.008, bevelSegments: 2 });
        s.add(mesh(geo, m.lens, sx * 0.14, 0, 0, 0, sx * 0.25, 0));
      }
      s.add(mesh(new THREE.BoxGeometry(0.08, 0.02, 0.02), m.frame, 0, 0.04, 0.01));
      for (const sx of [-1, 1]) s.add(mesh(new THREE.BoxGeometry(0.02, 0.025, 0.3), m.frame, sx * 0.27, 0.04, -0.14, 0, sx * 0.35, 0));
      group.add(s);
      break;
    }
    case 'visor': {
      const geo = new THREE.CylinderGeometry(0.47, 0.47, 0.12, 40, 1, true, -0.9, 1.8);
      const v = mesh(geo, m.visor, 0, 0.0, -0.42, 0, 0, 0);
      v.castShadow = false;
      group.add(v);
      const fr = mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.16, 40, 1, true, -1.0, 2.0), m.frame, 0, 0.0, -0.425);
      group.add(fr);
      break;
    }
    case 'sleepy': {
      const l = googly(-0.14, 0, 0.11, -0.28);
      const r = googly(0.14, 0, 0.11, 0.28);
      const lidMat = MAT.gloss(bodyColor);
      for (const e of [l, r]) {
        const lid = mesh(new THREE.SphereGeometry(0.118, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMat, 0, 0, 0.012, 0.35, 0, 0, 1, 1, 0.55);
        e.add(lid);
        lids.push(lid);
      }
      break;
    }
    default:
      googly(-0.14, 0, 0.11, -0.28);
      googly(0.14, 0, 0.11, 0.28);
  }
  return { group, pupils, lids };
}

export function findItem(list, id) {
  return list.find((x) => x.id === id) || list[0];
}

// keep TEX import referenced (fabric normal maps are loaded through MAT.fabric)
void TEX;
