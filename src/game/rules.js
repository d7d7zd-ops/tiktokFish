// 纯数值规则，不依赖渲染，可单测。
import { SPECIES } from './species.js';

/** 鱼饵等级：0 蚯蚓 1 鲜虾 2 发光饵 3 黄金饵。数值为各稀有度的出现权重 */
export const BAIT = [
  { zh: '蚯蚓', en: 'Worm', odds: [100, 34, 9, 1, 0] },
  { zh: '鲜虾', en: 'Shrimp', odds: [60, 60, 26, 3, 0] },
  { zh: '发光饵', en: 'Glow lure', odds: [22, 60, 70, 12, 0] },
  { zh: '黄金饵', en: 'Gold lure', odds: [0, 25, 80, 60, 0] },
];
/** 礼物总价（钻石）→ 鱼饵等级 */
export const giftToBait = (diamonds) => (diamonds >= 100 ? 3 : diamonds >= 10 ? 2 : 1);

/** 从候选鱼里按稀有度权重抽一条。candidates: [{sp}] */
export function pickFish(candidates, bait, rand = Math.random) {
  const odds = BAIT[bait].odds;
  // 同稀有度的鱼平分该档权重，数量多的鱼种不会挤掉别人
  const n = {};
  for (const f of candidates) n[f.sp.rarity] = (n[f.sp.rarity] || 0) + 1;
  const w = candidates.map((f) => odds[f.sp.rarity] / n[f.sp.rarity]);
  let r = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < candidates.length; i++) { r -= w[i]; if (r < 0) return candidates[i]; }
  return null;
}

/** 搏鱼一步。f: {p 进度, t 时间, power, boost}，返回 'fight' | 'win' | 'lose' */
export function stepFight(f, dt) {
  f.t += dt;
  // 鱼的挣扎有节奏：一阵猛冲一阵疲软
  f.surge = 0.55 + 0.45 * Math.sin(f.t * 1.9 + (f.seed || 0)) + 0.25 * Math.sin(f.t * 4.3);
  const tire = Math.max(0.45, 1 - f.t * 0.012); // 越拖越累，保证总会分出胜负
  const drain = 0.132 * f.power * Math.max(0, f.surge) * tire;
  const use = Math.min(f.boost, dt * 0.55);     // 弹幕拉力平滑释放
  f.boost -= use;
  f.p += (0.095 - drain) * dt + use;
  f.p = Math.min(1, f.p);
  return f.p >= 1 ? 'win' : f.p <= 0 ? 'lose' : 'fight';
}

export const scoreOf = (key, k) => Math.round(SPECIES[key].pts * (0.8 + k * 0.7));
