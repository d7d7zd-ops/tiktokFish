import { avatar } from './hud.js';
/** 调试面板：没有直播间也能自己发弹幕试玩。H 键开关，?obs 时不出现 */
export function buildPanel(root, game, bots, stage, info) {
  root.innerHTML = `<button class="fab" aria-expanded="false">模拟弹幕</button><form autocomplete="off">
    <h2>模拟弹幕</h2><label>昵称<input id="p-name" value="我" maxlength="20"></label>
    <div class="say"><input id="p-text" placeholder="加入 / 拉 / 左 / 深 …" maxlength="60" aria-label="弹幕"><button>发送</button></div>
    <div class="btns"><button type="button" data-c="加入">加入</button><button type="button" data-c="拉">拉！</button><button type="button" data-like>点赞 ×50</button><button type="button" data-gift="1">玫瑰 1</button><button type="button" data-gift="100">大礼 100</button><button type="button" data-boss>召唤鱼王</button></div>
    <label class="chk"><input id="p-bots" type="checkbox"> 模拟观众</label><p class="stat"></p></form>`;
  const $ = (s) => root.querySelector(s), me = () => ({ id: 'me:' + $('#p-name').value, name: $('#p-name').value || '我', avatar: '' });
  const say = (text) => game.handle({ type: 'chat', user: me(), text });
  $('#p-bots').checked = bots.on; $('#p-bots').onchange = (e) => { bots.on = e.target.checked; };
  $('form').onsubmit = (e) => { e.preventDefault(); const i = $('#p-text'); if (i.value.trim()) say(i.value); i.value = ''; };
  root.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.className === 'fab') { const o = root.classList.toggle('open'); b.setAttribute('aria-expanded', o); }
    if (d.c) say(d.c); if ('like' in d) game.handle({ type: 'like', user: me(), count: 50 });
    if (d.gift) game.handle({ type: 'gift', user: me(), giftName: 'Gift', diamonds: +d.gift });
    if ('boss' in d && !game.boss) game.spawnBoss();
  };
  addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'h' && !/INPUT/.test(e.target.tagName)) root.hidden = !root.hidden; });
  setInterval(() => { const r = stage.renderer.info.render; $('.stat').textContent = `${stage.fps.toFixed(0)} fps · 画质 ${stage.quality.name} · ${r.calls} draws · ${(r.triangles / 1000).toFixed(0)}k 三角形${info.live ? ' · 直播已连接' : ''}`; }, 500);
}
