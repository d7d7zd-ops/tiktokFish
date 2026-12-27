import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../src/game/commands.js';
import { pickFish, stepFight, giftToBait } from '../src/game/rules.js';
import { SPECIES } from '../src/game/species.js';
import { normalize } from '../server/normalize.js';

test('弹幕指令', () => {
  for (const [s, c] of [['加入', 'join'], ['JOIN!!', 'join'], ['１', 'join'], ['拉拉拉拉', 'pull'], ['pull pull', 'pull'], ['pullpull', 'pull'], ['往哪钓', 'chat'], ['左', 'left'], ['深一点', 'deep'], ['upset', 'chat'], ['', 'chat'], ['lefty', 'chat']])
    assert.equal(parseCommand(s), c, s);
});

test('鱼饵影响稀有度', () => {
  const pool = Object.values(SPECIES).filter((s) => !s.boss).flatMap((sp) => Array.from({ length: sp.count }, () => ({ sp })));
  const avg = (b) => { let s = 0; for (let i = 0; i < 4000; i++) s += pickFish(pool, b).sp.rarity; return s / 4000; };
  assert.ok(avg(0) < avg(1) && avg(1) < avg(2) && avg(2) < avg(3));
  assert.equal(pickFish([], 0), null);
  assert.deepEqual([1, 10, 100].map(giftToBait), [1, 2, 3]);
});

// 模拟搏鱼：rate = 每秒弹幕次数
const winRate = (power, rate) => {
  let w = 0;
  for (let i = 0; i < 400; i++) {
    const f = { p: .38, t: 0, power, boost: 0, seed: i }; let r = 'fight';
    while (r === 'fight' && f.t < 120) { if (Math.random() < rate / 60) f.boost += .055 / Math.sqrt(power); r = stepFight(f, 1 / 60); }
    assert.notEqual(r, 'fight', '必须分出胜负');
    if (r === 'win') w++;
  }
  return w / 400;
};
test('搏鱼平衡', () => {
  assert.ok(winRate(SPECIES.silver.power, 0) > .95, '小鱼挂机也能上');
  assert.ok(winRate(SPECIES.arowana.power, 0) < .5, '金龙挂机很难');
  assert.ok(winRate(SPECIES.arowana.power, 2) > .8, '认真刷弹幕能拿下金龙');
  assert.ok(winRate(SPECIES.shark.power, 0) < .1, '鱼王没人帮拿不下');
});

test('TikTok 消息归一化（v3 字段与旧字段）', () => {
  const user = { id: '7', nickname: 'Mia', avatarThumb: { urlList: ['http://a/x', 'https://a/x.webp'] } };
  assert.deepEqual(normalize('chat', { user, content: '加入' }), { type: 'chat', user: { id: '7', name: 'Mia', avatar: 'https://a/x.webp' }, text: '加入' });
  assert.equal(normalize('chat', { user: { userId: '8', uniqueId: 'bob' }, comment: 'hi' }).user.name, 'bob');
  assert.equal(normalize('gift', { user, gift: { type: 1, diamondCount: 1 }, repeatCount: 3, repeatEnd: 0 }), null);
  assert.equal(normalize('gift', { user, gift: { type: 1, diamondCount: 5 }, repeatCount: 3, repeatEnd: 1 }).diamonds, 15);
  assert.equal(normalize('like', { user, count: 15 }).count, 15);
  assert.equal(normalize('chat', {}), null);
});
