import * as THREE from 'three';
import { TANK } from '../config.js';
import { LAYER_CLEAR } from '../core/stage.js';
import { colorTexture, normalTexture, merge, paint } from '../core/textures.js';
import { fbm, noise, lerp, smooth } from '../core/noise.js';
import { underwater } from './water.js';

const { w: W, d: D, h: H, water: L, sand: S, glass: G } = TANK;
const rnd = (a, b) => a + Math.random() * (b - a);

export const sandHeight = (x, z) =>
  S + (fbm(x * 0.45 + 9, z * 0.6 + 3) - 0.5) * 0.9 + smooth(-0.5, -3, z) * 0.55;

export function buildTank(scene, water) {
  const group = new THREE.Group();
  scene.add(group);
  buildGlass(group, water);
  buildBed(group);
  buildRocks(group);
  buildPlants(group);
  return group;
}

function buildGlass(group, water) {
  // 顶/底金属包边
  const metal = new THREE.MeshStandardMaterial({ color: 0x3c4044, metalness: 0.85, roughness: 0.42 });
  const bars = [];
  for (const [y, h, t] of [[H, 0.26, 0.3], [-0.16, 0.34, 0.34]]) {
    for (const s of [-1, 1]) {
      bars.push(new THREE.BoxGeometry(W + t, h, t).translate(0, y, s * (D / 2 - G / 2)));
      bars.push(new THREE.BoxGeometry(t, h, D).translate(s * (W / 2 - G / 2), y, 0));
    }
  }
  const frame = new THREE.Mesh(merge(bars), metal);
  frame.castShadow = frame.receiveShadow = true;
  group.add(frame);

  // 背膜与侧壁：不透明，靠水体函数得到渐变
  const wall = underwater(new THREE.MeshStandardMaterial({ color: 0x1d5f6b, roughness: 0.9 }), { causticGain: 0.35 });
  const iw = W - G * 2, id = D - G * 2;
  const back = new THREE.PlaneGeometry(iw, L).translate(0, L / 2, -id / 2);
  const l = new THREE.PlaneGeometry(id, L).rotateY(Math.PI / 2).translate(-iw / 2, L / 2, 0);
  const r = new THREE.PlaneGeometry(id, L).rotateY(-Math.PI / 2).translate(iw / 2, L / 2, 0);
  group.add(new THREE.Mesh(merge([back, l, r]), wall));

  // 玻璃：只画反射（加性），折射对正面观看几乎不可见，省掉 transmission
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uEnv: water.surfMat.uniforms.uEnv, uEnvRot: water.surfMat.uniforms.uEnvRot },
    vertexShader: `varying vec3 vP,vN;varying vec2 vU;void main(){vU=uv;vP=(modelMatrix*vec4(position,1.)).xyz;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`,
    fragmentShader: `uniform sampler2D uEnv;uniform float uEnvRot;varying vec3 vP,vN;varying vec2 vU;
    vec3 env(vec3 d){float a=atan(d.z,d.x)+uEnvRot;return texture2D(uEnv,vec2(a*.159155+.5,asin(clamp(d.y,-1.,1.))*.31831+.5)).rgb;}
    void main(){vec3 V=normalize(cameraPosition-vP);vec3 n=normalize(vN);
      float nv=abs(dot(n,V));float F=.035+.965*pow(1.-nv,5.);
      vec3 c=min(env(reflect(-V,n)),vec3(2.))*F;
      // 斜向柔光窗反射，给大面积玻璃一点体积
      float q=vP.x*.75+vP.y*.55;
      float s=smoothstep(-2.7,-2.45,q)*smoothstep(-1.45,-1.7,q)+.55*smoothstep(-1.1,-1.,q)*smoothstep(-.65,-.75,q);
      c+=vec3(.75,.85,1.)*s*.030*smoothstep(0.,6.,vP.y);
      gl_FragColor=vec4(c,.03);}`,
  });
  const panes = new THREE.Mesh(merge([
    new THREE.PlaneGeometry(W, H).translate(0, H / 2, D / 2),
    new THREE.PlaneGeometry(D, H).rotateY(Math.PI / 2).translate(W / 2, H / 2, 0),
    new THREE.PlaneGeometry(D, H).rotateY(-Math.PI / 2).translate(-W / 2, H / 2, 0),
    new THREE.PlaneGeometry(W, H - L).translate(0, (H + L) / 2, -D / 2),
  ]), mat);
  panes.layers.set(LAYER_CLEAR); panes.renderOrder = 6;
  group.add(panes);

  // 竖向玻璃棱：厚玻璃边缘特有的青绿色
  const edge = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    edge.push(new THREE.BoxGeometry(G, H, G).translate(sx * (W / 2 - G / 2), H / 2, sz * (D / 2 - G / 2)));
  const em = new THREE.Mesh(merge(edge), new THREE.MeshStandardMaterial({
    color: 0x9fe8d8, emissive: 0x1f8f86, emissiveIntensity: 0.5, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false,
  }));
  em.layers.set(LAYER_CLEAR); em.renderOrder = 5;
  group.add(em);
}

function buildBed(group) {
  const map = colorTexture(512, 512, (u, v) => {
    const g = noise(u * 240, v * 240) * 0.5 + noise(u * 120, v * 120, 5) * 0.5, b = fbm(u * 7, v * 7, 2);
    const k = 0.55 + g * 0.55, dark = noise(u * 190, v * 190, 9) > 0.8 ? 0.55 : 1;
    return [0.80 * k * dark * lerp(0.8, 1.1, b), 0.68 * k * dark * lerp(0.8, 1.06, b), 0.50 * k * dark];
  }, { repeat: true });
  const nrm = normalTexture(512, 512, (u, v) => noise(u * 170, v * 170) + noise(u * 80, v * 80, 3), 1.4, { repeat: true });
  map.repeat.set(3, 2); nrm.repeat.set(3, 2);
  const g = new THREE.PlaneGeometry(W - G * 2, D - G * 2, 64, 40).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, sandHeight(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const mat = underwater(new THREE.MeshStandardMaterial({ map, normalMap: nrm, roughness: 1 }), { causticGain: 1.5 });
  const bed = new THREE.Mesh(g, mat);
  bed.receiveShadow = true;
  group.add(bed);

  // 贴着正面玻璃能看到的沙层剖面
  const n = 60, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const x = (i / n - 0.5) * (W - G * 2), z = D / 2 - G;
    pos.push(x, 0, z, x, sandHeight(x, z), z);
    uv.push(x / 4, 0, x / 4, 0.3);
    if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const f = new THREE.BufferGeometry();
  f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  f.setIndex(idx); f.computeVertexNormals();
  group.add(new THREE.Mesh(f, mat));

  // 小卵石
  const pg = new THREE.IcosahedronGeometry(1, 1);
  const N = 150, peb = new THREE.InstancedMesh(pg, underwater(new THREE.MeshStandardMaterial({ roughness: 0.75 })), N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const x = rnd(-4.4, 4.4), z = rnd(-2.6, 2.75), s = 0.04 + Math.pow(Math.random(), 3) * 0.16;
    m.compose(new THREE.Vector3(x, sandHeight(x, z) + s * 0.1, z), q.setFromEuler(e.set(0, rnd(0, 6), rnd(-0.2, 0.2))), new THREE.Vector3(s, s * rnd(0.45, 0.7), s * rnd(0.7, 1)));
    peb.setMatrixAt(i, m);
    peb.setColorAt(i, c.setHSL(rnd(0.05, 0.13), rnd(0.05, 0.3), rnd(0.15, 0.55)));
  }
  peb.receiveShadow = true;
  group.add(peb);
}

/** 用噪声把球体削成岩石 */
function rock(x, z, r, sy, seed, lift = 0) {
  const g = new THREE.IcosahedronGeometry(1, 14), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    // 几个随机切面 → 明显的石头棱面
    let k = 1;
    for (let j = 0; j < 9; j++) {
      const a = noise(seed * 3.1 + j * 7.7) * 6.28, b = noise(seed * 5.3 + j * 3.9) * 2 - 0.7;
      const n = new THREE.Vector3(Math.cos(a), b, Math.sin(a)).normalize();
      const d = v.dot(n), cut = 0.66 + noise(j * 9.1 + seed) * 0.22;
      if (d > 0) k = Math.min(k, cut / d);
    }
    k *= 0.93 + fbm(v.x * 2 + seed, v.y * 2, v.z * 2) * 0.2 + fbm(v.x * 9 + seed, v.y * 9, v.z * 9, 3) * 0.07;
    p.setXYZ(i, v.x * r * k, v.y * r * sy * k, v.z * r * k);
  }
  const col = new Float32Array(p.count * 3);
  // 非索引几何重新求平滑法线：按位置焊接
  const map = new Map(), nrm = new Float32Array(p.count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    b.sub(a); c.sub(a); b.cross(c);
    for (let j = 0; j < 3; j++) { const q = key(i + j); (map.get(q) || map.set(q, new THREE.Vector3()).get(q)).add(b); }
  }
  for (let i = 0; i < p.count; i++) {
    v.copy(map.get(key(i))).normalize().toArray(nrm, i * 3);
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
    const n1 = fbm(X * 2.2 + seed, Y * 2.2, Z * 2.2), n2 = fbm(X * 8, Y * 8 + seed, Z * 8, 3);
    const moss = smooth(0.45, 0.8, v.y * 0.7 + n1 * 0.6);      // 朝上的面长青苔
    const base = 0.10 + n1 * 0.16 + n2 * 0.12;
    col[i * 3] = lerp(base * 1.05, 0.07 + n2 * 0.08, moss * .85);
    col[i * 3 + 1] = lerp(base * 0.98, 0.125 + n2 * 0.12, moss * .85);
    col[i * 3 + 2] = lerp(base * 0.9, 0.04, moss * .85);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g.translate(x, sandHeight(x, z) + r * sy * 0.42 + lift, z);
}

function wood() { // 沉木：带噪声半径的扭曲管
  const list = [];
  const branch = (pts, r0, r1, seed) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(c, 60, 1, 14), p = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3(), o = new THREE.Vector3();
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = uv.getX(i), a = uv.getY(i) * Math.PI * 2;
      c.getPointAt(t, o); v.fromBufferAttribute(p, i).sub(o);
      const groove = noise(Math.cos(a) * 3 + seed, Math.sin(a) * 3, t * 5);
      const r = lerp(r0, r1, Math.pow(t, 0.8)) * (0.72 + groove * 0.55);
      v.multiplyScalar(r).add(o); p.setXYZ(i, v.x, v.y, v.z);
      const k = 0.06 + groove * 0.16;
      col.set([k * 1.25, k * 0.8, k * 0.5], i * 3);
    }
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    list.push(g);
  };
  branch([[-4.0, 0.6, -1.5], [-2.7, 1.7, -1.6], [-1.5, 2.6, -1.5], [-0.3, 4.1, -1.9], [0.3, 5.3, -1.7]], 0.42, 0.06, 1);
  branch([[-1.7, 2.4, -1.5], [-1.0, 2.7, -0.7], [0.1, 3.3, -0.3], [1.1, 3.4, -0.5]], 0.22, 0.04, 5);
  branch([[-2.7, 1.6, -1.6], [-3.0, 2.8, -1.4], [-3.6, 4.0, -1.7]], 0.22, 0.04, 9);
  return list;
}

function buildRocks(group) {
  const g = merge([
    rock(-3.3, -1.7, 1.25, 1.0, 3), rock(-2.0, -2.1, 0.8, 0.8, 8), rock(3.1, -1.6, 1.5, 1.25, 12),
    rock(1.9, -0.7, 0.72, 0.7, 21), rock(3.9, 0.3, 0.6, 0.75, 33), rock(-3.9, 0.7, 0.5, 0.65, 40),
    ...wood(),
  ], ['position', 'normal', 'color']);
  const m = new THREE.Mesh(g, underwater(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { causticGain: 1.2 }));
  m.castShadow = m.receiveShadow = true;
  group.add(m);
}

function buildPlants(group) {
  // 形变：越往上摆幅越大，每株相位来自世界位置
  const sway = `
    float ph=instanceMatrix[3].x*1.3+instanceMatrix[3].z*2.1;
    float k=position.y*position.y;
    transformed.x+=(sin(uTime*.8+ph+position.y*3.)*.11+sin(uTime*.43+ph*2.)*.10)*k/length(instanceMatrix[0].xyz)*length(instanceMatrix[1].xyz)*.55;
    transformed.z+=cos(uTime*.67+ph+position.y*2.)*.08*k/length(instanceMatrix[0].xyz)*length(instanceMatrix[1].xyz)*.5;`;
  const mk = (geo, list, rough = 0.55) => {
    const mat = underwater(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: rough }), {
      vertex: sway, causticGain: 1.3,
      frag: 'outgoingLight+=diffuseColor.rgb*vec3(.5,.62,.25)*.55*exp(-(uBoxMax.y-vWp.y)*.12);', // 叶片透光
    });
    const im = new THREE.InstancedMesh(geo, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    list.forEach((p, i) => {
      m.compose(new THREE.Vector3(p.x, sandHeight(p.x, p.z) - 0.06, p.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.r), new THREE.Vector3(p.s, p.h, p.s));
      im.setMatrixAt(i, m); im.setColorAt(i, c.set(p.c));
    });
    im.castShadow = true;
    group.add(im);
  };
  const cluster = (cx, cz, rad, n, f) => Array.from({ length: n }, () => {
    const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * rad;
    return { x: Math.max(-4.4, Math.min(4.4, cx + Math.cos(a) * r)), z: Math.max(-2.7, Math.min(2.6, cz + Math.sin(a) * r * 0.5)), r: rnd(0, 6.28), ...f() };
  });

  // 苦草：带弯曲的长叶
  const blade = new THREE.PlaneGeometry(0.17, 1, 2, 12).translate(0, 0.5, 0);
  shade(blade, (y, x) => { const w = Math.sin(Math.min(1, y * 5 + 0.35) * 1.57) * Math.pow(1 - y, 0.35); return { w, z: Math.abs(x) * 0.35 + y * y * 0.35, k: 0.45 + y * 0.75 }; });
  mk(blade, [
    ...cluster(-4.0, -2.3, 0.9, 34, () => ({ h: rnd(3.2, 6.1), s: rnd(0.8, 1.3), c: ['#3f8a2c', '#5a9e35', '#2f7530'][rnd(0, 3) | 0] })),
    ...cluster(3.9, -2.4, 0.9, 34, () => ({ h: rnd(2.8, 6.2), s: rnd(0.8, 1.3), c: ['#4a8f2e', '#6cab3a', '#357a34'][rnd(0, 3) | 0] })),
    ...cluster(1.2, -2.5, 0.8, 16, () => ({ h: rnd(1.6, 4.2), s: rnd(0.7, 1.1), c: '#4f9534' })),
    ...cluster(0, 2.3, 4.4, 40, () => ({ h: rnd(0.25, 0.7), s: rnd(0.35, 0.6), c: '#6fae3c' })),       // 前景矮草
  ]);

  // 有茎水草：茎 + 成对叶片，红绿两种
  const parts = [paintY(new THREE.CylinderGeometry(0.018, 0.028, 1, 5, 10).translate(0, 0.5, 0), 0.5)];
  for (let i = 0; i < 30; i++) {
    const y = 0.06 + (i / 30) * 0.94, a = i * 2.4, s = 0.34 * (0.5 + Math.sin(Math.min(1, y * 1.15) * 2.7) * 0.6);
    const leaf = new THREE.PlaneGeometry(0.15, 1, 2, 4).translate(0, 0.5, 0);
    shade(leaf, (t, x) => ({ w: Math.sin(Math.min(1, t * 1.02) * Math.PI * 0.94 + 0.12), z: Math.abs(x) * 0.6 - t * t * 0.35, k: 0.6 + y * 0.8 }));
    leaf.scale(s * 2.2, s, s);
    // 茎整体会被实例按 y 拉伸，先把叶片高度压回去
    leaf.rotateX(1.05).rotateY(a).scale(1, 0.32, 1).translate(0, y, 0);
    parts.push(leaf);
  }
  const stem = merge(parts, ['position', 'normal', 'color']);
  mk(stem, [
    ...cluster(-2.7, -2.4, 0.9, 11, () => ({ h: rnd(1.8, 3.8), s: rnd(0.8, 1.2), c: ['#c23a2c', '#d2552f', '#a92c33'][rnd(0, 3) | 0] })),
    ...cluster(2.6, -2.5, 0.8, 9, () => ({ h: rnd(2.2, 4.4), s: rnd(0.8, 1.2), c: ['#5fa53a', '#87b843'][rnd(0, 2) | 0] })),
    ...cluster(4.2, -0.9, 0.35, 6, () => ({ h: rnd(1.2, 2.6), s: rnd(0.7, 1), c: '#cc4330' })),
    ...cluster(-4.25, -0.3, 0.3, 6, () => ({ h: rnd(1.0, 2.4), s: rnd(0.7, 1), c: '#79b040' })),
  ]);
}

function shade(g, fn) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = fn(p.getY(i), p.getX(i));
    p.setX(i, p.getX(i) * r.w); p.setZ(i, r.z);
    c.fill(r.k, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
}
const paintY = (g, k) => paint(g, new THREE.Color(k, k, k));
