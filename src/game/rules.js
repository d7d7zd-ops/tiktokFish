// 出鱼概率与积分。
import { SPECIES } from './species.js';

/** 各稀有度权重。礼物不改变概率 */
export const ODDS = [100, 45, 24, 4, 0];

/** 按稀有度权重抽一条；同稀有度平分该档权重，数量多的鱼种不会挤掉别人 */
export function pickFish(candidates, rand = Math.random) {
  const n = {};
  for (const f of candidates) n[f.sp.rarity] = (n[f.sp.rarity] || 0) + 1;
  const w = candidates.map((f) => ODDS[f.sp.rarity] / n[f.sp.rarity]);
  let r = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < candidates.length; i++) { r -= w[i]; if (r < 0) return candidates[i]; }
  return null;
}
export const isBig = (sp) => sp.rarity >= 2;
export const cellsOf = (sp) => (sp.rarity >= 3 ? 3 : 2);
export const scoreOf = (key, k) => Math.round(SPECIES[key].pts * (0.8 + k * 0.7));
