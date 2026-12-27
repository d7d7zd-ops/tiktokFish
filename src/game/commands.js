// 弹幕文本 → 指令。多语言关键词，全部小写匹配。
const WORDS = {
  pull: ['拉', '收', '起竿', 'pull', 'reel', 'tarik', 'tira', 'kéo', 'keo', '2'],
  left: ['左', 'left', 'kiri', 'izquierda'],
  right: ['右', 'right', 'kanan', 'derecha'],
  deep: ['深', 'deep', 'down', 'dalam'],
  shallow: ['浅', 'shallow', 'up', 'dangkal'],
  leave: ['退出', '离开', 'leave', 'quit', 'exit'],
  join: ['加入', '钓鱼', '钓', '上船', 'join', 'fish', 'play', 'ikan', 'main', 'pesca', '1'],
};

/** @returns {'pull'|'left'|'right'|'deep'|'shallow'|'leave'|'join'|'chat'} */
export function parseCommand(text) {
  const t = String(text || '').trim().toLowerCase().normalize('NFKC');
  if (!t) return 'chat';
  // “拉拉拉拉”“pull!!!” 这类刷屏也要认
  const bare = t.replace(/[!！~～.。\s]+/g, ' ').trim();
  const first = bare.split(' ')[0];
  for (const [cmd, words] of Object.entries(WORDS))
    for (const w of words) {
      if (first === w) return cmd;
      if (/[\u4e00-\u9fff]/.test(w)) { if (bare.startsWith(w) && bare.length <= 8) return cmd; }
      else if (w.length > 1 && first === w.repeat(Math.max(1, Math.round(first.length / w.length)))) return cmd;
    }
  return 'chat';
}
