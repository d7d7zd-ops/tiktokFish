import { GIFTS } from '../game/gifts.js';
import { giftText, lang } from '../game/i18n.js';
/** 调试面板：没有直播间也能自己发弹幕、送礼试玩。H 键开关，?obs 时不出现 */
export function buildPanel(root, game, bots, stage, info) {
  const say1 = ['加入', '拉', '松', '换', '找竿', '左', '中', '右'];
  root.innerHTML = `<button class="fab" aria-expanded="false">模拟弹幕</button><form autocomplete="off">
    <h2>模拟弹幕</h2><label>昵称<input id="p-name" value="我" maxlength="20"></label>
    <div class="say"><input id="p-text" placeholder="拉 / 松 / 抄7 / 护7 …" maxlength="60" aria-label="弹幕"><button>发送</button></div>
    <div class="btns four">${say1.map((c) => `<button type="button" data-c="${c}">${c}</button>`).join('')}</div>
    <h2>送礼</h2><div class="btns">${GIFTS.map((g) => `<button type="button" data-gift="${g.key}">${g[lang][0]}<small>${g.diamonds}</small></button>`).join('')}<button type="button" data-combo>星光 ×5 连送</button></div>
    <h2>场景</h2><div class="btns"><button type="button" data-big>我下条是大鱼</button><button type="button" data-ten>十人同时咬钩</button><button type="button" data-king>能量加满</button><button type="button" data-end>跳到局末 40 秒</button></div>
    <label class="chk"><input id="p-bots" type="checkbox"> 模拟观众</label><label class="chk"><input id="p-gifts" type="checkbox" checked> 模拟观众会送礼</label><p class="stat"></p></form>`;
  const $ = (s) => root.querySelector(s), me = () => ({ id: 'me:' + $('#p-name').value, name: $('#p-name').value || '我', avatar: '' });
  const say = (text) => game.handle({ type: 'chat', user: me(), text });
  const gift = (g, count = 1) => game.handle({ type: 'gift', user: me(), name: g.match[0], diamonds: g.diamonds, count });
  $('#p-bots').checked = bots.on; $('#p-bots').onchange = (e) => { bots.on = e.target.checked; }; $('#p-gifts').onchange = (e) => { bots.gifts = e.target.checked; };
  $('form').onsubmit = (e) => { e.preventDefault(); const i = $('#p-text'); if (i.value.trim()) say(i.value); i.value = ''; };
  root.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.className === 'fab') { const o = root.classList.toggle('open'); b.setAttribute('aria-expanded', o); }
    if (d.c) say(d.c);
    if (d.gift) gift(GIFTS.find((g) => g.key === d.gift));
    if ('combo' in d) gift(GIFTS[0], 5);
    if ('big' in d) { if (!game.find(me().id)) say('加入'); const p = game.find(me().id); if (p) { p.forceBig = true; p.bite = 0; } }
    if ('ten' in d) for (const p of [...game.players.values()].filter((p) => p.state === 'wait').slice(0, 10)) p.bite = 0;
    if ('king' in d) game.energy = Math.max(game.energy, 100);
    if ('end' in d && game.phase === 'play') game.left = Math.min(game.left, 40);
  };
  addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'h' && !/INPUT/.test(e.target.tagName)) root.hidden = !root.hidden; });
  setInterval(() => { const r = stage.renderer.info.render; $('.stat').textContent = `${stage.fps.toFixed(0)} fps · 画质 ${stage.quality.name} · ${r.calls} draws · ${(r.triangles / 1000).toFixed(0)}k 三角形${info.live ? ' · 直播已连接' : ''}`; }, 500);
}
