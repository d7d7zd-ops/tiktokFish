import * as THREE from 'three';

/** 逐像素生成颜色贴图。fn(u,v) => [r,g,b,a?]，sRGB 0..1 */
export function colorTexture(w, h, fn, { repeat = false, srgb = true } = {}) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const c = fn((x + 0.5) / w, (y + 0.5) / h);
      d[i] = Math.max(0, Math.min(1, c[0])) * 255;
      d[i + 1] = Math.max(0, Math.min(1, c[1])) * 255;
      d[i + 2] = Math.max(0, Math.min(1, c[2])) * 255;
      d[i + 3] = c.length > 3 ? Math.max(0, Math.min(1, c[3])) * 255 : 255;
    }
  return finish(d, w, h, repeat, srgb);
}

/** 由高度函数生成切线空间法线贴图 */
export function normalTexture(w, h, fn, strength = 2, { repeat = false } = {}) {
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = fn((x + 0.5) / w, (y + 0.5) / h);
  const d = new Uint8Array(w * h * 4);
  const at = (x, y) => repeat
    ? H[((y + h) % h) * w + ((x + w) % w)]
    : H[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const ny = (at(x, y - 1) - at(x, y + 1)) * strength;
      const l = 1 / Math.hypot(nx, ny, 1);
      d[i] = (nx * l * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * l * 0.5 + 0.5) * 255;
      d[i + 2] = (l * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  return finish(d, w, h, repeat, false);
}

function finish(d, w, h, repeat, srgb) {
  const t = new THREE.DataTexture(d, w, h);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** 合并若干几何体（统一为非索引），保留指定属性 */
export function merge(list, names = ['position', 'normal', 'uv']) {
  const gs = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = gs.find((g) => g.attributes[n]).attributes[n].itemSize;
    const total = gs.reduce((s, g) => s + g.attributes.position.count, 0);
    const a = new Float32Array(total * size);
    let o = 0;
    for (const g of gs) {
      if (g.attributes[n]) a.set(g.attributes[n].array, o);
      o += g.attributes.position.count * size;
    }
    out.setAttribute(n, new THREE.BufferAttribute(a, size));
  }
  return out;
}

/** 给整块几何填常量顶点属性：底色 color 与 aTint（受玩家颜色影响的程度） */
export function paint(g, hex, tint = 0, emissive = 0) {
  const n = g.attributes.position.count, c = new THREE.Color(hex);
  const col = new Float32Array(n * 3), t = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { c.toArray(col, i * 3); t[i * 2] = tint; t[i * 2 + 1] = emissive; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aTint', new THREE.BufferAttribute(t, 2));
  return g;
}
