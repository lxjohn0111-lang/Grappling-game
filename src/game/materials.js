// Material library built on the procedural texture sets. Every surface is PBR: albedo + normal +
// roughness/metalness/AO, tuned per material. userData.tile = metres per texture repeat [u, v].
import * as THREE from 'three';
import { TEX } from '../engine/textures.js';

export const MAT = {};

function pbr(set, opts = {}, tile = [4, 4], physical = false) {
  const params = {
    map: set.map,
    normalMap: set.normalMap,
    roughnessMap: set.orm || null,
    metalnessMap: set.orm || null,
    aoMap: set.orm || null,
    aoMapIntensity: 0.8,
    roughness: 1,
    metalness: set.orm ? 1 : 0,
    normalScale: new THREE.Vector2(1, 1),
    ...opts,
  };
  const m = physical ? new THREE.MeshPhysicalMaterial(params) : new THREE.MeshStandardMaterial(params);
  m.userData.tile = tile;
  return m;
}

function plain(color, rough, metal, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...opts });
  m.userData.tile = [1, 1];
  return m;
}

// Factory materials are shared per argument set: identical parameters -> one material, so meshes can be
// merged and the renderer switches programs/uniforms less often. (Callers never mutate these.)
const _matCache = new Map();
function cached(kind, make) {
  return (...args) => {
    const key = kind + '|' + args.map((a) => (a && a.isColor ? a.getHex() : a)).join('|');
    let m = _matCache.get(key);
    if (!m) _matCache.set(key, (m = make(...args)));
    return m;
  };
}

function phys(color, opts = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, ...opts });
  m.userData.tile = [1, 1];
  return m;
}

export function buildMaterials() {
  MAT.concrete = pbr(TEX.concrete, {}, [4, 4]);
  MAT.concreteDark = pbr(TEX.concreteDark, {}, [4, 4]);
  MAT.concreteTrim = pbr(TEX.concrete, { color: 0xd8d4cc }, [2, 2]);
  MAT.roof = pbr(TEX.roof, {}, [6, 6]);
  MAT.gravel = pbr(TEX.gravel, {}, [3, 3]);
  MAT.metal = pbr(TEX.metal, {}, [2, 2]);
  MAT.metalDark = pbr(TEX.metalDark, {}, [2, 2]);
  MAT.metalRed = pbr(TEX.metalRed, {}, [2, 2]);
  MAT.metalYellow = pbr(TEX.metalYellow, {}, [2, 2]);
  MAT.metalBlue = pbr(TEX.metalBlue, {}, [2, 2]);
  MAT.metalWhite = pbr(TEX.metalWhite, {}, [2, 2]);
  MAT.metalGreen = pbr(TEX.metalGreen, {}, [2, 2]);
  MAT.steel = pbr(TEX.brushed, {}, [1.5, 1.5]);
  MAT.rust = pbr(TEX.rust, {}, [2, 2]);
  MAT.chrome = plain(0xe8eaec, 0.08, 1);
  MAT.wood = pbr(TEX.wood, {}, [2, 2]);
  MAT.woodDark = pbr(TEX.woodDark, {}, [2, 2]);
  MAT.stone = pbr(TEX.stone, {}, [3, 3]);
  MAT.stoneTiles = pbr(TEX.stoneTiles, {}, [4, 4]);
  MAT.rock = pbr(TEX.rock, {}, [8, 8]);
  MAT.grass = pbr(TEX.grass, {}, [4, 4]);
  MAT.tiles = pbr(TEX.tiles, {}, [3, 3]);
  MAT.poolTiles = pbr(TEX.poolTiles, {}, [2, 2]);
  MAT.asphalt = pbr(TEX.asphalt, {}, [6, 6]);
  MAT.plaster = pbr(TEX.plaster, {}, [4, 4]);
  MAT.bark = pbr(TEX.bark, {}, [1.5, 3]);
  MAT.sand = pbr(TEX.sand, {}, [4, 4]);
  MAT.hazard = pbr(TEX.hazard, {}, [1, 1]);
  MAT.rubber = pbr(TEX.rubber, {}, [0.5, 0.5]);
  MAT.carbon = pbr(TEX.carbon, {}, [0.3, 0.3]);
  MAT.container = (color) => pbr(TEX.corrugated, { color }, [4, 2.6]);

  const facade = (set, tint) => {
    const m = pbr(set, { emissiveMap: set.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.6, color: tint || 0xffffff, envMapIntensity: 1.2 }, [25.6, 28.8]);
    return m;
  };
  MAT.facadeGlass = facade(TEX.facade);
  MAT.facadeBrick = facade(TEX.facadeBrick);
  MAT.facadeWhite = facade(TEX.facadeWhite);
  MAT.facadeGlassTeal = facade(TEX.facade, 0xb8e0e0);

  MAT.glass = new THREE.MeshPhysicalMaterial({
    color: 0xcfe8f0,
    roughness: 0.03,
    metalness: 0,
    transparent: true,
    opacity: 0.22,
    envMapIntensity: 1.6,
    clearcoat: 1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  MAT.glass.userData.tile = [1, 1];

  const water = new THREE.MeshPhysicalMaterial({
    color: 0x0d4d63,
    roughness: 0.06,
    metalness: 0,
    normalMap: TEX.water.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    envMapIntensity: 1.3,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    clearcoatNormalMap: TEX.water.normalMap,
    clearcoatNormalScale: new THREE.Vector2(0.4, 0.4),
    sheen: 0.3,
    sheenColor: new THREE.Color(0x3fa7c4),
  });
  water.userData.tile = [24, 24];
  MAT.water = water;
  MAT.poolWater = new THREE.MeshPhysicalMaterial({
    color: 0x2fb8e0,
    roughness: 0.02,
    transmission: 0,
    transparent: true,
    opacity: 0.75,
    normalMap: TEX.water.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    envMapIntensity: 1.4,
    clearcoat: 1,
  });
  MAT.poolWater.userData.tile = [6, 6];

  MAT.rope = pbr(TEX.rope, { color: 0xff8a1f, roughness: 0.75, metalness: 0 }, [1, 1]);
  MAT.rope.roughnessMap = null;
  MAT.rope.metalnessMap = null;
  MAT.ropeBrown = pbr(TEX.rope, { color: 0xb08955, roughness: 0.85, metalness: 0 }, [1, 1]);
  MAT.ropeBrown.roughnessMap = null;
  MAT.ropeBrown.metalnessMap = null;

  MAT.fabric = cached('fabric', (color) => {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      map: TEX.fabric.map,
      normalMap: TEX.fabric.normalMap,
      roughness: 0.85,
      sheen: 1,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5),
    });
    m.userData.tile = [0.3, 0.3];
    return m;
  });

  MAT.plastic = cached('plastic', (color, rough = 0.35) => phys(color, { roughness: rough, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
  MAT.gloss = cached('gloss', (color) => phys(color, { roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03 }));
  MAT.emissive = cached('emissive', (color, intensity = 3) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
    m.userData.tile = [1, 1];
    return m;
  });
  MAT.lampWarm = MAT.emissive(0xffd29a, 5);
  MAT.lampWhite = MAT.emissive(0xf2f6ff, 5);
  MAT.lampRed = MAT.emissive(0xff2020, 6);
  MAT.lampGreen = MAT.emissive(0x30ff70, 5);
  MAT.lampCyan = MAT.emissive(0x40e8ff, 5);
  MAT.gold = plain(0xffc760, 0.22, 1);
  MAT.brass = plain(0xd8a849, 0.25, 1);
  MAT.copper = plain(0xc9784a, 0.3, 1);
  MAT.blackMetal = plain(0x1a1c1f, 0.45, 0.85);
  MAT.darkRubber = plain(0x161616, 0.85, 0);
  MAT.white = MAT.plastic(0xf2f2f2, 0.4);

  MAT.leaves = new THREE.MeshStandardMaterial({
    map: TEX.leaves.map,
    normalMap: TEX.leaves.normalMap,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.65,
    metalness: 0,
    color: 0xffffff,
  });
  MAT.leaves.userData.tile = [1, 1];
  // subtle wind sway for leaves
  MAT.leaves.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND_TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wpL = modelMatrix * vec4(position, 1.0);
        transformed.x += sin(uTime * 1.7 + wpL.x * 0.5 + wpL.y * 0.3) * 0.08;
        transformed.z += cos(uTime * 1.3 + wpL.z * 0.5) * 0.06;`
      );
  };
  MAT.leaves.customProgramCacheKey = () => 'leaves-wind';

  // gun materials
  MAT.gunMetal = pbr(TEX.brushed, { color: 0x3a3d42, roughness: 1, metalness: 1 }, [0.4, 0.4]);
  MAT.gunMetalLight = pbr(TEX.brushed, { color: 0x8c9096 }, [0.4, 0.4]);
  MAT.polymer = new THREE.MeshPhysicalMaterial({ color: 0x24262a, roughness: 0.62, metalness: 0, normalMap: TEX.concrete.normalMap, normalScale: new THREE.Vector2(0.15, 0.15), clearcoat: 0.15 });
  MAT.polymerTan = new THREE.MeshPhysicalMaterial({ color: 0xb59a74, roughness: 0.6, metalness: 0, normalMap: TEX.concrete.normalMap, normalScale: new THREE.Vector2(0.15, 0.15), clearcoat: 0.1 });
  MAT.gunWood = pbr(TEX.woodDark, { color: 0xc58a55 }, [0.5, 0.5], true);
  MAT.gunWood.clearcoat = 0.6;
  MAT.scopeGlass = new THREE.MeshPhysicalMaterial({ color: 0x113355, roughness: 0.02, metalness: 0.2, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.5, envMapIntensity: 2 });
  MAT.grip = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.9, normalMap: TEX.rubber.normalMap, normalScale: new THREE.Vector2(0.6, 0.6) });

  return MAT;
}

export const WIND_TIME = { value: 0 };

// Box geometry with UVs scaled to world metres so textures never stretch.
export function boxGeo(w, h, d, mat, uvOffset = null) {
  const g = new THREE.BoxGeometry(w, h, d);
  const tile = (mat && mat.userData && mat.userData.tile) || [1, 1];
  const uv = g.getAttribute('uv');
  // face order: +x, -x, +y, -y, +z, -z ; 4 verts each
  const dims = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  const ox = uvOffset ? uvOffset[0] : Math.random() * 7;
  const oy = uvOffset ? uvOffset[1] : 0;
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * (dims[f][0] / tile[0]) + ox, uv.getY(i) * (dims[f][1] / tile[1]) + oy);
    }
  }
  return g;
}

// Generic: rescale existing UVs (for cylinders etc.)
export function scaleUV(g, su, sv) {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}
