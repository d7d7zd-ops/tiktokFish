// 连接本地弹幕中继（server/index.js）。断线自动重连。
export function connectLive(url, onEvent, onStatus) {
  let retry = 1000;
  const open = () => {
    let ws;
    try { ws = new WebSocket(url); } catch { return onStatus('off'); }
    ws.onmessage = (m) => {
      let e; try { e = JSON.parse(m.data); } catch { return; }
      if (e.type === 'status') { retry = 1000; onStatus(e.state, e); } else onEvent(e);
    };
    ws.onclose = () => { onStatus('off'); setTimeout(open, retry); retry = Math.min(retry * 2, 15000); };
  };
  open();
}
