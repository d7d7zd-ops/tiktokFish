import { OPT } from '../config.js';
const T = {
  zh: {
    title: '弹幕钓鱼', join: '发「加入」下竿', hints: [['拉', '鱼上钩后狂刷'], ['左 右 深 浅', '换位置'], ['点赞', '召唤鱼王'], ['送礼', '升级鱼饵']],
    boss: '鱼王能量', bossIn: '鱼王来了！全场刷「拉」', bossWin: '鱼王被钓起！', bossLose: '鱼王挣脱了', bossTeam: '全场协力',
    wait: '等鱼…', bite: '拉！', got: '钓到', lost: '跑鱼了', joined: '下竿了', bait: '换上', full: '钓位已满，排队第', round: '本局渔获榜', next: '下一局', empty: '虚位以待', likes: '赞',
    live: '已连接直播间', lang: '中',
  },
  en: {
    title: 'Chat Fishing', join: 'Comment “join” to fish', hints: [['pull', 'spam when hooked'], ['left right deep up', 'move'], ['Like', 'wakes the king'], ['Gift', 'better bait']],
    boss: 'Fish King', bossIn: 'FISH KING! Everyone “pull”', bossWin: 'The King is caught!', bossLose: 'The King broke free', bossTeam: 'All together',
    wait: 'waiting…', bite: 'PULL!', got: 'caught', lost: 'got away', joined: 'is fishing', bait: 'now uses', full: 'Spots full, queue #', round: 'Top anglers', next: 'Next round', empty: 'open', likes: 'likes',
    live: 'LIVE connected', lang: 'EN',
  },
};
export const lang = T[OPT.lang] ? OPT.lang : 'zh';
export const t = T[lang];
export const nm = (o) => o[lang];
