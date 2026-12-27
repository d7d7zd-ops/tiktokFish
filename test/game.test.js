// 无画面整局模拟：真实 Game + 鱼群 + 钓具，只把渲染/声音换成空桩。
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/game.js';
import { School } from '../src/world/school.js';
import { Tackle } from '../src/world/tackle.js';
import { Bots } from '../src/net/bots.js';
import { GIFT } from '../src/game/gifts.js';

const noop = new Proxy(function () {}, { get: () => noop, apply: () => undefined, set: () => true });
function make() {
  const school = new School(null), tackle = new Tackle(null), feed = [], photos = [], results = [];
  const hud = new Proxy({ feed: (u, x) => feed.push(`${u?.name}:${x}`), photo: (c) => photos.push(c), result: (l) => l && results.push(l.map((p) => p.score)) }, { get: (o, k) => o[k] || (() => undefined) });
  const g = new Game({ school, tackle, hud, water: noop, particles: noop, audio: noop, fx: noop, stage: { grade: { uniforms: { uFlash: {} } } } });
  const run = (s, each) => { for (let i = 0; i < s * 30; i++) { each?.(1 / 30); g.update(1 / 30); school.update(1 / 30); tackle.update(1 / 30, g.time); } };
  const say = (id, text, x) => g.handle({ type: 'chat', user: { id, name: id }, text, ...x }), gift = (id, key, count = 1, x) => g.handle({ type: 'gift', user: { id, name: id }, name: GIFT[key].match[0], count, ...x });
  const until = (f, s = 60) => { for (let i = 0; i < s * 30 && !f(); i++) run(1 / 30); assert.ok(f(), '等待超时'); };
  const big = (id) => { const p = g.find(id); p.forceBig = true; until(() => { if (p.state === 'wait') { p.forceBig = true; p.bite = 0; } return p.fight?.big; }); return p; };
  return { g, school, run, say, gift, until, big, feed, photos, results };
}

test('去重：同一事件编号只处理一次', () => {
  const { g, gift, say, run } = make(); say('a', '加入'); run(.1); gift('a', 'reel', 1, { id: 'x' }); gift('a', 'reel', 1, { id: 'x' }); assert.equal(g.find('a').reel, 1);
});
test('未加入者送礼先存着，本人下竿后启用；不会给第一名', () => {
  const { g, gift, say, run } = make(); say('top', '加入'); run(.1); gift('z', 'star', 3); gift('z', 'puffer');
  assert.equal(g.find('top').star, 0); assert.equal(g.guards.length, 0); assert.equal(g.prompt().kind, 'invite');
  say('z', '加入'); assert.equal(g.find('z').star, 3); assert.equal(g.guards[0].target.id, 'z');
});
test('星光饵按竿逐次启用', () => {
  const { g, gift, say, run, until } = make(); say('a', '加入'); gift('a', 'star', 2); until(() => g.find('a').state === 'cast'); assert.equal(g.find('a').star, 1); assert.equal(g.find('a').rig.star, 1);
});
test('河豚：护7 转移，断线时救回并署名；与卷线轮同时存在时先用卷线轮', () => {
  const { g, gift, say, big, until, feed } = make(); say('a', '加入'); say('b', '加入'); gift('b', 'puffer');
  const p = big('a'); say('b', `护${p.no}`); assert.equal(g.guards[0].target, p); say('b', '护99'); assert.equal(g.guards[0].target, p);
  p.reel = 1; const C = p.fight.core;
  until(() => { say('a', '拉'); return C.reelUsed || p.after; }); assert.equal(p.reel, 0); assert.equal(g.guards[0]?.st, 'idle', '卷线轮先挡，河豚不消耗');
  until(() => !p.fish); const q = big('a').fight.core; until(() => { say('a', '拉'); return feed.some((x) => x.startsWith('b:') && x.includes('救了')) || !p.fight; });
  assert.ok(feed.some((x) => x.includes('救了')) && q.tension < 100);
});
test('抄网得助攻，不能自助', () => {
  const { g, say, big, until } = make(); say('a', '加入'); say('b', '加入'); const p = big('a'), C = p.fight.core;
  until(() => { if (!C.help) say('a', '拉'); return C.help; }); say('a', `抄${p.no}`); assert.equal(C.nets.length, 0); say('b', `抄${p.no}`); until(() => g.find('b').assists === 1, 12);
});
test('镜像：换一次，只有一根钩', () => {
  const { g, say, gift, until } = make(); say('a', '加入'); const p = g.find('a'); until(() => p.state === 'wait'); p.bite = 99; gift('a', 'mirror'); const z = p.mirror.zone, x = p.mirror.pos.x;
  say('a', '换'); until(() => p.state === 'wait'); assert.equal(p.spotZone, z); assert.ok(Math.abs(p.spot.x - x) < 1e-6); say('a', '换'); assert.equal(p.state, 'wait');
});
test('泡泡窝重复送只刷新时长', () => {
  const { g, say, gift, until, run } = make(); say('a', '加入'); until(() => g.find('a').state === 'wait'); gift('a', 'bubble'); run(3); gift('a', 'bubble'); assert.equal(g.nests.length, 1); assert.ok(g.nests[0].left > 5.9);
});
test('点歌：投票不改落点；进行中再送合并下一场', () => {
  const { g, say, gift, run } = make(); say('a', '加入'); say('b', '加入'); const z = g.find('a').zone; gift('a', 'dj'); gift('b', 'dj'); gift('c', 'dj');
  say('a', '左'); say('b', '左'); say('b', '左'); assert.equal(g.vote.count(-1), 2); assert.equal(g.find('a').zone, z); run(8.1); assert.equal(g.parade.dir, -1);
  run(6.2); assert.deepEqual(g.vote.sponsors.map((s) => s.id), ['b', 'c']);
});
test('公共鱼王：满 100 扣 100、溢出保留；一人房可独自完成；无榜分、得金漂', () => {
  const { g, say, run, photos, school } = make(); say('a', '加入'); run(2); g.energy = 104; run(.1); assert.equal(g.energy, 4); assert.equal(g.king.core.need, 1);
  const s = g.find('a').score; say('a', '拉'); run(1); assert.equal(photos.length, 1); assert.equal(g.find('a').score, s); assert.ok(g.find('a').rig.gold); run(6); assert.equal(g.king, null); assert.ok(!school.fish.some((f) => f.sp.boss));
});
test('金鳞：不耗公共能量；多份合并；普通鱼王在场时只叠外观', () => {
  const { g, gift, say, run } = make(); for (const x of 'abcd') say(x, '加入'); g.energy = 60; gift('a', 'gold'); gift('b', 'gold'); run(.1);
  assert.equal(g.energy, 60); assert.deepEqual(g.king.core.sponsors.map((s) => s.id), ['a', 'b']); gift('c', 'gold'); assert.equal(g.king.core.sponsors.length, 3);
  run(20); assert.equal(g.king, null, '超时未达标，散场'); g.energy = 100; run(.1); say('a', '拉'); gift('d', 'gold'); assert.ok(g.king.core.gold); assert.equal(g.king.core.pullers.size, 1); run(20); assert.equal(g.king, null); assert.equal(g.pendingGold.length, 0);
});
test('末秒：时间不够不开鱼王，能量与金鳞留到下一局；练习鱼不计分', () => {
  const { g, gift, say, run, until } = make(); say('a', '加入'); until(() => g.find('a').state === 'wait'); const p = g.find('a'); p.bite = 1e9; gift('a', 'reel');
  g.left = 33; until(() => p.fish?.practice, 5); const s = p.score, e = g.energy; until(() => !p.fish, 30); assert.equal(p.score, s); assert.equal(g.energy, e); assert.equal(p.reel, 0);
  g.left = 10; g.energy = 100; gift('b', 'gold'); run(5); assert.equal(g.king, null); until(() => g.phase === 'result', 40); assert.equal(g.king, null); run(12.5); run(.5); assert.ok(g.king?.core.gold); assert.equal(g.energy, 100);
});
test('十人同时咬钩：最多一主两辅，画面只有一个口令', () => {
  const { g, say, run } = make(); for (let i = 0; i < 12; i++) say('p' + i, '加入'); run(3.5); for (const p of g.players.values()) p.bite = 0; let max = 0;
  run(12, () => { const h = [...g.players.values()].map((p) => p.rig.hl); max = Math.max(max, h.filter(Boolean).length); assert.ok(h.filter((x) => x === 2).length <= 1); }); assert.equal(max, 3);
});
test('整局压测 3 局：每条鱼只结算一次，状态不泄漏', () => {
  const { g, run, results, school } = make(); const bots = new Bots(g, 20); const land = g.award.bind(g); let paid = 0, bigs = 0; g.award = (p, f) => { if (f.sp.rarity >= 2 && !f.practice) bigs++; const b = f.settled; const s = p.score; land(p, f); if (p.score > s) { assert.ok(!b); paid++; } };
  run(3 * 330, (dt) => bots.update(dt)); assert.ok(results.length >= 3); assert.equal(paid, g.landed); assert.ok(paid > 60, `渔获 ${paid}`); assert.ok(bigs > 5, `大鱼上岸 ${bigs}`);
  const owned = school.fish.filter((f) => f.owner && f.mode !== 'swim').length, has = [...g.players.values()].filter((p) => p.fish).length; assert.equal(owned, has); assert.ok(school.fish.filter((f) => !f.sp.boss && !f.practice).length === 33);
});
