// 本地中继：TikTok LIVE → WebSocket → 游戏页面；同时托管 dist/。
// 用法: npm run live -- <主播用户名>
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize as clean } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';
import { createNormalizer, catalogOf } from './normalize.js';

const name = (process.argv[2] || process.env.TIKTOK_USER || '').replace(/^@/, '');
const PORT = Number(process.env.PORT) || 8787;
const DIST = join(fileURLToPath(new URL('.', import.meta.url)), '../dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };

const srv = http.createServer(async (req, res) => {
  try {
    const path = clean(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\]|\.\.)+/, '') || 'index.html';
    const body = await readFile(join(DIST, path));
    res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end('not found'); }
});
const wss = new WebSocketServer({ server: srv, path: '/ws' });
const normalize = createNormalizer(); // 跨重连保留，重连补发的礼物不会重复结算
let catalog = null;
let state = name ? 'connecting' : 'idle';
const send = (o) => { const s = JSON.stringify(o); for (const c of wss.clients) if (c.readyState === 1) c.send(s); };
const setState = (s) => { state = s; send({ type: 'status', state }); };
wss.on('connection', (c) => { c.send(JSON.stringify({ type: 'status', state })); if (catalog) c.send(JSON.stringify(catalog)); });

srv.listen(PORT, '127.0.0.1', () => {
  console.log(`游戏地址: http://localhost:${PORT}/  （OBS 采集用 http://localhost:${PORT}/?obs）`);
  if (name) connect(); else console.log('未指定主播用户名，只托管页面：npm run live -- 用户名');
});

let timer = null;
const retry = (s) => { clearTimeout(timer); timer = setTimeout(connect, s * 1000); };
async function connect() {
  setState('connecting');
  const tk = new TikTokLiveConnection(name, { apiKey: process.env.EULER_API_KEY || undefined, processInitialData: false });
  const on = (ev, type) => tk.on(ev, (d) => { const e = normalize(type, d); if (e) send(e); });
  on(WebcastEvent.CHAT, 'chat'); on(WebcastEvent.LIKE, 'like'); on(WebcastEvent.GIFT, 'gift'); on(WebcastEvent.FOLLOW, 'follow');
  tk.on(ControlEvent.ERROR, (e) => console.error('TikTok 错误:', e?.info || e?.exception?.message || e));
  tk.on(ControlEvent.DISCONNECTED, () => { console.log('直播断开，10 秒后重连'); setState('off'); retry(10); });
  try { const s = await tk.connect(); console.log(`已连接 @${name}，房间 ${s.roomId}`); setState('live');
    // 读取房间真实可用的礼物，页面据此只展示有映射的档位
    tk.fetchAvailableGifts().then((l) => { catalog = { type: 'catalog', gifts: catalogOf(l) }; if (catalog.gifts.length) send(catalog); else catalog = null; })
      .catch((e) => console.warn('礼物目录读取失败，按默认单价映射:', e.message));
  }
  catch (e) { console.error(`连接 @${name} 失败: ${e.message}，30 秒后重试`); setState('off'); retry(30); }
}
