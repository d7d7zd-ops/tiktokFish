// TikTok 原始消息 → 游戏统一事件。库升级改字段时只需要动这里。
const user = (u) => u && {
  id: String(u.id || u.userId || u.displayId || u.uniqueId || ''),
  name: String(u.nickname || u.displayId || u.uniqueId || '?').slice(0, 24),
  avatar: (u.avatarThumb?.urlList || u.profilePicture?.urls || u.profilePicture?.url || []).find((x) => /^https:/.test(x)) || '',
};

/** 有状态：连击礼物逐条到达时只发增量，重复 / 乱序的计数不会多算 */
export function createNormalizer(now = Date.now) {
  const combos = new Map();
  return (type, d) => {
    const u = user(d?.user);
    if (!u?.id) return null;
    const msg = d.common?.msgId, base = { type, user: u, id: msg && msg !== '0' ? `m${msg}` : undefined, at: now() };
    if (type === 'chat') return { ...base, text: String(d.content ?? d.comment ?? '').slice(0, 80) };
    if (type === 'like') return { ...base, count: Number(d.count ?? d.likeCount) || 1 };
    if (type === 'follow') return base;
    if (type !== 'gift') return null;
    const g = d.gift || d.giftDetails || d.extendedGiftInfo || {}, total = Number(d.repeatCount) || 1;
    const out = { ...base, name: String(g.name || g.giftName || ''), diamonds: Number(g.diamondCount ?? g.diamond_count) || 0, count: total };
    if ((g.type ?? g.giftType) !== 1 || !d.groupId || d.groupId === '0') {
      // 没有连击组号时退回“只在结束时结算”
      return (g.type ?? g.giftType) === 1 && !d.repeatEnd ? null : out;
    }
    const key = `${u.id}|${d.giftId}|${d.groupId}`, t = now();
    for (const [k, v] of combos) { if (t - v.t < 600000) break; combos.delete(k); }
    const done = combos.get(key)?.n || 0;
    if (total <= done) return null;
    combos.delete(key); combos.set(key, { n: total, t });
    return { ...out, id: `g${key}|${total}`, count: total - done };
  };
}
/** 房间礼物目录 → [{name, diamonds}] */
export const catalogOf = (list) => (Array.isArray(list) ? list : []).map((g) => ({ name: String(g.name || ''), diamonds: Number(g.diamond_count ?? g.diamondCount) || 0 }));
