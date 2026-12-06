// Renderer + post-processing stack with quality presets and dynamic resolution.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export const QUALITY = {
  low: { name: 'Low', scale: 0.7, shadows: 1024, shadowType: THREE.PCFShadowMap, ao: false, bloom: true, msaa: 0, fxaa: true, transmission: false, maxDpr: 1 },
  medium: { name: 'Medium', scale: 0.9, shadows: 2048, shadowType: THREE.PCFSoftShadowMap, ao: false, bloom: true, msaa: 4, fxaa: false, transmission: false, maxDpr: 1.25 },
  high: { name: 'High', scale: 1.0, shadows: 2048, shadowType: THREE.PCFSoftShadowMap, ao: true, bloom: true, msaa: 4, fxaa: false, transmission: false, maxDpr: 1.5 },
  ultra: { name: 'Ultra', scale: 1.0, shadows: 4096, shadowType: THREE.PCFSoftShadowMap, ao: true, bloom: true, msaa: 4, fxaa: false, transmission: true, maxDpr: 2 },
};

// Final grading: vignette, damage tint, chromatic aberration, speed lines, film grain, saturation.
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.35 },
    uDamage: { value: 0 },
    uAberration: { value: 0 },
    uSpeed: { value: 0 },
    uSaturation: { value: 1.1 },
    uContrast: { value: 1.05 },
    uLowHealth: { value: 0 },
    uFlash: { value: 0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uDamage, uAberration, uSpeed, uSaturation, uContrast, uLowHealth, uFlash, uAspect;
    uniform vec3 uTint;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    float noise(float x){ float i=floor(x); float f=fract(x); return mix(hash(vec2(i,1.0)), hash(vec2(i+1.0,1.0)), smoothstep(0.,1.,f)); }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r = length(c * vec2(uAspect, 1.0));
      // chromatic aberration grows to edges
      float ab = uAberration * (0.002 + r * 0.012);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;
      // speed lines (radial streaks)
      if (uSpeed > 0.01) {
        float ang = atan(c.y, c.x);
        float n = noise(ang * 60.0 + uTime * 20.0) * noise(ang * 23.0 - uTime * 13.0);
        float streak = smoothstep(0.55, 0.9, n) * smoothstep(0.25, 0.75, r);
        col = mix(col, vec3(1.0), streak * uSpeed * 0.35);
        // radial blur-ish brightening of edges
      }
      col = (col - 0.5) * uContrast + 0.5;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSaturation);
      col *= uTint;
      // damage + low health vignette
      float vig = smoothstep(0.35, 1.05, r);
      col *= 1.0 - vig * uVignette;
      float pulse = 0.65 + 0.35 * sin(uTime * 6.0);
      col = mix(col, vec3(0.55, 0.02, 0.04), vig * clamp(uDamage + uLowHealth * pulse * 0.6, 0.0, 0.85));
      col += uFlash;
      // grain
      col += (hash(uv * 1000.0 + uTime) - 0.5) * 0.025;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      alpha: false,
      preserveDrawingBuffer: false,
    });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.info.autoReset = true;
    this.qualityKey = 'high';
    this.quality = QUALITY.high;
    this.dynScale = 1;
    this.width = 1;
    this.height = 1;
    this.fpsSamples = [];
    this.autoQuality = true;
  }

  static detectQuality(glRenderer = null) {
    // heuristic: mobile / integrated GPUs / low cores -> low/medium. Dynamic resolution and automatic
    // preset downgrades take care of the rest at runtime.
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
    const cores = navigator.hardwareConcurrency || 4;
    if (mobile) return 'low';
    let gpu = '';
    try {
      const gl = glRenderer && glRenderer.getContext();
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    } catch (e) {}
    if (/SwiftShader|llvmpipe|Software|Basic Render/i.test(gpu)) return 'low';
    const discrete = /NVIDIA|GeForce|RTX|GTX|Radeon RX|Radeon Pro|Apple M[1-9] (Pro|Max|Ultra)/i.test(gpu);
    const integrated = /Intel|UHD|Iris|Mali|Adreno|PowerVR|Radeon\(TM\) Graphics|Vega/i.test(gpu);
    if (integrated && !discrete) return cores >= 8 ? 'medium' : 'low';
    if (cores <= 4) return 'medium';
    return discrete ? 'high' : 'medium';
  }

  setup(scene, camera, vmScene, vmCamera) {
    this.scene = scene;
    this.camera = camera;
    this.vmScene = vmScene;
    this.vmCamera = vmCamera;
    this.buildComposer();
  }

  buildComposer() {
    const q = this.quality;
    const r = this.renderer;
    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
      for (const p of this.composer.passes) p.dispose && p.dispose();
    }
    r.shadowMap.type = q.shadowType;
    const size = this.getRenderSize();
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: q.msaa,
    });
    rt.texture.name = 'MainRT';
    const composer = new EffectComposer(r, rt);
    composer.setPixelRatio(1);
    composer.setSize(size.x, size.y);
    this.renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(this.renderPass);
    this.aoPass = null;
    if (q.ao) {
      try {
        this.aoPass = new GTAOPass(this.scene, this.camera, size.x, size.y);
        this.aoPass.output = GTAOPass.OUTPUT.Default;
        this.aoPass.blendIntensity = 0.85;
        this.aoPass.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.5, scale: 1.0, samples: 12 });
        this.aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
        composer.addPass(this.aoPass);
      } catch (e) {
        console.warn('GTAO unavailable', e);
        this.aoPass = null;
      }
    }
    this.vmPass = new RenderPass(this.vmScene, this.vmCamera);
    this.vmPass.clear = false;
    this.vmPass.clearDepth = true;
    composer.addPass(this.vmPass);
    this.bloomPass = null;
    if (q.bloom) {
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.35, 0.45, 0.92);
      composer.addPass(this.bloomPass);
    }
    this.gradePass = new ShaderPass(GradeShader);
    composer.addPass(this.gradePass);
    this.outputPass = new OutputPass();
    composer.addPass(this.outputPass);
    this.fxaaPass = null;
    if (q.fxaa) {
      this.fxaaPass = new ShaderPass(FXAAShader);
      this.fxaaPass.material.uniforms.resolution.value.set(1 / size.x, 1 / size.y);
      composer.addPass(this.fxaaPass);
    }
    this.composer = composer;
    this.grade = this.gradePass.uniforms;
    this.grade.uAspect.value = size.x / size.y;
  }

  setQuality(key) {
    if (!QUALITY[key]) key = 'high';
    this.qualityKey = key;
    this.quality = QUALITY[key];
    this.dynScale = 1;
    if (this.scene) this.buildComposer();
    if (this.onQualityChange) this.onQualityChange(this.quality);
  }

  getRenderSize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxDpr);
    const s = dpr * this.quality.scale * this.dynScale;
    return new THREE.Vector2(Math.max(2, Math.floor(w * s)), Math.max(2, Math.floor(h * s)));
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.width = w;
    this.height = h;
    const size = this.getRenderSize();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size.x, size.y, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vmCamera.aspect = w / h;
    this.vmCamera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setSize(size.x, size.y);
      if (this.fxaaPass) this.fxaaPass.material.uniforms.resolution.value.set(1 / size.x, 1 / size.y);
      if (this.bloomPass) this.bloomPass.resolution.set(size.x / 2, size.y / 2);
      this.grade.uAspect.value = size.x / size.y;
    }
  }

  // dynamic resolution to keep frame time stable
  adapt(dt) {
    if (!this.autoQuality) return;
    this.fpsSamples.push(dt);
    if (this.fpsSamples.length < 90) return;
    const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
    this.fpsSamples.length = 0;
    const fps = 1 / avg;
    let changed = false;
    if (fps < 45 && this.dynScale > 0.6) {
      this.dynScale = Math.max(0.6, this.dynScale - 0.1);
      changed = true;
    } else if (fps > 58 && this.dynScale < 1) {
      this.dynScale = Math.min(1, this.dynScale + 0.05);
      changed = true;
    }
    if (fps < 28 && this.dynScale <= 0.6) {
      // step down a preset
      const order = ['ultra', 'high', 'medium', 'low'];
      const i = order.indexOf(this.qualityKey);
      if (i < order.length - 1) {
        this.setQuality(order[i + 1]);
        if (this.onAutoDowngrade) this.onAutoDowngrade(this.qualityKey);
        changed = true;
      }
    }
    if (changed) this.resize();
  }

  render(dt, time) {
    this.grade.uTime.value = time;
    this.composer.render(dt);
  }
}
