import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { TANK, RULES } from '../config.js';
import { LAYER_CLEAR } from '../core/stage.js';
import { merge, paint } from '../core/textures.js';
import { underwater } from './water.js';
import { lerp, clamp } from '../core/noise.js';

const N = RULES.maxPlayers, SEG = 18, UP = new THREE.Vector3(0, 1, 0);
const GOLD = new THREE.Color(2.6, 1.6, .25), STAR = new THREE.Color(5, 3.6, 1.2);
const NAMES = ['position', 'normal', 'color', 'aTint'];

/** 玩家颜色只染 aTint 标记的部分；aTint.y 是自发光 */
export function tinted(mat, water, vertexPars = '', vertex = '', normal = '') {
  mat.vertexColors = true;
  const base = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTint;varying float vEm;')
      .replace('#include <color_vertex>', 'vColor.rgb=color.rgb;\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb=mix(color.rgb,color.rgb*instanceColor.rgb,aTint.x);\n#endif\nvEm=aTint.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEm;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vColor.rgb*vEm;');
  };
  if (water) { underwater(mat, { vertexPars, vertex, normal }); const f = mat.onBeforeCompile; mat.onBeforeCompile = (s) => { base(s); f(s); }; }
  else mat.onBeforeCompile = (s) => {
    base(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + vertexPars).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vertex);
  };
  const key = 'tint' + !!water + vertex;
  mat.customProgramCacheKey = () => key;
  return mat;
}

function rodGeometry() { // 沿 +Y，长度 1（竖向尺寸按平均杆长 5.5 预压缩）
  const y = (v) => v / 5.5, L = [];
  const cyl = (r0, r1, a, b, hex, tint = 0, em = 0, seg = 10, hs = 1) =>
    paint(new THREE.CylinderGeometry(r1, r0, b - a, seg, hs).translate(0, (a + b) / 2, 0), hex, tint, em);
  L.push(cyl(.034, .008, y(1.2), 1, 0xffffff, 1, .10, 8, 22));                  // 杆身：玩家颜色
  L.push(cyl(.07, .062, y(.1), y(.75), 0x8a5a34), cyl(.062, .05, y(.95), y(1.25), 0x8a5a34)); // 软木握把
  L.push(cyl(.05, .05, y(.75), y(.95), 0x16181a), cyl(.078, .078, y(.04), y(.12), 0xb99a5a));
  L.push(cyl(.15, .15, y(-.12), y(.05), 0x2a2622), cyl(.10, .10, y(.05), y(.32), 0x3a3530));  // 夹座
  for (const t of [.34, .5, .64, .77, .88, .965]) {                             // 导环
    const g = new THREE.TorusGeometry(lerp(.07, .032, t), .009, 5, 12).rotateX(Math.PI / 2).scale(1, 1 / 5.5, 1).translate(0, t, lerp(.095, .035, t));
    L.push(paint(g, 0xd8d8d8));
  }
  // 纺车轮
  const reel = (g, hex, tint = 0) => L.push(paint(g.scale(1, 1 / 5.5, 1).translate(0, y(.85), 0), hex, tint));
  reel(new THREE.BoxGeometry(.05, .12, .2).translate(0, 0, .12), 0x2a2c30);
  reel(new THREE.CylinderGeometry(.13, .13, .2, 16).rotateZ(Math.PI / 2).translate(0, 0, .28), 0xffffff, .9);
  reel(new THREE.CylinderGeometry(.16, .16, .03, 16).rotateZ(Math.PI / 2).translate(.11, 0, .28), 0xc9ccd0);
  reel(new THREE.CylinderGeometry(.16, .16, .03, 16).rotateZ(Math.PI / 2).translate(-.11, 0, .28), 0xc9ccd0);
  reel(new THREE.BoxGeometry(.03, .26, .035).translate(.17, .1, .28), 0xc9ccd0);
  reel(new THREE.SphereGeometry(.045, 8, 6).translate(.2, .22, .28), 0x111111);
  return merge(L, NAMES);
}

export function bobberGeometry() {
  const p = (a) => a.map(([x, y]) => new THREE.Vector2(x, y));
  return merge([
    paint(new THREE.LatheGeometry(p([[.001, .0], [.09, .02], [.155, .1], [.165, .16]]), 18).translate(0, .06, 0), 0xffffff, 1, .28),
    paint(new THREE.LatheGeometry(p([[.165, .0], [.167, .03]]), 18).translate(0, .22, 0), 0x111111),
    paint(new THREE.LatheGeometry(p([[.166, -.16], [.13, -.09], [.05, -.02], [.02, 0]].map(([x, y]) => [x, y + .16])), 18).translate(0, .25, 0), 0xf4efe4, 0, .06),
    paint(new THREE.CylinderGeometry(.014, .014, .34, 6).translate(0, .55, 0), 0xffffff, 1, .5),
    paint(new THREE.CylinderGeometry(.012, .012, .2, 6).translate(0, -.02, 0), 0x333333),
  ], NAMES);
}
function hookGeometry() {
  return merge([
    paint(new THREE.TorusGeometry(.1, .014, 6, 14, Math.PI * 1.25).rotateZ(Math.PI * .9).translate(0, -.16, 0), 0xdfe6ea),
    paint(new THREE.CylinderGeometry(.013, .013, .22, 6).translate(.1, -.05, 0), 0xdfe6ea),
    paint(new THREE.SphereGeometry(.085, 14, 10).scale(.8, 1.25, .8).translate(-.02, -.22, 0), 0xffffff, 1, 1.1), // 发光拟饵，辨认自己的钩
    paint(new THREE.SphereGeometry(.05, 10, 8).translate(.1, .1, 0), 0x777c80),
  ], NAMES);
}

/** 单个玩家的钓具状态，game 层只改这些字段 */
class Rig {
  constructor(slot) {
    this.slot = slot; this.color = new THREE.Color(1, 1, 1); this.show = 0; this.showTo = 0;
    this.base = new THREE.Vector3(); this.rest = new THREE.Vector3(); this.home = new THREE.Vector3();
    this.tip = new THREE.Vector3(); this.label = new THREE.Vector3(); this.bob = new THREE.Vector3(); this.hook = new THREE.Vector3();
    this.bend = new THREE.Vector3(); this.bv = new THREE.Vector3(); this.pull = new THREE.Vector3();
    this.cast = 0;          // 抛竿角度偏移
    this.tension = 0;       // 0 松弛 .. 1 绷紧
    this.bobShow = 1; this.taut = 0;
    this.hl = 0;            // 2 主线 1 辅助线 0 普通
    this.lit = 0; this.pulse = -1; this.warn = 0; this.press = 0; this.star = 0; this.gold = false; this.mini = 1; this.phase = Math.random() * 9;
  }
}

export class Tackle {
  constructor(scene) {
    this.rigs = this.layout();
    if (!scene) return; // 无画面模式：只算竿尖位置
    const bend = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    const rg = rodGeometry(); rg.setAttribute('aBend', bend);
    this.aBend = bend;
    const dyn = (g, m) => {
      const im = new THREE.InstancedMesh(g, m, N);
      im.frustumCulled = false; im.castShadow = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < N; i++) im.setColorAt(i, new THREE.Color(1, 1, 1));
      scene.add(im); return im;
    };
    const bendPars = 'attribute vec3 aBend;', bendV = 'float bt=max(0.,position.y);transformed+=aBend*bt*bt;';
    this.rods = dyn(rg, tinted(new THREE.MeshStandardMaterial({ roughness: .28, metalness: .25, side: THREE.DoubleSide }), false, bendPars, bendV));
    this.bobs = dyn(bobberGeometry(), tinted(new THREE.MeshStandardMaterial({ roughness: .22, side: THREE.DoubleSide }), true));
    this.hooks = dyn(hookGeometry(), tinted(new THREE.MeshStandardMaterial({ roughness: .3, metalness: .2 }), true));

    const lg = new LineSegmentsGeometry();
    this.linePos = new Float32Array(N * SEG * 6); this.lineCol = new Float32Array(N * SEG * 6);
    lg.setPositions(this.linePos); lg.setColors(this.lineCol);
    this.lineGeo = lg;
    this.lineMat = new LineMaterial({ linewidth: 1.7, vertexColors: true, transparent: true, opacity: .85, depthWrite: false });
    this.lines = new LineSegments2(lg, this.lineMat);
    this.lines.frustumCulled = false; this.lines.layers.set(LAYER_CLEAR); this.lines.renderOrder = 4;
    scene.add(this.lines);
  }

  /** 竿尖在画面横向均匀分布、三层错落，名牌不会互相压住 */
  layout() {
    const rigs = [];
    for (let i = 0; i < N; i++) {
      const r = new Rig(i), t = i / (N - 1), x = lerp(-4.0, 4.0, t), row = [1, 0, 2][i % 3];
      const y = TANK.h + 1.75 + row * 1.12 + Math.sin(t * Math.PI) * .35;
      const side = i < 3 ? -1 : i >= N - 3 ? 1 : 0, k = side < 0 ? i : N - 1 - i;
      r.home.set(clamp(x * .93, -3.75, 3.75), TANK.water, [-.5, 1.1, .3, -1.1, 1.6][i % 5]);
      r.rest.set(x, y, -.6);
      if (side) r.base.set(side * (TANK.w / 2 - .07), TANK.h + .1, 1.6 - k * 1.5);
      else r.base.set(lerp(-3.9, 3.9, (i - 3) / (N - 7)) , TANK.h + .1, -TANK.d / 2 + .07);
      rigs.push(r);
    }
    return rigs;
  }

  update(dt, time) {
    const q = this._q ||= new THREE.Quaternion(), qc = this._qc ||= new THREE.Quaternion(), qi = this._qi ||= new THREE.Quaternion();
    const d = this._d ||= new THREE.Vector3(), v = this._v ||= new THREE.Vector3(), ax = this._ax ||= new THREE.Vector3();
    const m = this._m ||= new THREE.Matrix4(), s = this._s ||= new THREE.Vector3();
    let o = 0;
    for (const r of this.rigs) {
      r.show += clamp(r.showTo - r.show, -dt * 2.2, dt * 1.6);
      const vis = r.show > .01, i = r.slot;
      d.copy(r.rest).sub(r.base);
      const L = d.length() * (r.show * r.show * (3 - 2 * r.show));
      d.normalize(); q.setFromUnitVectors(UP, d);
      if (r.cast) { v.copy(r.home).sub(r.base); v.y = 0; ax.crossVectors(UP, v.normalize()); q.premultiply(qc.setFromAxisAngle(ax, r.cast)); }
      // 竿身弯曲：目标方向受拉力决定，弹簧跟随
      const k = 90, c = 9;
      v.copy(r.pull).multiplyScalar(r.tension * 1.9); v.y -= .12;
      const h = Math.min(dt, 1 / 60), steps = Math.max(1, Math.round(dt / h));
      for (let n = 0; n < steps; n++) { r.bv.addScaledVector(ax.copy(v).sub(r.bend), k * h).multiplyScalar(Math.exp(-c * h)); r.bend.addScaledVector(r.bv, h); }
      qi.copy(q).invert(); ax.copy(r.bend).applyQuaternion(qi);
      if (this.aBend) this.aBend.setXYZ(i, ax.x, ax.y / Math.max(L, .1), ax.z);
      r.tip.set(0, L, 0).add(ax).applyQuaternion(q).add(r.base);
      r.label.copy(r.rest).lerp(r.tip, r.showTo ? .3 : 1); // 名牌只跟随一小部分弯曲，避免互相重叠
      if (!this.rods) continue;
      m.compose(r.base, q, s.set(1, Math.max(L, .0001), 1)); if (!vis) m.makeScale(0, 0, 0);
      this.rods.setMatrixAt(i, m);

      const bs = vis ? 1.15 * r.bobShow * r.mini : 0, tilt = Math.sin(time * 1.7 + r.phase) * .12;
      m.makeRotationZ(tilt).scale(s.setScalar(bs)).setPosition(r.bob.x, r.bob.y - .18, r.bob.z); this.bobs.setMatrixAt(i, m);
      m.makeRotationY(time * .5 + r.phase).scale(s.setScalar(vis ? 1.25 * r.mini * (r.star ? 1.35 : 1) : 0)).setPosition(r.hook); this.hooks.setMatrixAt(i, m);
      this.rods.setColorAt(i, r.color);
      this.bobs.setColorAt(i, r.gold ? GOLD : r.color);
      this.hooks.setColorAt(i, r.star ? STAR : r.color);

      // 鱼线：竿尖→浮漂（松弛时下垂）→鱼钩；绷紧时竿尖直连鱼嘴
      const P = this.linePos, C = this.lineCol, A = 12;
      let px = r.tip.x, py = r.tip.y, pz = r.tip.z;
      const end = r.taut ? r.hook : r.bob, sag = (1 - clamp(r.tension * 1.5)) * .55, topY = r.taut ? 0 : .5;
      for (let j = 1; j <= SEG; j++) {
        let x, y, z;
        if (j <= A) { const t = j / A, b = Math.sin(t * Math.PI) * sag; x = lerp(r.tip.x, end.x, t) + b * .25; y = lerp(r.tip.y, end.y + topY, t) - b; z = lerp(r.tip.z, end.z, t); y += r.press * Math.sin(t * Math.PI) * .7; if (r.taut) x += Math.sin(t * 9 + time * 60) * .012 * Math.sin(t * Math.PI); }
        else { const t = (j - A) / (SEG - A); x = lerp(end.x, r.hook.x, t); y = lerp(end.y, r.hook.y + .1, t); z = lerp(end.z, r.hook.z, t); }
        if (!vis) x = y = z = px = py = pz = -50;
        P[o] = px; P[o + 1] = py; P[o + 2] = pz; P[o + 3] = x; P[o + 4] = y; P[o + 5] = z;
        // 平时压暗，咬钩时一段光沿线跑；高张力转警示色
        const base = (y < TANK.water ? .55 : 1) * (r.lit ? 3 : [.34, .75, 1.25][r.hl]);
        for (let e = 0; e < 6; e += 3) {
          const u = (j - 1 + (e ? 1 : 0)) / SEG, g = r.pulse < 0 ? 0 : 5 * Math.exp(-Math.pow((u - r.pulse) / .09, 2));
          C[o + e] = lerp(.4 + r.color.r * .6, 1.6, r.warn) * (base + g); C[o + e + 1] = lerp(.4 + r.color.g * .6, .28, r.warn) * (base + g); C[o + e + 2] = lerp(.4 + r.color.b * .6, .12, r.warn) * (base + g);
        }
        o += 6; px = x; py = y; pz = z;
      }
    }
    if (!this.rods) return;
    this.aBend.needsUpdate = true;
    for (const im of [this.rods, this.bobs, this.hooks]) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
    const ib = this.lineGeo.attributes.instanceStart.data, ic = this.lineGeo.attributes.instanceColorStart.data;
    ib.array.set(this.linePos); ib.needsUpdate = true; ic.array.set(this.lineCol); ic.needsUpdate = true;
  }
}
