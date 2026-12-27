import { OPT } from '../config.js';
const T = {
  zh: {
    title: '弹幕钓鱼', join: '发「加入」下竿', hints: [['拉', '收线'], ['松', '卸力'], ['抄7', '帮7号'], ['左 中 右', '落点'], ['找竿', '亮线']],
    boss: '鱼王能量', bossIn: '鱼王来了！', goldIn: '金鳞鱼王降临！', gilded: '鱼王披上金鳞！', bossWin: '一起钓起了鱼王', goldWin: '一起钓起了金鳞鱼王', together: '共同完成', photo: '合影', called: '召来', kingBar: '全场拉线',
    missing1: '鱼王溜了，这次差', missing2: '人', got: '钓到', lost: '脱钩了', joined: '下竿了', full: '钓位已满，排队第', round: '本局渔获榜', next: '下一局', closing: '收竿中',
    no: '号', pts: '分', all: '全场', pull: '拉', ease: '松', auto: '自动', net: '抄网', net_in: '来抄网', netted: '抄网帮了', assists: '助攻', next_cast: '下一竿：', zones: ['左区', '中区', '右区'],
    use: '启用', sent: '送出', later: '时间不够，下局启用', thanks: '谢谢', guards: '的河豚去护', saved: '的河豚救了', selfSaved: '被自己的河豚救了', back60: '河豚回弹 60', practice: '卷线轮练习鱼 · 不计分', practiceEnd: '练习完成 · 不计分', pulled: '已出力！',
    w_pull: '拉', w_ease: '松', w_net: '抄', w_join: '加入', w_left: '左', w_right: '右', w_swap: '换', voteCmd: '左 / 右', send: '发', danger: '快断线', helpHim: '帮忙', claim: '领取', goLeft: '鱼群向左！', goRight: '鱼群向右！',
    fishHere: '条鱼', fishGone: '鱼群已离开', sprint: '大鱼冲刺！', scout: '镜像', sec: '秒', gem: '钻',
  },
  en: {
    title: 'Chat Fishing', join: 'Comment “join” to fish', hints: [['pull', 'reel in'], ['ease', 'slack'], ['net 7', 'help #7'], ['left mid right', 'spot'], ['find', 'my rod']],
    boss: 'King energy', bossIn: 'The Fish King!', goldIn: 'The Golden King!', gilded: 'The King turns gold!', bossWin: 'landed the Fish King together', goldWin: 'landed the Golden King together', together: 'All together', photo: 'Team photo', called: 'called', kingBar: 'Everyone pull',
    missing1: 'The King slipped away —', missing2: 'short', got: 'caught', lost: 'got away', joined: 'is fishing', full: 'Spots full, queue #', round: 'Top anglers', next: 'Next round', closing: 'Reeling in',
    no: '', pts: ' pts', all: 'Everyone', pull: 'pull', ease: 'ease', auto: 'auto ', net: 'Net', net_in: 'nets', netted: 'netted for', assists: 'assists', next_cast: 'Next: ', zones: ['left', 'middle', 'right'],
    use: 'uses', sent: 'sent', later: 'starts next round', thanks: 'Thanks for', guards: 'puffer guards', saved: 'puffer saved', selfSaved: 'saved by their puffer', back60: 'Puffer! back to 60', practice: 'Reel practice · no score', practiceEnd: 'Practice done · no score', pulled: 'Pulled!',
    w_pull: 'pull', w_ease: 'ease', w_net: 'net ', w_join: 'join', w_left: 'left', w_right: 'right', w_swap: 'swap', voteCmd: 'left / right', send: 'type', danger: ' in danger', helpHim: 'to help', claim: 'to claim', goLeft: 'Shoal goes left!', goRight: 'Shoal goes right!',
    fishHere: 'fish', fishGone: 'Fish have left', sprint: 'Sprint!', scout: 'mirror', sec: 's', gem: ' gems',
  },
};
export const lang = T[OPT.lang] ? OPT.lang : 'zh';
export const t = T[lang];
export const nm = (o) => o[lang];
export const giftText = (g) => ({ name: g[lang][0], what: g[lang][1], rule: g[lang][2] });
