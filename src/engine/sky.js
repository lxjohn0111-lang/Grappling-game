// Atmosphere: physically-flavoured sky dome with procedural clouds, sun, image based lighting,
// and a global height fog with sun in-scattering patched into every built-in material.
import * as THREE from 'three';

// Shared uniform values (plain objects are shared by reference across all cloned material uniforms)
export const FOG = {
  sun: { x: 0, y: 0.3, z: -1 },
  sunCol: { x: 1, y: 0.8, z: 0.6 },
  params: { x: 0, y: 0.03, z: 0.002, w: 3 }, // baseY, heightFalloff, density, heightBoost
};

let patched = false;
export function patchFog() {
  if (patched) return;
  patched = true;
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorldPos;
#endif
`;
  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorldPos = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);
#endif
`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorldPos;
  uniform vec3 uFogSun;
  uniform vec3 uFogSunCol;
  uniform vec4 uFogParams;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`;
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  vec3 fogRay = vFogWorldPos - cameraPosition;
  float fogDistW = length(fogRay);
  float fogH = max(vFogWorldPos.y - uFogParams.x, 0.0);
  float fogCamH = max(cameraPosition.y - uFogParams.x, 0.0);
  float fogDens = uFogParams.z * (1.0 + uFogParams.w * exp(-0.5 * (fogH + fogCamH) * uFogParams.y));
  float fogFactor = 1.0 - exp(-fogDistW * fogDens);
  float fogSunAmt = pow(max(dot(fogRay / max(fogDistW, 0.001), uFogSun), 0.0), 6.0);
  vec3 fogCol = mix(fogColor, uFogSunCol, fogSunAmt * 0.75);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogCol, clamp(fogFactor, 0.0, 1.0));
#endif
`;
  for (const key of Object.keys(THREE.ShaderLib)) {
    const lib = THREE.ShaderLib[key];
    if (lib.uniforms && lib.uniforms.fogColor) {
      lib.uniforms.uFogSun = { value: FOG.sun };
      lib.uniforms.uFogSunCol = { value: FOG.sunCol };
      lib.uniforms.uFogParams = { value: FOG.params };
    }
  }
}

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main(){
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;

const skyFrag = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunColor;
  uniform vec3 uCloudLight;
  uniform vec3 uCloudShadow;
  uniform float uCloudCover;
  uniform float uCloudScale;
  uniform float uTime;
  uniform float uSunIntensity;
  varying vec3 vDir;

  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
  }
  float fbm(vec2 p){
    float s = 0.0; float a = 0.5;
    mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 6; i++){ s += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
    return s;
  }

  void main(){
    vec3 d = normalize(vDir);
    float h = d.y;
    float sd = dot(d, uSunDir);
    float t = pow(clamp(h, 0.0, 1.0), 0.42);
    vec3 sky = mix(uHorizon, uZenith, t);
    // horizon haze warmth toward sun
    float toward = pow(max(sd * 0.5 + 0.5, 0.0), 3.0);
    sky += uSunColor * 0.35 * pow(1.0 - clamp(abs(h), 0.0, 1.0), 5.0) * toward;
    // Mie glow around sun
    float mie = pow(max(sd, 0.0), 10.0) * 0.45 + pow(max(sd, 0.0), 120.0) * 1.4;
    sky += uSunColor * mie;
    // below horizon (ground haze)
    sky = mix(sky, uGround, smoothstep(0.0, -0.25, h));
    // sun disc (HDR so bloom picks it up)
    float disc = smoothstep(0.99955, 0.99975, sd);
    sky += uSunColor * disc * uSunIntensity * step(0.0, h + 0.02);

    // clouds projected on a curved plane
    if (h > -0.02) {
      float hh = max(h, 0.0);
      vec2 uv = d.xz / (hh + 0.11) * uCloudScale;
      vec2 wind = vec2(uTime * 0.006, uTime * 0.002);
      float base = fbm(uv + wind);
      float detail = fbm(uv * 3.1 - wind * 2.0);
      float n = base * 0.75 + detail * 0.25;
      float cover = smoothstep(1.0 - uCloudCover, 1.0 - uCloudCover + 0.28, n);
      // self shadowing: sample toward sun
      vec2 sOff = normalize(uSunDir.xz + 1e-4) * 0.06;
      float ns = fbm(uv + wind + sOff) * 0.75 + fbm((uv + sOff) * 3.1 - wind * 2.0) * 0.25;
      float lightAmt = clamp(0.55 + (n - ns) * 3.0, 0.0, 1.0);
      vec3 cloudCol = mix(uCloudShadow, uCloudLight, lightAmt);
      // silver lining when looking toward sun
      cloudCol += uSunColor * pow(max(sd, 0.0), 6.0) * (1.0 - cover) * 2.5;
      cloudCol += uSunColor * pow(max(sd, 0.0), 3.0) * 0.4;
      float fade = smoothstep(-0.02, 0.18, h);
      // distant clouds take on horizon colour
      cloudCol = mix(uHorizon * 1.05, cloudCol, smoothstep(0.0, 0.35, h));
      sky = mix(sky, cloudCol, cover * fade * 0.95);
    }
    gl_FragColor = vec4(sky, 1.0);
  }
`;

export const SKY_PRESETS = {
  golden: {
    sunElev: 11,
    sunAzim: 215,
    zenith: 0x2c5a9e,
    horizon: 0xf0b98a,
    ground: 0x6b5a52,
    sunColor: 0xffb070,
    sunLight: 0xffc58f,
    sunIntensity: 4.2,
    hemiSky: 0x9fb7e0,
    hemiGround: 0x6a4a3a,
    hemiIntensity: 0.55,
    cloudLight: 0xffe2c4,
    cloudShadow: 0x8a7a95,
    cloudCover: 0.42,
    cloudScale: 0.55,
    fogColor: 0xd9a57f,
    fogSun: 0xffc184,
    fogDensity: 0.0024,
    fogBase: -60,
    fogFalloff: 0.035,
    fogBoost: 5,
    exposure: 1.0,
    envIntensity: 1.0,
  },
  noon: {
    sunElev: 52,
    sunAzim: 140,
    zenith: 0x1f5fbf,
    horizon: 0xbcd6f0,
    ground: 0x5d6a72,
    sunColor: 0xfff1dc,
    sunLight: 0xfff4e3,
    sunIntensity: 4.6,
    hemiSky: 0xbcd8ff,
    hemiGround: 0x5a5244,
    hemiIntensity: 0.5,
    cloudLight: 0xffffff,
    cloudShadow: 0x8d9db5,
    cloudCover: 0.38,
    cloudScale: 0.45,
    fogColor: 0xb7cde3,
    fogSun: 0xfff2dd,
    fogDensity: 0.0018,
    fogBase: -10,
    fogFalloff: 0.05,
    fogBoost: 3,
    exposure: 0.86,
    envIntensity: 1.0,
  },
  morning: {
    sunElev: 26,
    sunAzim: 80,
    zenith: 0x3a78d0,
    horizon: 0xd8e6f5,
    ground: 0xe7eef7,
    sunColor: 0xffe2b8,
    sunLight: 0xffeacc,
    sunIntensity: 4.4,
    hemiSky: 0xcfe0ff,
    hemiGround: 0xc9d4e0,
    hemiIntensity: 0.6,
    cloudLight: 0xffffff,
    cloudShadow: 0x9fb0c9,
    cloudCover: 0.3,
    cloudScale: 0.5,
    fogColor: 0xdde8f4,
    fogSun: 0xfff0d6,
    fogDensity: 0.0016,
    fogBase: -50,
    fogFalloff: 0.04,
    fogBoost: 4,
    exposure: 0.9,
    envIntensity: 1.1,
  },
};

export class Atmosphere {
  constructor(renderer, scene) {
    patchFog();
    this.renderer = renderer;
    this.scene = scene;
    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() },
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uCloudLight: { value: new THREE.Color() },
      uCloudShadow: { value: new THREE.Color() },
      uCloudCover: { value: 0.4 },
      uCloudScale: { value: 0.5 },
      uTime: { value: 0 },
      uSunIntensity: { value: 40 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    this.dome.scale.setScalar(4000);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 4);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 400;
    this.shadowExtent = 55;
    this.setShadowExtent(55);
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5);
    scene.add(this.hemi);
    this.sunDir = new THREE.Vector3();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
  }

  setShadowExtent(e) {
    const c = this.sun.shadow.camera;
    c.left = -e;
    c.right = e;
    c.top = e;
    c.bottom = -e;
    c.updateProjectionMatrix();
    this.shadowExtent = e;
  }

  setShadowMapSize(s) {
    this.sun.shadow.mapSize.set(s, s);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
  }

  apply(preset) {
    this.preset = preset;
    const el = THREE.MathUtils.degToRad(preset.sunElev);
    const az = THREE.MathUtils.degToRad(preset.sunAzim);
    this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    const u = this.uniforms;
    u.uSunDir.value.copy(this.sunDir);
    // sky colours are authored in sRGB; THREE.Color(hex) converts to linear for us
    u.uZenith.value.set(preset.zenith).multiplyScalar(1.2);
    u.uHorizon.value.set(preset.horizon).multiplyScalar(1.3);
    u.uGround.value.set(preset.ground);
    u.uSunColor.value.set(preset.sunColor);
    u.uCloudLight.value.set(preset.cloudLight).multiplyScalar(1.4);
    u.uCloudShadow.value.set(preset.cloudShadow);
    u.uCloudCover.value = preset.cloudCover;
    u.uCloudScale.value = preset.cloudScale;
    u.uSunIntensity.value = 60;
    this.sun.color.set(preset.sunLight);
    this.sun.intensity = preset.sunIntensity;
    this.hemi.color.set(preset.hemiSky);
    this.hemi.groundColor.set(preset.hemiGround);
    this.hemi.intensity = preset.hemiIntensity;
    this.scene.fog = new THREE.Fog(preset.fogColor, 1, 1000);
    FOG.sun.x = this.sunDir.x;
    FOG.sun.y = this.sunDir.y;
    FOG.sun.z = this.sunDir.z;
    const fs = new THREE.Color(preset.fogSun);
    FOG.sunCol.x = fs.r;
    FOG.sunCol.y = fs.g;
    FOG.sunCol.z = fs.b;
    FOG.params.x = preset.fogBase;
    FOG.params.y = preset.fogFalloff;
    FOG.params.z = preset.fogDensity;
    FOG.params.w = preset.fogBoost;
    this.renderer.toneMappingExposure = preset.exposure;
    this.buildEnvironment(preset);
  }

  buildEnvironment(preset) {
    // Render the sky (clouds included) into a PMREM for image based lighting.
    const envScene = new THREE.Scene();
    const dome = new THREE.Mesh(this.dome.geometry, this.dome.material);
    dome.scale.setScalar(100);
    envScene.add(dome);
    // a soft warm ground disk so reflections have a floor
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(90, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(preset.ground).multiplyScalar(0.6), side: THREE.DoubleSide, fog: false })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -8;
    envScene.add(ground);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0.02, 0.1, 200);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = preset.envIntensity;
    ground.geometry.dispose();
    ground.material.dispose();
  }

  // keep the shadow frustum centred on the player and snapped to texels to avoid shimmering
  follow(target, dt, time) {
    this.uniforms.uTime.value = time;
    const ext = this.shadowExtent;
    const size = this.sun.shadow.mapSize.x || 2048;
    const texel = (ext * 2) / size;
    const sd = this.sunDir;
    // build light space basis
    const fwd = sd.clone().negate();
    const up = Math.abs(fwd.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const upv = new THREE.Vector3().crossVectors(fwd, right).normalize();
    const lx = Math.round(target.dot(right) / texel) * texel;
    const ly = Math.round(target.dot(upv) / texel) * texel;
    const lz = target.dot(fwd);
    const center = new THREE.Vector3().addScaledVector(right, lx).addScaledVector(upv, ly).addScaledVector(fwd, lz);
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(sd, 180);
    this.sun.target.updateMatrixWorld();
    this.dome.position.copy(target);
  }
}
