// 弹幕文本 → 指令。多语言关键词，全部小写匹配。
const WORDS = {
  pull: ['拉', '收', '起竿', 'pull', 'reel', 'tarik', 'tira', 'kéo', 'keo', '2'],
  ease: ['松', '放线', '卸力', 'ease', 'loose', 'slack', 'release', 'lepas', 'suelta'],
  left: ['左', 'left', 'kiri', 'izquierda'],
  mid: ['中', 'mid', 'middle', 'center', 'tengah', 'centro'],
  right: ['右', 'right', 'kanan', 'derecha'],
  swap: ['换', 'swap', 'tukar', 'cambia'],
  find: ['找竿', '找杆', 'find', 'where'],
  deep: ['深', 'deep', 'dalam'],
  shallow: ['浅', 'shallow', 'dangkal'],
  leave: ['退出', '离开', 'leave', 'quit', 'exit'],
  join: ['加入', '钓鱼', '上船', 'join', 'fish', 'play', 'ikan', 'main', 'pesca', '1'],
};
const TARGET = [['net', /^(?:抄网?|net|jaring)\s*#?(\d{1,2})\s*号?$/], ['guard', /^(?:护|保护|guard|save)\s*#?(\d{1,2})\s*号?$/]];
const TAIL = /^(?:一点|一下|[边区线力啊呀吧了点])$/;

/** @returns {{cmd:string, n?:number}} cmd 为 WORDS 的键 | net | guard | chat */
export function parseCommand(text) {
  const t = String(text || '').trim().toLowerCase().normalize('NFKC');
  const bare = t.replace(/[!！~～.。,，\s]+/g, ' ').trim();
  if (!bare) return { cmd: 'chat' };
  for (const [cmd, re] of TARGET) { const m = bare.match(re); if (m) return { cmd, n: +m[1] }; }
  const first = bare.split(' ')[0];
  for (const [cmd, words] of Object.entries(WORDS))
    for (const w of words) {
      // “拉拉拉拉”“pullpull” 这类刷屏也要认，但只算一次
      const rep = (s) => s.length % w.length === 0 && s === w.repeat(s.length / w.length);
      if (/^\d$/.test(w)) { if (bare === w) return { cmd }; }
      else if (rep(first) || rep(bare.replace(/ /g, ''))) return { cmd };
      else if (/[\u4e00-\u9fff]/.test(w) && bare.startsWith(w) && TAIL.test(bare.slice(w.length))) return { cmd };
    }
  return { cmd: 'chat' };
}
