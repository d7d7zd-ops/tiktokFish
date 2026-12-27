// 全程序化音效，零素材。浏览器要求首次点击后才能出声；OBS 浏览器源可自动播放。
export class Audio {
  constructor() { this.on = true; this.last = {}; }
  ctx() {
    if (!this.c) {
      this.c = new (window.AudioContext || window.webkitAudioContext)();
      this.out = this.c.createGain(); this.out.gain.value = .35; this.out.connect(this.c.destination);
      const n = this.c.sampleRate, b = this.c.createBuffer(1, n, n), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
    }
    if (this.c.state === 'suspended') this.c.resume().catch(() => {});
    return this.c;
  }
  tone(f0, f1, dur, vol = .3, type = 'sine', at = 0) {
    const c = this.ctx(), t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + .02);
  }
  hiss(f, dur, vol = .3, q = .8) {
    const c = this.ctx(), t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f * .35, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(b).connect(g).connect(this.out); s.start(t); s.stop(t + dur);
  }
  play(n) {
    const now = performance.now();
    if (!this.on || document.hidden || now - (this.last[n] || 0) < 70) return;
    this.last[n] = now;
    if (!this.c && !navigator.userActivation?.hasBeenActive && !this.force) return;
    const T = (...a) => this.tone(...a);
    ({
      join: () => { T(520, 780, .12, .16); }, plop: () => { T(420, 130, .13, .3); this.hiss(1400, .12, .12); },
      bite: () => { T(900, 900, .07, .2, 'triangle'); T(1200, 1200, .1, .2, 'triangle', .09); }, reel: () => this.hiss(3200, .07, .16, 3),
      splash: () => { this.hiss(1500, .5, .5); T(200, 70, .25, .3); }, snap: () => { T(300, 110, .25, .15, 'triangle'); },
      win: () => [660, 880].forEach((f, i) => T(f, f, .16, .18, 'triangle', i * .09)), gift: () => [784, 988, 1319].forEach((f, i) => T(f, f, .2, .16, 'triangle', i * .07)),
      big: () => [523, 659, 784, 1047, 1319].forEach((f, i) => T(f, f, .35, .2, 'triangle', i * .1)), // 礼物与协作
      tick: () => T(1100, 900, .05, .1), pop2: () => { T(300, 720, .08, .2); T(220, 540, .1, .2, 'sine', .13); }, drip: () => { T(1250, 620, .11, .2); T(820, 1500, .09, .12, 'sine', .22); },
      bubble: () => [260, 340, 300, 420, 380].forEach((f, i) => T(f, f * 1.9, .07, .14, 'sine', i * .07)), zap: () => { this.hiss(5200, .35, .4, 1.5); T(1500, 160, .32, .16, 'sawtooth'); },
      puff: () => { T(240, 420, .18, .16); this.hiss(900, .2, .08); }, boing: () => { this.hiss(700, .25, .2); T(150, 480, .22, .3, 'sine', .25); T(480, 260, .3, .22, 'sine', .47); },
      net: () => { this.hiss(2400, .16, .22); T(500, 700, .1, .12, 'triangle', .08); }, ease: () => T(700, 420, .14, .1, 'triangle'), drag: () => this.hiss(4200, .09, .13, 6),
      string: () => { T(392, 392, .4, .16, 'triangle'); T(784, 784, .3, .08, 'triangle', .02); }, dj: () => [330, 415, 494, 659].forEach((f, i) => T(f, f, .13, .12, 'triangle', i * .11)),
      wave: () => this.hiss(700, 1.1, .22), fail: () => { T(260, 120, .5, .14); this.hiss(400, .7, .1); },
      boss: () => { T(70, 45, 1.4, .6, 'sawtooth'); T(140, 90, 1.4, .3); this.hiss(500, 1.2, .3); },
    })[n]?.();
  }
}
