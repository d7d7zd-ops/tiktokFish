// 七档礼物。match 写平台礼物名（大小写不敏感），对不上名字时按单价精确匹配；
// 都对不上就只致谢，不触发玩法。换礼物映射只改这个文件。
// room: 全场效果，未下竿者送出也立即生效；其余先存起来，等本人下竿后启用。
export const GIFTS = [
  { key: 'star', diamonds: 1, match: ['仙女棒'], color: '#ffd76a',
    zh: ['星光鱼饵', '下一竿带星光，照出靠近的鱼', '到首次咬钩或 8 秒止，不保证上钩；连送按竿依次用'],
    en: ['Starlight bait', 'next cast glows and marks nearby fish', 'until first bite or 8s, no catch guarantee; one per cast'] },
  { key: 'bubble', diamonds: 10, match: ['能力药丸'], color: '#7fe6e0',
    zh: ['泡泡窝', '你的水域冒 6 秒气泡，标出鱼群去向', '全场可见，重复送刷新时长'],
    en: ['Bubble nest', '6s of bubbles show where fish are heading', 'visible to all; repeats refresh the timer'] },
  { key: 'mirror', diamonds: 19, match: ['魔法镜'], color: '#c9b6ff',
    zh: ['分身试钓', '镜像漂去邻区探路 8 秒，发「换」移过去', '只能换一次，只有一根计分线'],
    en: ['Mirror float', 'a twin float scouts next door 8s, type “swap”', 'one swap; only one line scores'] },
  { key: 'reel', diamonds: 99, match: ['能量电池'], color: '#5fc4ff',
    zh: ['雷光卷线轮', '大鱼冲刺时自动卸力，张力 −25', '同一条鱼最多一次；没遇到大鱼则局末演练习鱼，不计分'],
    en: ['Thunder reel', 'auto-eases a sprint, tension −25', 'once per fish; unused → unscored practice fish at round end'] },
  { key: 'puffer', diamonds: 199, match: ['爱的爆炸'], color: '#ffb35c',
    zh: ['河豚救场', '将断线时弹回 60，12 秒内发「护7」指定别人', '默认护自己，触发一次；没险情则局末放气'],
    en: ['Puffer rescue', 'saves a snapping line back to 60; “guard 7” within 12s', 'defaults to you, one save; deflates at round end'] },
  { key: 'dj', diamonds: 299, match: ['派对话筒'], color: '#ff8fc7', room: true,
    zh: ['鱼群点歌台', '全场投「左 / 右」8 秒，鱼群按票巡游', '每人一票可改；巡游的是观赏鱼，不计分'],
    en: ['Shoal jukebox', 'everyone votes left / right for 8s', 'one vote each, changeable; show fish never score'] },
  { key: 'gold', diamonds: 520, match: ['神秘空投'], color: '#ffcf3f', room: true,
    zh: ['金鳞鱼王', '额外召来金鳞鱼王，全场发「拉」协作', '不耗公共能量，无榜分；同时多份合并为一条'],
    en: ['Golden King', 'summons an extra king, everyone types “pull”', 'no points, no shared energy used; repeats merge into one'] },
];
export const GIFT = Object.fromEntries(GIFTS.map((g) => [g.key, g]));

/** 平台礼物 → 玩法礼物；null = 无映射 */
export function resolveGift({ name = '', diamonds = 0 }) {
  const n = name.trim().toLowerCase();
  return GIFTS.find((g) => n && g.match.some((m) => m.toLowerCase() === n)) || GIFTS.find((g) => g.diamonds === diamonds) || null;
}

/** 房间实际礼物目录 → {key: 平台礼物名}。目录里没有对应礼物的档位不会出现，入口随之隐藏 */
export function mapCatalog(list) {
  const out = {};
  for (const it of list) { const g = resolveGift(it); if (g && (!out[g.key] || g.match.includes(it.name))) out[g.key] = it.name; }
  return out;
}
