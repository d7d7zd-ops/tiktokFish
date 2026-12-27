// TikTok 原始消息 → 游戏统一事件。库升级改字段时只需要动这里。
const user = (u) => u && {
  id: String(u.id || u.userId || u.displayId || u.uniqueId || ''),
  name: String(u.nickname || u.displayId || u.uniqueId || '?').slice(0, 24),
  avatar: (u.avatarThumb?.urlList || u.profilePicture?.urls || u.profilePicture?.url || []).find((x) => /^https:/.test(x)) || '',
};

export function normalize(type, d) {
  const u = user(d?.user);
  if (!u?.id) return null;
  if (type === 'chat') return { type, user: u, text: String(d.content ?? d.comment ?? '').slice(0, 80) };
  if (type === 'like') return { type, user: u, count: Number(d.count ?? d.likeCount) || 1 };
  if (type === 'gift') {
    const g = d.gift || d.giftDetails || {}, streak = (g.type ?? g.giftType) === 1;
    if (streak && !d.repeatEnd) return null; // 连击礼物只在结束时结算一次
    return { type, user: u, giftName: g.name || g.giftName || '', diamonds: (Number(g.diamondCount) || 1) * (Number(d.repeatCount) || 1) };
  }
  if (type === 'follow') return { type, user: u };
  return null;
}
