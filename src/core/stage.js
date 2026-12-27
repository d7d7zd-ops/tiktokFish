import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TANK, OPT } from '../config.js';

export const LAYER_CLEAR = 1; // 水面/玻璃/光束等透明物：不进折射预渲染

// 每档：像素比上限、折射预渲染比例(0=关)、泛光、阴影刷新间隔(帧)
const LEVELS = [
  { name: 'low', dpr: 0.75, refr: 0, bloom: false, shadowEvery: 0 },
  { name: 'mid', dpr: 1, refr: 0.35, bloom: true, shadowEvery: 3 },
  { name: 'high', dpr: 1.5, refr: 0.5, bloom: true, shadowEvery: 2 },
  { name: 'ultra', dpr: 2, refr: 0.5, bloom: true, shadowEvery: 1 },
];

const Grade = {
  uniforms: { tDiffuse: { value: null }, uFlash: { value: 0 } },
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse;uniform float uFlash;
  void main(){vec3 c=texture2D(tDiffuse,v).rgb;
    float g=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(g),c,1.12);                       // 轻微提饱和
    vec2 d=(v-vec2(.5,.55))*vec2(.9,.8);c*=1.-smoothstep(.12,.62,dot(d,d))*.75;
    c+=vec3(1.,.72,.3)*uFlash*(1.-length(v-.5));
    gl_FragColor=vec4(c,1.);}`,
};

export class Stage {
  constructor(el) {
    this.el = el;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(33, 9 / 16, 5, 120);
    this.camera.layers.enable(LAYER_CLEAR);
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;
    el.prepend(this.renderer.domElement);

    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.7, 1.0);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());

    this.refraction = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.uRefrOn = { value: 1 };
    this.frame = 0; this.shake = 0; this.time = 0; this.push = 0;
    this.auto = OPT.quality === 'auto';
    this.level = { low: 0, mid: 1, high: 2, ultra: 3 }[OPT.quality] ?? 2;
    this.fps = 60; this._acc = 0; this._n = 0; this._bad = 0;
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  get quality() { return LEVELS[this.level]; }

  resize() {
    const H = innerHeight, W = Math.min(innerWidth, H * 9 / 16);
    this.w = Math.round(W); this.h = H;
    this.el.style.width = this.w + 'px';
    this.el.style.height = H + 'px';
    document.documentElement.style.setProperty('--u', this.w / 1080 + 'px');
    const c = this.camera, L = this.quality;
    c.aspect = W / H;
    // 让水缸宽度始终占画面约 88%
    const half = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * c.aspect;
    this.dist = (TANK.w * 0.565) / half + TANK.d / 2;
    c.updateProjectionMatrix();
    const dpr = Math.min(devicePixelRatio || 1, L.dpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.w, this.h);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.w, this.h);
    this.bloom.enabled = L.bloom;
    this.uRefrOn.value = L.refr ? 1 : 0;
    if (L.refr) this.refraction.setSize(Math.round(this.w * dpr * L.refr), Math.round(this.h * dpr * L.refr));
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** 帧率自适应：持续偏低就降一档；不自动升档，避免来回抖动 */
  measure(rawDt) {
    if (rawDt > 0.5) return; // 切后台回来
    this._acc += rawDt; this._n++;
    if (this._acc < 2) return;
    this.fps = this._n / this._acc; this._acc = this._n = 0;
    if (!this.auto) return;
    this._bad = this.fps < 42 ? this._bad + 1 : 0;
    if (this._bad >= 2 && this.level > 0) { this.level--; this._bad = 0; this.resize(); }
  }

  update(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.push += ((this.pushTarget || 0) - this.push) * Math.min(1, dt * 2);
    this.grade.uniforms.uFlash.value *= Math.exp(-dt * 4);
    const t = this.time, s = this.shake * this.shake * 0.35, c = this.camera;
    const d = this.dist * (1 - this.push * 0.07);
    c.position.set(Math.sin(t * 0.13) * 1.5 + (Math.random() - 0.5) * s, 15.5 + Math.sin(t * 0.17) * 0.5 + (Math.random() - 0.5) * s, d);
    c.lookAt(0, 5.75 + this.push * 0.6, 0);
  }

  render() {
    const r = this.renderer, L = this.quality;
    r.info.reset();
    if (L.shadowEvery && this.frame++ % L.shadowEvery === 0) r.shadowMap.needsUpdate = true;
    if (L.refr) {
      this.camera.layers.disable(LAYER_CLEAR);
      r.setRenderTarget(this.refraction);
      r.clear();
      r.render(this.scene, this.camera);
      r.setRenderTarget(null);
      this.camera.layers.enable(LAYER_CLEAR);
    }
    this.composer.render();
  }
}
