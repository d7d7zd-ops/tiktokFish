import * as THREE from 'three';
import { TANK } from '../config.js';
import { SPECIES } from '../game/species.js';
import { fishGeometry, fishMaterial } from './fishModel.js';
import { clamp, lerp } from '../core/noise.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const B = { x: TANK.w / 2 - 0.75, y0: TANK.sand + 0.9, y1: TANK.water - 0.65, z0: -1.55, z1: 2.15 };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX'), _s = new THREE.Vector3(), _v = new THREE.Vector3();

/** 鱼的状态：swim 自由游 / lure 冲向鱼钩 / hooked 被钓住 / air 出水 */
class Fish {
  constructor(key) {
    this.key = key; this.sp = SPECIES[key];
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.goal = new THREE.Vector3();
    this.reset(true);
  }
  reset(first) {
    this.size = rnd(...this.sp.size);
    this.k = clamp((this.size - this.sp.size[0]) / (this.sp.size[1] - this.sp.size[0]));
    this.weight = lerp(...this.sp.weight, clamp(this.k * 0.8 + Math.random() * 0.2));
    this.mode = 'swim'; this.owner = null; this.settled = false; this.gold = false; this.fade = first ? 1 : 0; this.fadeTo = 1; this.glow = 0;
    this.phase = rnd(0, 6); this.bend = 0; this.pitch = 0; this.roll = 0; this.amp = 0.05;
    this.yaw = Math.random() < 0.5 ? 0 : Math.PI;
    this.wait = first ? rnd(0, 3) : 0;
    this.pos.set(rnd(-B.x, B.x), rnd(B.y0, B.y1), rnd(B.z0, B.z1));
    if (!first) this.pos.set(rnd(-2, 2), B.y0 + rnd(0, 1), B.z0);
    this.pick();
  }
  pick() {
    const m = this.size * 0.4;
    this.goal.set(rnd(-B.x + m, B.x - m), rnd(B.y0 + m * .4, B.y1 - m * .3), rnd(B.z0, B.z1));
    // 侧身横穿更好看：多数时候换到对侧
    if (Math.random() < 0.7) this.goal.x = -Math.sign(this.pos.x || 1) * (B.x - m) * rnd(.4, 1); // 目标偏两侧，避免全挤在中间
    this.cruise = rnd(0.45, 0.95) * (0.8 + this.size * 0.22);
    this.wait = rnd(4, 9);
  }
  /** 嘴的位置（世界坐标） */
  mouth(out) {
    const c = Math.cos(this.pitch);
    return out.set(Math.cos(this.yaw) * c, Math.sin(this.pitch), -Math.sin(this.yaw) * c).multiplyScalar(this.size * 0.5).add(this.pos);
  }
}

export class School {
  /** scene 为空时只跑鱼群逻辑（测试用） */
  constructor(scene) {
    this.fish = []; this.meshes = {};
    for (const [key, sp] of Object.entries(SPECIES)) for (let i = 0; i < sp.count; i++) this.fish.push(new Fish(key));
    if (!scene) return;
    for (const [key, sp] of Object.entries(SPECIES)) {
      const cap = Math.max(sp.count, 1) + (key === 'koi' ? 7 : 1); // 锦鲤多留几个给练习鱼
      const g = fishGeometry(sp), a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aSwim', a);
      const im = new THREE.InstancedMesh(g, fishMaterial(key, sp), cap);
      im.frustumCulled = false; im.castShadow = true; im.count = 0;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(im); this.meshes[key] = im;
    }
  }

  spawn(key) { const f = new Fish(key); f.fade = 0; f.pos.set(0, 1.8, -1.4); this.fish.push(f); return f; }
  remove(f) { const i = this.fish.indexOf(f); if (i >= 0) this.fish.splice(i, 1); }
  /** 钓走后：普通鱼补充新个体，鱼王直接消失 */
  recycle(f) { if (f.sp.boss) this.remove(f); else f.reset(false); }

  update(dt) {
    const F = this.fish;
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      f.fade += clamp(f.fadeTo - f.fade, -dt * 2.5, dt * 1.2);
      if (f.mode === 'air') { f.phase += dt * 26; f.amp = lerp(f.amp, .09, dt * 6); f.bend *= .9; continue; }
      let speed = f.cruise, turn = 1.6;
      if (f.mode === 'swim') {
        f.glow *= Math.exp(-dt * 2);
        f.wait -= dt;
        if (f.wait <= 0 || f.pos.distanceToSquared(f.goal) < 0.35) f.pick();
        _v.copy(f.goal).sub(f.pos).normalize();
        for (let j = 0; j < F.length; j++) { // 简单分离
          const o = F[j]; if (o === f || o.mode === 'air') continue;
          const dx = f.pos.x - o.pos.x, dy = f.pos.y - o.pos.y, dz = f.pos.z - o.pos.z;
          const r = (f.size + o.size) * 0.55, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < r * r && d2 > 1e-4) { const k = (1 - Math.sqrt(d2) / r) * 1.4 / Math.sqrt(d2); _v.x += dx * k * .5; _v.y += dy * k; _v.z += dz * k; }
        }
        _v.y *= 0.6; _v.normalize().multiplyScalar(speed);
      } else { // lure / hooked：goal 每帧由 game 给出
        _v.copy(f.goal).sub(f.pos);
        const d = _v.length();
        speed = { lure: 2.6, king: 3.4 }[f.mode] || 7;
        turn = { lure: 4.5, king: 2.4 }[f.mode] || 7;
        _v.multiplyScalar(Math.min(speed, d * (f.mode === 'lure' ? 2.2 : 5)) / (d || 1));
      }
      f.vel.lerp(_v, 1 - Math.exp(-dt * (f.mode === 'swim' ? 1.5 : 6)));
      f.pos.addScaledVector(f.vel, dt);
      const m = f.size * .3;
      f.pos.x = clamp(f.pos.x, -B.x - .3 + m, B.x + .3 - m);
      f.pos.z = clamp(f.pos.z, B.z0 - .2, B.z1 + .2);
      f.pos.y = clamp(f.pos.y, B.y0 - .3 + m * .3, B.y1 + .3);

      const sp = f.vel.length(), hs = Math.hypot(f.vel.x, f.vel.z);
      if (sp > 0.08) {
        const want = hs > .12 ? Math.atan2(-f.vel.z, f.vel.x) : f.yaw;
        let dy = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw));
        const st = clamp(dy, -turn * dt, turn * dt);
        f.yaw += st;
        f.bend = lerp(f.bend, clamp(-st / dt * .28, -.8, .8), Math.min(1, dt * 5));
        f.pitch = lerp(f.pitch, clamp(Math.atan2(f.vel.y, Math.max(hs, .3)), -.75, f.mode === 'hooked' ? 1.1 : .5), Math.min(1, dt * 4));
      }
      const fight = f.mode === 'hooked';
      f.phase += dt * (2.6 + sp * 5.5 / Math.sqrt(f.size) + (fight ? 9 : 0));
      f.amp = lerp(f.amp, fight ? .085 : clamp(.028 + sp * .025, 0, .07), Math.min(1, dt * 3));
    }
    this.write();
  }

  write() {
    for (const k in this.meshes) this.meshes[k].count = 0;
    for (const f of this.fish) {
      const im = this.meshes[f.key], i = im?.count;
      if (!im || i >= im.instanceMatrix.count) continue;
      im.count++;
      _q.setFromEuler(_e.set(f.roll, f.yaw, f.pitch));
      _m.compose(f.pos, _q, _s.setScalar(f.size * Math.max(.001, f.fade)));
      im.setMatrixAt(i, _m);
      im.geometry.attributes.aSwim.setXYZW(i, f.phase, f.amp, f.bend, f.glow + (f.gold ? 2 : 0));
    }
    for (const k in this.meshes) { const im = this.meshes[k]; im.instanceMatrix.needsUpdate = im.geometry.attributes.aSwim.needsUpdate = true; }
  }
}
