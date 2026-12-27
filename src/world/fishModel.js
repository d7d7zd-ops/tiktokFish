import * as THREE from 'three';
import { fbm, noise, lerp, smooth, clamp } from '../core/noise.js';
import { colorTexture, normalTexture } from '../core/textures.js';
import { underwater } from './water.js';

// 图集布局（v 向下）：上半 = 身体，左下 3/4 = 鳍，右下 = 眼
const BODY = 0.78; // 身体占全长比例，其余是尾鳍
const FIN = { x: 0.005, y: 0.51, w: 0.73, h: 0.48 };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/** 覆瓦状鳞片：返回 {h 高度, e 边缘} */
function scales(u, v, nu, nv) {
  const x = u * nu, y = v * nv;
  let best = null;
  for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
    const off = (((i % 2) + 2) % 2) * 0.5, j = Math.round(y - off) + off;
    const d = Math.hypot((x - i) * 0.78, y - j);
    if (d < 0.86 && x >= i - 0.35) { best = { h: 0.35 + 0.65 * d / 0.86, e: smooth(0.62, 0.86, d) }; break; }
  }
  return best || { h: 0.3, e: 0.6 };
}

const PATTERN = {
  silver: (u, v) => { let c = mix([.20, .32, .36], [.80, .86, .86], smooth(.18, .42, v)); c = mix(c, [.95, .96, .94], smooth(.6, .95, v)); return mix(c, [.25, .55, .62], Math.exp(-(((v - .4) / .035) ** 2)) * .5); },
  clown: (u, v) => {
    const w = (noise(v * 5, 3) - .5) * .03, bulge = Math.sin(v * Math.PI);
    let c = mix([.93, .27, .02], [1, .48, .08], smooth(.3, 1, v));
    for (const [p, r] of [[.235 + bulge * .02, .042], [.53 + bulge * .05, .055], [.9, .035]]) {
      const d = Math.abs(u + w - p);
      if (d < r + .017) c = mix([.98, .97, .94], [.03, .02, .02], smooth(r - .005, r + .003, d));
      c = mix(c, [.93, .27, .02], smooth(r + .012, r + .02, d) * (d < r + .025 ? 1 : 0));
    }
    return c;
  },
  yellow: (u, v) => mix([.98, .74, .02], [1, .87, .22], smooth(.2, .8, v) * .8 + noise(u * 30, v * 30) * .2),
  tang: (u, v) => {
    const c = mix([.03, .12, .72], [.08, .30, .95], smooth(.15, .7, v));
    // 标志性的黑色调色板纹
    const n = (noise(u * 9, v * 9) - .5) * .05, arc = .30 + Math.sin(clamp((u - .15) / .8) * Math.PI) * -.10;
    let k = smooth(.10, .07, Math.abs(v + n - arc)) * smooth(.12, .2, u);
    const ex = (u - .5) / .23, ey = (v - .40) / .2, ell = ex * ex + ey * ey;
    k = Math.max(k, smooth(.35, .15, Math.abs(ell - 1)) * smooth(.3, .45, u));
    return mix(c, [.01, .015, .05], k);
  },
  koi: (u, v) => {
    const w = mix([.96, .93, .87], [1, .98, .95], v), y = Math.min(v, 1 - v);
    const n = fbm(u * 5.2 + 3, v * 2.6 + 8, 1, 4);
    let c = mix(w, [.86, .13, .03], smooth(.50, .535, n + (.42 - v) * .28));
    const b = fbm(u * 9 + 40, v * 5, 4, 3);
    return mix(c, [.05, .05, .07], smooth(.64, .67, b + (.3 - v) * .12)) || y;
  },
  bass: (u, v) => {
    let c = mix([.10, .15, .05], [.36, .42, .16], smooth(.05, .4, v)); c = mix(c, [.86, .85, .70], smooth(.52, .8, v));
    const n = fbm(u * 13, v * 7, 3), band = smooth(.10, .03, Math.abs(v - .43 + (n - .5) * .16)) * smooth(.1, .3, u);
    c = mix(c, [.05, .08, .03], band * smooth(.32, .5, fbm(u * 18, 5, 0)) * .95);
    return mix(c, [.06, .09, .03], smooth(.55, .7, n) * (1 - smooth(.3, .55, v)) * .8);
  },
  arowana: (u, v) => { const c = mix([.52, .27, .05], [1, .66, .16], smooth(.05, .35, v)); return mix(c, [1, .84, .48], smooth(.6, 1, v)); },
  shark: (u, v) => mix([.30, .34, .38], [.93, .93, .90], smooth(.50, .60, v + (fbm(u * 8, v * 4) - .5) * .07 - (u > .5 ? .03 : 0))),
};
const FINCOL = {
  silver: (t) => [.62, .70, .68], clown: (t) => mix([1, .45, .05], [.02, .02, .02], smooth(.80, .9, t)),
  yellow: () => [1, .82, .1], tang: (t) => mix([.05, .2, .85], [.01, .01, .05], smooth(.75, .9, t)),
  koi: (t) => mix([.95, .55, .42], [1, .95, .9], smooth(0, .5, t)), bass: (t) => mix([.30, .33, .14], [.42, .40, .22], t),
  arowana: (t) => mix([.95, .55, .12], [.85, .25, .05], t), shark: (t) => mix([.33, .37, .41], [.03, .03, .035], smooth(.74, .82, t)),
};

function texture(key, sp) {
  const n = sp.tex || 512, [nu, nv] = sp.scale || [46, 24], pat = PATTERN[sp.pattern], fin = FINCOL[sp.pattern];
  return colorTexture(n, n, (x, y) => {
    if (y < 0.5) {
      const u = x, v = y * 2;
      let c = pat(u, v);
      const k = 0.88 + fbm(u * 40, v * 22, 7, 2) * 0.24;
      c = mul(c, k);
      if (!sp.smooth) {
        const s = scales(u, v, nu, nv), body = smooth(.2, .27, u);
        c = mul(c, 1 - s.e * body * (sp.pattern === 'arowana' ? .62 : .30));
        if (sp.pattern === 'arowana') c = mix(c, [1, .86, .5], (1 - s.e) * body * .35);
      }
      // 鳃盖
      const gx = .205 + Math.sin(v * Math.PI) * .035, g = Math.exp(-(((u - gx) / .007) ** 2)) * smooth(.22, .35, v) * smooth(.95, .8, v);
      if (sp.smooth) for (let i = 0; i < 5; i++) c = mul(c, 1 - .6 * Math.exp(-(((u - .235 - i * .016) / .0028) ** 2)) * smooth(.3, .36, v) * smooth(.62, .55, v));
      else c = mul(c, 1 - g * .6);
      // 嘴
      const my = sp.smooth ? .74 : .56 - u * 1.2 * (sp.pattern === 'arowana' ? 2.4 : -1), ml = sp.pattern === 'bass' ? .11 : sp.smooth ? .1 : .05;
      c = mul(c, 1 - .8 * Math.exp(-(((v - my) / .022) ** 2)) * smooth(ml, ml * .7, u));
      return [...c, 1];
    }
    if (x < 0.74) {
      const t = clamp((x - FIN.x) / FIN.w), s = clamp((y - FIN.y) / FIN.h);
      const ray = Math.pow(Math.abs(Math.sin(s * 34 + Math.sin(t * 3) * .4)), 3), seg = noise(s * 60, t * 26);
      const solid = sp.smooth ? 1 : 0;
      const edge = 1 - smooth(.93 - noise(s * 26, 2) * .12, 1, t);
      const a = solid ? 1 : edge * lerp(1, .42 + ray * .5, smooth(.05, .5, t));
      return [...mul(fin(t), solid ? 1 : .62 + ray * .42 + seg * .08), a];
    }
    // 眼：瞳孔 / 虹膜 / 眼圈
    const r = Math.hypot((x - .87) / .125, (y - .63) / .125);
    const iris = sp.smooth ? [.55, .56, .45] : sp.pattern === 'arowana' ? [.85, .25, .06] : [.85, .66, .22];
    return r < .52 ? [.005, .005, .01, 1] : [...mix(mul(iris, .7 + noise(x * 180, y * 180) * .5), [.03, .03, .03], smooth(.85, 1, r)), 1];
  });
}

let normalMaps = {};
function normals(sp) {
  const [nu, nv] = sp.scale || [46, 24], key = nu + (sp.smooth ? 's' : '');
  return normalMaps[key] ||= normalTexture(1024, 1024, (x, y) => {
    if (y < 0.5) {
      const u = x, v = y * 2, gx = .205 + Math.sin(v * Math.PI) * .035;
      const gill = smooth(gx + .012, gx - .004, u) * 1.3 * smooth(.2, .3, v);
      return sp.smooth ? noise(u * 300, v * 160) * .15 : scales(u, v, nu, nv).h * smooth(.2, .27, u) * 1.1 + gill + noise(u * 60, v * 40) * .12;
    }
    if (x < 0.74) return Math.abs(Math.sin(clamp((y - FIN.y) / FIN.h) * 34)) * .8;
    return 0;
  }, sp.scale ? 3.2 : 2.2);
}

function sampler(profile) { // Catmull-Rom 插值体型曲线
  return (u, k) => {
    let i = 0; while (i < profile.length - 2 && u > profile[i + 1][0]) i++;
    const p1 = profile[i], p2 = profile[i + 1], p0 = profile[i - 1] || p1, p3 = profile[i + 2] || p2;
    const h = p2[0] - p1[0], t = (u - p1[0]) / h;
    const m1 = (p2[k] - p0[k]) / (p2[0] - p0[0]) * h, m2 = (p3[k] - p1[k]) / (p3[0] - p1[0]) * h;
    const t2 = t * t, t3 = t2 * t;
    return Math.max(.002, (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m2);
  };
}

/** 头朝 +X、背朝 +Y、体长 1 的鱼。aPart: x=鳍摆动权重 y=是否眼睛 */
export function fishGeometry(sp) {
  const pos = [], uv = [], part = [], idx = [];
  const at = sampler(sp.profile), X = (u) => .5 - u * BODY;
  const NU = sp.tex ? 40 : 28, NR = sp.tex ? 24 : 18;
  // 身体放样
  for (let i = 0; i <= NU; i++) {
    const s = i / NU, u = s < .25 ? Math.pow(s / .25, 1.7) * .16 : lerp(.16, 1, (s - .25) / .75);
    const a = at(u, 1), b = at(u, 2), w = at(u, 3);
    for (let j = 0; j <= NR; j++) {
      const th = j / NR * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      // 腹背略收尖的截面
      const wz = Math.sign(sn) * Math.pow(Math.abs(sn), 1.12) * w;
      pos.push(X(u), c > 0 ? c * a : c * b, wz);
      const v = th <= Math.PI ? th / Math.PI : 2 - th / Math.PI;
      uv.push(lerp(.002, .998, u), lerp(.004, .494, v)); part.push(0, 0);
    }
  }
  const R = NR + 1;
  for (let i = 0; i < NU; i++) for (let j = 0; j < NR; j++) { const a = i * R + j, b = a + R; idx.push(a, b, a + 1, a + 1, b, b + 1); }

  // 鳍：fn(s,t) → [x,y,z]，s 沿基线，t 沿鳍条
  const fin = (ns, nt, fn, flap = 0) => {
    const o = pos.length / 3;
    for (let i = 0; i <= ns; i++) for (let j = 0; j <= nt; j++) {
      const s = i / ns, t = j / nt; pos.push(...fn(s, t));
      uv.push(FIN.x + t * FIN.w, FIN.y + s * FIN.h); part.push(flap * t, 0);
    }
    for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) { const a = o + i * (nt + 1) + j, b = a + nt + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  const F = sp.fins;
  { // 尾鳍 [长度, 分叉深度, 展开角, 圆度]
    const [len, fork, ang, round] = F.tail, h = at(1, 1) * .9;
    fin(16, 6, (s, t) => {
      const k = s * 2 - 1, up = sp.smooth && k > 0 ? 1.25 : sp.smooth ? .78 : 1; // 鲨鱼上叶更长
      const l = len * up * (1 - fork * (1 - Math.pow(Math.abs(k), 1.15))) * (1 - round * .25 * k * k), th = k * ang * (.75 + .25 * t);
      return [X(.985) - Math.cos(th) * l * t, k * h + Math.sin(th) * l * t, 0];
    }, .12);
  }
  const strip = (f, sign) => { // 背/臀鳍 [u0,u1,高,后掠]
    if (!f) return;
    const [u0, u1, hgt, sweep] = f;
    fin(12, 4, (s, t) => {
      const u = lerp(u0, u1, s), base = at(u, sign > 0 ? 1 : 2) * .9;
      const shape = sp.smooth ? Math.pow(1 - s, .9) * (s < .02 ? .8 : 1) : Math.pow(Math.sin(Math.min(1, s * 1.6 + .12) * Math.PI * .5), .8) * (1 - s * .45) * (sp.pattern === 'arowana' ? .6 + s * .7 : 1);
      return [X(u) - sweep * hgt * t * (sp.smooth ? 1 : .5 + s), sign * (base + hgt * shape * t), Math.sin(s * 9) * .003 * t];
    }, .05);
  };
  strip(F.dorsal, 1); strip(F.dorsal2, 1); strip(F.anal, -1);
  for (const side of [1, -1]) {
    const pf = (u, yk, len, spread, down) => {
      const bx = X(u), by = -at(u, 2) * yk, bz = at(u, 3) * (yk > .8 ? .45 : .88);
      fin(6, 4, (s, t) => {
        const a = lerp(-.25, spread, s), l = len * t * (1 - s * .35);
        return [bx - s * .035 - Math.cos(a) * l * .8, by - s * .02 - Math.sin(a + down) * l * .62, side * (bz + l * .55)];
      }, .5 * side);
    };
    pf(.27, sp.smooth ? .55 : .35, F.pect, .9, sp.smooth ? .15 : .1);
    pf(sp.smooth ? .66 : .45, .92, F.pect * (sp.smooth ? .4 : .62), .8, .9);
    // 眼球
    const eu = sp.smooth ? .09 : .095, er = sp.smooth ? .0095 : sp.pattern === 'arowana' ? .0135 : sp.tex ? .0125 : .019;
    const ew = at(eu, 3) * .93, ey = at(eu, 1) * (sp.smooth ? .1 : .32), o = pos.length / 3;
    for (let i = 0; i <= 5; i++) for (let j = 0; j <= 12; j++) {
      const p = i / 5 * 1.45, a = j / 12 * Math.PI * 2, r = Math.sin(p);
      pos.push(X(eu) + Math.cos(a) * r * er, ey + Math.sin(a) * r * er, side * (ew - er * .28 + Math.cos(p) * er * .62));
      uv.push(.87 + Math.cos(a) * r * .118, .63 + Math.sin(a) * r * .118); part.push(0, 1);
    }
    for (let i = 0; i < 5; i++) for (let j = 0; j < 12; j++) {
      const a = o + i * 13 + j, b = a + 13;
      side > 0 ? idx.push(a, b, a + 1, a + 1, b, b + 1) : idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // 环形接缝处法线取平均
  const n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i <= NU; i++) {
    const p = i * R, q = p + NR;
    a.fromBufferAttribute(n, p).add(b.fromBufferAttribute(n, q)).normalize();
    n.setXYZ(p, a.x, a.y, a.z); n.setXYZ(q, a.x, a.y, a.z);
  }
  return g;
}

const SWIM_PARS = 'attribute vec2 aPart;attribute vec4 aSwim;varying float vEye;varying float vGlow;';
// aSwim: 相位, 幅度, 转弯弯曲, 发光
const SWIM = `
  float bx=.5-position.x;
  float wv=.10+smoothstep(.25,1.05,bx)*.9;
  float an=aSwim.x-bx*5.2;
  float sw=aSwim.y*wv*sin(an);
  float ds=aSwim.y*wv*cos(an)*5.2;           // d(offset)/dx，用于修正法线
  float cv=aSwim.z*(bx-.3)*(bx-.3);`;

export function fishMaterial(key, sp) {
  const m = new THREE.MeshStandardMaterial({
    map: texture(key, sp), normalMap: normals(sp), roughness: sp.smooth ? .55 : .34, metalness: sp.metal,
    side: THREE.DoubleSide, alphaToCoverage: true, transparent: false,
  });
  m.normalScale.set(.75, .75);
  return underwater(m, {
    vertexPars: SWIM_PARS,
    normal: SWIM + 'objectNormal=normalize(vec3(objectNormal.x-(ds-aSwim.z*2.*(bx-.3))*objectNormal.z,objectNormal.y,objectNormal.z));',
    vertex: `transformed.z+=sw+cv;
      transformed.z+=aPart.x*(sin(aSwim.x*.8+position.x*9.+position.y*14.)*.10);
      transformed.y+=abs(aPart.x)*sin(aSwim.x*.55)*.05*step(.2,abs(aPart.x));
      vEye=aPart.y;vGlow=aSwim.w;`,
    fragPars: 'varying float vEye;varying float vGlow;',
    frag: `float gild=step(1.5,vGlow);float glo=vGlow-gild*2.;
      if(gild>.5){float lum=dot(outgoingLight,vec3(.35,.5,.15));outgoingLight=vec3(1.,.62,.13)*(lum*1.9+.10)+vec3(1.,.8,.35)*pow(max(0.,normal.y),3.)*.35;} // 金鳞外观
      outgoingLight+=diffuseColor.rgb*(1.-vEye)*(.10+glo*.8);
      if(vEye>.5)outgoingLight=diffuseColor.rgb*.5+vec3(1.)*pow(max(0.,dot(normal,normalize(vec3(-.35,.6,.75)))),60.)*1.6;`,
    causticGain: .8,
  });
}
