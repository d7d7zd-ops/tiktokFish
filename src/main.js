import './ui/style.css';
import { OPT } from './config.js';
import { Stage } from './core/stage.js';
import { Water } from './world/water.js';
import { buildEnvironment } from './world/environment.js';
import { buildTank } from './world/tank.js';
import { School } from './world/school.js';
import { Tackle } from './world/tackle.js';
import { Particles } from './world/particles.js';
import { Effects } from './world/effects.js';
import { Game } from './game/game.js';
import { Hud } from './ui/hud.js';
import { buildPanel } from './ui/panel.js';
import { Audio } from './audio.js';
import { Bots } from './net/bots.js';
import { connectLive } from './net/live.js';
import { clamp } from './core/noise.js';

const $ = (s) => document.querySelector(s);
const paintFrame = () => new Promise((r) => setTimeout(r, 16));

async function boot() {
  const step = async (p) => { $('#load i').style.transform = `scaleX(${p})`; await paintFrame(); };
  await step(.1);
  const stage = new Stage($('#stage')), { scene } = stage;
  const water = new Water(stage); scene.add(water.group);
  buildEnvironment(stage, water); await step(.35);
  buildTank(scene, water); await step(.55);
  const school = new School(scene); await step(.85);
  const tackle = new Tackle(scene), particles = new Particles(scene, stage), fx = new Effects(scene, particles, water), audio = new Audio();
  audio.force = OPT.obs;
  const hud = new Hud($('#hud'), stage);
  const game = new Game({ school, tackle, water, particles, stage, hud, audio, fx });
  const bots = new Bots(game), info = { live: false };

  const update = (dt) => {
    bots.update(dt); game.update(dt); school.update(dt); tackle.update(dt, game.time); fx.update(dt, game); water.update(dt); particles.update();
    stage.update(dt); hud.update(dt, game);
  };
  const render = () => { water.bake(); stage.render(); };

  // 本地服务端打开时自动连弹幕中继；连上直播间后关闭模拟观众
  const local = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname);
  if (OPT.bots === '0') bots.on = false;
  if (OPT.ws || local) connectLive(OPT.ws || `ws://${location.host}/ws`, (e) => game.handle(e), (s) => {
    info.live = s === 'live';
    if (info.live && OPT.bots !== '1' && bots.on) { bots.on = false; for (const u of bots.list) { const p = game.players.get(u.id); if (p) game.leave(p); } }
  });
  if (!OPT.obs) buildPanel($('#panel'), game, bots, stage, info);

  render(); await step(1); $('#load').classList.add('off');
  let last = performance.now();
  const loop = (now) => {
    const raw = (now - last) / 1000; last = now;
    stage.measure(raw); update(clamp(raw, 0, .05)); render();
    if (!window.__pause) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.__game = { game, stage, school, bots, update, render }; // 控制台调试 / 自动化截图
}
boot().catch((e) => { console.error(e); $('#load').textContent = '无法启动 3D 画面：' + e.message; });
