// 全局尺寸与玩法参数。单位：1 ≈ 10cm，水缸底面中心为原点。
const q = new URLSearchParams(location.search);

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
  likesForBoss: 600,       // 全场点赞满多少召唤鱼王
  fishCount: 34,
};
