# 弹幕钓鱼 · TikTok LIVE 互动游戏原型

three.js 竖屏（9:16）实时 3D。观众发弹幕 → 缸沿长出一根属于他的鱼竿 → 在水缸里钓鱼、抢榜。

## 运行

```bash
npm install
npm run dev                  # 开发预览，自带模拟观众
npm run live -- 主播用户名     # 构建并接入真实直播间，打开 http://localhost:8787/
npm test                     # 指令 / 数值平衡 / 消息解析
```

开播：在 OBS 或 TikTok LIVE Studio 里添加浏览器源 `http://localhost:8787/?obs`，尺寸 1080×1920。

直播数据来自非官方库 `tiktok-live-connector`，签名经第三方 Euler Stream；频繁连接需要自己的 key：`EULER_API_KEY=...`。

## 玩法

| 观众操作 | 效果 |
|---|---|
| 任意弹幕（加入 / join / 1） | 下竿；16 个钓位，满了排队，3 分钟不互动让位 |
| 拉 / pull / 2 | 鱼上钩后加速收线；自己没鱼时帮别人拉鱼王 |
| 左 右 深 浅 / left right deep up | 移动落点、改变水深 |
| 点赞 | 攒「鱼王能量」，满 600 召唤黑鳍鲨王；搏鱼时也加一点力 |
| 礼物 | 升级鱼饵 5 竿：1 钻鲜虾、10 钻发光饵、100 钻黄金饵 |

## URL 参数

`?obs` 隐藏调试面板 · `?lang=en` 英文 · `?q=low|mid|high|ultra` 锁定画质（默认自动降档）· `?round=180` 每局秒数 · `?bots=0` 关模拟观众 · `?ws=ws://…` 自定义弹幕源

## 画质与性能的取舍

- 不用 transmission 玻璃和体积渲染：水体吸收/散射用「视线与水箱求交」解析计算，焦散每帧只烘焙一张 256² 贴图供全场共用，光束是 5 片加性平面。
- 水面折射用半分辨率预渲染；涟漪是 128×80 的 GPU 高度场。
- 鱼、竿、漂、水草全部实例化，游动/弯竿在顶点着色器里做；整帧约 90 次绘制、55 万三角形（含阴影与折射通道）。
- 鱼的模型和贴图由代码生成，没有外部模型文件。帧率低于 42 时自动降档。

## 结构

- `src/game/species.js` 鱼种外形 + 数值，加新鱼从这里开始
- `src/game/rules.js` 概率与搏鱼数值，`src/game/game.js` 状态机
- `src/world/` 水、缸、鱼、钓具、粒子；`src/core/stage.js` 渲染管线与画质档位
- `server/` TikTok → WebSocket 中继；`server/normalize.js` 字段映射

环境光贴图来自 `@pmndrs/assets`（CC0）。
