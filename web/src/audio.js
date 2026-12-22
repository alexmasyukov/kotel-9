// Синтезированный звук: ветер, гул топки, молоты
import { U } from './env.js';
export class Sound {
  toggle(on) { if (on && !this.c) this.init(); if (this.c) { this.c.resume(); this.m.gain.setTargetAtTime(on ? .9 : 0, this.c.currentTime, .4); } this.on = on; }
  init() {
    const c = this.c = new AudioContext(), sr = c.sampleRate; this.m = c.createGain(); this.m.gain.value = 0; this.m.connect(c.destination);
    const buf = (brown) => { const b = c.createBuffer(1, sr * 5, sr), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = brown ? (l + .02 * w) / 1.02 : l * .6 + w * .4; d[i] = brown ? l * 3.4 : l; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[d.length - 4000 + i] * (1 - k); } return b; };
    const loop = (b, type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = 5 - 4000 / sr; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.m); s.start(); return { fl, g }; };
    const w = buf(false), b = buf(true);
    this.w1 = loop(w, 'bandpass', 380, .9); this.w2 = loop(w, 'bandpass', 900, 5); this.f1 = loop(b, 'lowpass', 140, .4); this.f2 = loop(w, 'highpass', 2600, .3); this.next = 0;
  }
  tick(dist) {
    if (!this.on) return; const t = this.c.currentTime, w = U.uWindN.value, near = Math.max(0, 1 - dist / 130), T = U.uTime.value;
    this.w1.g.gain.setTargetAtTime(.05 + w * .5, t, .3); this.w1.fl.frequency.setTargetAtTime(260 + w * 420, t, .3); this.w2.g.gain.setTargetAtTime(Math.max(0, w - .25) * .3, t, .4); this.w2.fl.frequency.setTargetAtTime(620 + 420 * w + 160 * Math.sin(T * .8), t, .3);
    this.f1.g.gain.setTargetAtTime(near * near * 1.1, t, .3); this.f2.g.gain.setTargetAtTime(near * near * .035 * (1 + .6 * Math.sin(T * 2.4)), t, .1);
    if (t > this.next) { this.next = t + .55 + Math.random() * 1.6; this.clank(near * .09); }
  }
  /** удар парового копра */
  thud(dist) { if (!this.on || !this.c) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), v = .7 * Math.max(0, 1 - dist / 120) ** 2; if (v < .01) return; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(34, t + .22); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(1e-4, t + .5); o.connect(g).connect(this.m); o.start(t); o.stop(t + .5); }
  clank(v) { const c = this.c, t = c.currentTime; for (const [f, d] of [[820, .5], [1390, .3], [2210, .18]]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f * (.94 + Math.random() * .12); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(1e-4, t + d); o.connect(g).connect(this.m); o.start(t); o.stop(t + d); } }
}
