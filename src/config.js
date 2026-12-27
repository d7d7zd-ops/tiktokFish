// 全局尺寸与玩法参数。单位：1 ≈ 10cm，水缸底面中心为原点。
const q = new URLSearchParams(globalThis.location?.search || '');

export const TANK = { w: 9.4, d: 6, h: 8.7, water: 7.8, sand: 0.7, glass: 0.14 };

export const OPT = {
  lang: q.get('lang') || 'zh',
  quality: q.get('q') || 'auto',            // auto | high | mid | low
  obs: q.has('obs'),                        // 直播采集模式：隐藏调试面板
  bots: q.get('bots'),                      // 0 关闭模拟观众
  ws: q.get('ws'),                          // 自定义弹幕中继地址
  round: Number(q.get('round')) || 300,     // 每局秒数
};

export const RULES = {
  maxPlayers: 16,
  idleLeave: 180,          // 多少秒没互动就收杆让位
  fishCount: 34,
  zones: [-2.75, 0, 2.75], // 左 / 中 / 右 水域中心
  zoneHalf: 1.2,
  findCooldown: 10,        // “找竿”冷却
  grace: 15,               // 时间到后，最多再等正在进行的搏鱼 / 鱼王多久
};

/** 大鱼控线（设计案「一局怎么钓」）。?win= 可按实测直播延迟调窗口 */
export const TENSION = {
  window: Number(q.get('win')) || 6,
  start: 35, pull: 20, ease: 25, net: 15, reel: 25, puffer: 60, snap: 100,
  green: [40, 70],
  autoEase: 50,            // 无人操作时，高于它自动松，否则自动拉
  sprint: 25,              // 大鱼冲刺：窗口开始时张力上升。自动控线最高 70，+25 仍不断线
};

export const KING = { per: 4, full: 100, need: 3, window: 10, active: 60, enter: 1.4 };

/** 剩余时间不足时停推，留到下一局 */
export const CUTOFF = { king: 18, dj: 17, bubble: 8, mirror: 12, big: 40, practiceAt: 34, practiceMin: 14 };
