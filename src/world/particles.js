import * as THREE from 'three';
import { TANK } from '../config.js';
import { LAYER_CLEAR } from '../core/stage.js';
import { WATER } from './water.js';

const uScale = { value: 1000 };

/** 环形缓冲的 GPU 粒子：水花 / 金光。运动全在顶点着色器里算 */
export class Particles {
  constructor(scene, stage) {
    this.stage = stage;
    const N = this.N = 900, g = new THREE.BufferGeometry();
    this.a = new THREE.BufferAttribute(new Float32Array(N * 3), 3);
    this.v = new THREE.BufferAttribute(new Float32Array(N * 4), 4); // 速度 + 出生时间
    this.c = new THREE.BufferAttribute(new Float32Array(N * 4), 4); // 颜色 + 尺寸
    for (let i = 0; i < N; i++) this.v.setW(i, -99);
    g.setAttribute('position', this.a); g.setAttribute('aV', this.v); g.setAttribute('aC', this.c);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: WATER.uTime, uScale },
      vertexShader: `attribute vec4 aV,aC;uniform float uTime,uScale;varying vec4 vC;
      void main(){float t=uTime-aV.w,gold=step(aC.a,0.),bub=step(10.,aC.a);float life=mix(mix(1.3,2.4,gold),4.,bub);
        vec3 p=position+aV.xyz*t+vec3(0.,mix(mix(-9.,-1.6,gold),0.,bub)*t*t*.5,0.);p.x+=bub*sin(t*7.+aV.w*40.)*.06;
        float k=1.-t/life;vC=vec4(aC.rgb,gold+bub*2.);
        if(t<0.||k<0.||(bub>.5&&p.y>${(TANK.water - .05).toFixed(2)})||(gold<.5&&bub<.5&&p.y<${(TANK.water - .1).toFixed(2)}&&t>.1&&abs(p.x)<4.6&&abs(p.z)<2.9))p=vec3(0.,-90.,0.);
        vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;
        gl_PointSize=(abs(aC.a)-bub*10.)*uScale/-v.z*(.4+.6*k)*mix(1.,.6+.4*sin(t*22.+aV.x*9.),gold);}`,
      fragmentShader: `varying vec4 vC;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;
        if(vC.a>1.5){float e=smoothstep(.45,.95,r)*(1.-smoothstep(.95,1.,r)),h=smoothstep(.22,0.,length(q-vec2(-.35,-.35)));gl_FragColor=vec4(vC.rgb*(e*.75+.06)+h*.8,0.);}
        else if(vC.a>.5){float s=exp(-r*5.)+.6*max(0.,1.-abs(q.x*q.y)*30.)*(1.-r);gl_FragColor=vec4(vC.rgb*s*2.2,0.);}
        else{float rim=smoothstep(.2,1.,r),h=smoothstep(.16,.0,length(q-vec2(-.3,-.35)));
          gl_FragColor=vec4(vC.rgb*(.16+rim*.34)+h*1.1,.30);}}`,
    });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.layers.set(LAYER_CLEAR); p.renderOrder = 7;
    scene.add(p); this.i = 0;
    this.bubbles(scene);
  }

  emit(x, y, z, vx, vy, vz, r, g, b, size) {
    const i = this.i = (this.i + 1) % this.N;
    this.a.setXYZ(i, x, y, z); this.v.setXYZW(i, vx, vy, vz, WATER.uTime.value); this.c.setXYZW(i, r, g, b, size);
    this.a.needsUpdate = this.v.needsUpdate = this.c.needsUpdate = true;
  }
  splash(x, z, power = 1) {
    const n = Math.round(26 * power + 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = (.4 + Math.random() * 1.3) * power, up = (1.6 + Math.random() * 3.4) * Math.sqrt(power);
      this.emit(x + Math.cos(a) * .12, TANK.water, z + Math.sin(a) * .12, Math.cos(a) * s, up, Math.sin(a) * s, .75, .95, 1, .05 + Math.random() * .11);
    }
  }
  bubble(x, y, z, vx = 0, vy = 1.2, size = .12, c = [.6, 1, .97]) { this.emit(x, y, z, vx, vy, 0, c[0], c[1], c[2], 10 + size); }
  drip(p) { this.emit(p.x + (Math.random() - .5) * .25, p.y, p.z, 0, -.4, 0, .75, .95, 1, .05 + Math.random() * .04); }
  sparkle(p, color, n = 40) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, b = Math.acos(Math.random() * 2 - 1), s = 1 + Math.random() * 2.6;
      this.emit(p.x, p.y, p.z, Math.cos(a) * Math.sin(b) * s, Math.cos(b) * s + 1, Math.sin(a) * Math.sin(b) * s, color.r, color.g, color.b, -(.14 + Math.random() * .22));
    }
  }

  /** 常驻气泡柱：无 CPU 开销 */
  bubbles(scene) {
    const n = 150, p = new Float32Array(n * 3), s = new Float32Array(n * 3), src = [[2.2, -1.9], [-2.6, -.9], [2.35, -1.8]];
    for (let i = 0; i < n; i++) {
      const [x, z] = src[i % 3];
      p.set([x + (Math.random() - .5) * .2, 1.2, z], i * 3);
      s.set([Math.random(), .028 + Math.pow(Math.random(), 2) * .085, Math.random() * 6.28], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: WATER.uTime, uScale },
      vertexShader: `attribute vec3 aS;uniform float uTime,uScale;varying float vK;
      void main(){float t=fract(uTime*(.10+aS.y*.9)+aS.x);vec3 p=position;p.y+=t*${(TANK.water - 1.25).toFixed(2)};
        p.x+=sin(t*16.+aS.z)*.09+(aS.x-.5)*t*.9;p.z+=cos(t*13.+aS.z)*.08;
        vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;vK=smoothstep(0.,.05,t)*(.35+t*.65);
        gl_PointSize=aS.y*2.*uScale/-v.z*(.7+t*.6);}`,
      fragmentShader: `varying float vK;void main(){vec2 q=gl_PointCoord*2.-1.;float r=length(q);if(r>1.)discard;
        float rim=smoothstep(.55,.95,r)*(1.-smoothstep(.95,1.,r)),h=smoothstep(.3,0.,length(q-vec2(-.35,-.4)));
        gl_FragColor=vec4(vec3(.5,.95,.95)*(rim*.5+.03)*vK+h*.7*vK,1.);}`,
    });
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.layers.set(LAYER_CLEAR); o.renderOrder = 1; scene.add(o);
  }

  update() { // 点大小换算：世界单位 → 像素
    const c = this.stage.camera;
    uScale.value = this.stage.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2)));
  }
}
