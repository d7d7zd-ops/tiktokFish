import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../src/game/commands.js';
import { pickFish } from '../src/game/rules.js';
import { BigFight } from '../src/game/tension.js';
import { King, Vote, kingNeed } from '../src/game/coop.js';
import { resolveGift, mapCatalog, GIFTS } from '../src/game/gifts.js';
import { SPECIES } from '../src/game/species.js';
import { createNormalizer, catalogOf } from '../server/normalize.js';

test('弹幕指令', () => {
  for (const [s, c, n] of [['加入', 'join'], ['JOIN!!', 'join'], ['１', 'join'], ['拉拉拉拉', 'pull'], ['pull pull', 'pull'], ['pullpull', 'pull'], ['往哪钓', 'chat'], ['左', 'left'], ['中', 'mid'], ['中国加油', 'chat'], ['松！', 'ease'], ['换', 'swap'], ['找竿', 'find'], ['深一点', 'deep'], ['upset', 'chat'], ['', 'chat'], ['lefty', 'chat'], ['抄7', 'net', 7], ['抄 12号', 'net', 12], ['护３', 'guard', 3], ['net 7', 'net', 7], ['抄', 'chat']])
    assert.deepEqual(parseCommand(s), n ? { cmd: c, n } : { cmd: c }, s);
});
test('出鱼：候选为空返回 null，鱼王永远不会被普通抽到', () => {
  assert.equal(pickFish([]), null);
  const pool = Object.values(SPECIES).map((sp) => ({ sp }));
  for (let i = 0; i < 3000; i++) assert.ok(!pickFish(pool).sp.boss);
});

const close = (f, act, gear) => { if (act) f.act(act); return f.step(99, gear); };
test('张力：35 起步、拉 +20、松 −25、两格上岸', () => {
  const f = new BigFight({ rand: () => 1 });
  assert.equal(f.tension, 35);
  close(f, 'pull'); assert.equal(f.progress, 1); assert.equal(f.tension, 80, '55，第二窗口冲刺 +25'); assert.ok(f.sprint && f.help);
  close(f, 'ease'); assert.equal(f.tension, 55); assert.equal(close(f, 'pull').result, 'win');
});
test('每窗口只取最后一个动作；提前输入可缓存', () => {
  const f = new BigFight({ cached: 'ease', rand: () => 1 }); assert.equal(f.action, 'ease');
  f.act('pull'); f.act('pull'); f.act('ease'); close(f); assert.equal(f.progress, 0); assert.equal(f.tension, 35, '10 + 冲刺 25');
});
test('无人操作：自动控线一定能上岸', () => {
  for (const need of [2, 3]) for (let i = 0; i < 2000; i++) {
    const f = new BigFight({ need }); let r, n = 0; do { r = close(f); assert.ok(++n < 40); } while (r.result === 'go'); assert.equal(r.result, 'win');
  }
});
test('冲刺时硬拉会断；断线优先于上岸', () => {
  const f = new BigFight({ rand: () => 1 }); close(f, 'pull');
  const r = close(f, 'pull'); assert.equal(f.progress, 2); assert.equal(r.result, 'snap');
});
test('抄网：最早的有效、同人一次、绿区内不可用', () => {
  const f = new BigFight({ rand: () => 1 }); assert.equal(f.net('a'), false); close(f, 'pull');
  assert.ok(f.net('b', 20)); assert.ok(f.net('a', 10)); assert.equal(f.net('a', 1), false);
  const r = close(f, 'pull'); assert.deepEqual(r.steps.map((s) => s.kind), ['net', 'pull']); assert.equal(r.steps[0].id, 'a'); assert.equal(r.result, 'win', '80−15+20=85');
});
test('结算顺序：抄网→卷线轮→动作→河豚；没触发的不消耗', () => {
  let f = new BigFight({ rand: () => 1 }); let r = close(f, 'pull', { reel: true, puffer: true }); assert.deepEqual(r.steps.map((s) => s.kind), ['pull'], '没冲刺不触发卷线轮');
  f.net('a'); r = close(f, 'pull', { reel: true, puffer: true }); assert.deepEqual(r.steps.map((s) => s.kind), ['net', 'reel', 'pull']); // 80→65→40→60
  f = new BigFight({ need: 3, rand: () => 0 }); f.reelUsed = true; close(f, 'pull', { reel: true });
  r = close(f, 'pull', { reel: true, puffer: true }); assert.deepEqual(r.steps.map((s) => s.kind), ['pull', 'puffer']); assert.equal(f.progress, 1, '该步不前进'); assert.equal(r.steps.at(-1).to, 60); assert.equal(r.result, 'go');
});
test('练习鱼：一个窗口演完且必触发卷线轮', () => {
  const r = close(new BigFight({ practice: true }), null, { reel: true }); assert.deepEqual(r.steps.map((s) => s.kind), ['reel', 'pull']); assert.equal(r.result, 'win');
});
test('鱼王：人数下调、同人一次、叠金鳞保底 10 秒不清进度', () => {
  assert.deepEqual([0, 1, 2, 3, 50].map(kingNeed), [1, 1, 2, 3, 3]);
  const k = new King({ active: 9 }); assert.ok(k.pull({ id: 'a' })); assert.equal(k.pull({ id: 'a' }), false);
  k.step(2); k.step(8); assert.ok(k.left < 3); k.gild({ id: 'z' }); k.gild({ id: 'z' }); assert.equal(k.left, 10); assert.equal(k.pullers.size, 1); assert.equal(k.sponsors.length, 1);
  k.pull({ id: 'b' }); k.pull({ id: 'c' }); assert.equal(k.step(0), 'win');
  const m = new King({ active: 9 }); m.pull({ id: 'a' }); m.step(2); assert.equal(m.step(11), 'fail'); assert.equal(m.missing, 2);
});
test('投票：可改票，票平沿用发起半区，中区默认右', () => {
  const v = new Vote({ user: {}, side: -1 }); assert.equal(v.winner(), -1); v.vote('a', 1); assert.equal(v.winner(), 1); v.vote('a', -1); v.vote('b', 1); assert.equal(v.winner(), -1);
  assert.equal(new Vote({ user: {}, side: 0 }).winner(), 1);
});
test('礼物映射：先名字后单价，无映射返回 null；目录决定展示档位', () => {
  assert.equal(resolveGift({ name: '能量电池', diamonds: 5 }).key, 'reel'); assert.equal(resolveGift({ name: 'Rose', diamonds: 1 }).key, 'star'); assert.equal(resolveGift({ name: 'Odd', diamonds: 7 }), null);
  assert.deepEqual(mapCatalog(catalogOf([{ name: 'Rose', diamond_count: 1 }, { name: 'X', diamond_count: 7 }, { name: 'Money Gun', diamond_count: 520 }])), { star: 'Rose', gold: 'Money Gun' });
  assert.equal(GIFTS.length, 7);
});
test('TikTok 归一化：字段兼容、连击只发增量、重复不重算', () => {
  const N = createNormalizer(() => 5), user = { id: '7', nickname: 'Mia', avatarThumb: { urlList: ['http://a/x', 'https://a/x.webp'] } };
  assert.deepEqual(N('chat', { user, content: '加入', common: { msgId: '9' } }), { type: 'chat', user: { id: '7', name: 'Mia', avatar: 'https://a/x.webp' }, id: 'm9', at: 5, text: '加入' });
  assert.equal(N('chat', { user: { userId: '8', uniqueId: 'bob' }, comment: 'hi' }).user.name, 'bob');
  const g = (repeatCount, repeatEnd = 0) => N('gift', { user, giftId: 1, groupId: '55', gift: { name: 'Rose', type: 1, diamondCount: 1 }, repeatCount, repeatEnd });
  assert.deepEqual([g(1), g(3), g(3), g(2), g(5, 1), g(5, 1)].map((e) => e?.count ?? null), [1, 2, null, null, 2, null]);
  assert.equal(N('gift', { user, gift: { type: 1, diamondCount: 1 }, repeatCount: 3, repeatEnd: 0 }), null); assert.equal(N('chat', {}), null);
});
