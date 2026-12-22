// Синтезированный звук: ветер, гул топки, молоты. Чем ближе камера, тем громче город
import { U } from './env.js';

const KEY = 'k9-sound', LOOP = 5, SEAM = 4000;   // длина шумовой петли в секундах и склейка её краёв в отсчётах
const FIRE = 130, THUD = 120;   // с какого расстояния слышно топку и копёр
const clamp = (x) => Math.min(1, Math.max(0, x));

export class Sound {
  constructor() { let s; try { s = localStorage.getItem(KEY); } catch { } this.on = s !== '0'; this.next = 0; }
  /** звук включён, и браузер уже разрешил его играть */
  get live() { return this.on && this.c?.state === 'running'; }

  /** Браузер не даёт звучать до первого действия человека: ждём любого нажатия, кроме нажатия на саму кнопку звука */
  arm(button) {
    const EV = ['pointerdown', 'pointerup', 'keydown'];
    const wake = (e) => { if (button.contains(e.target)) return; if (this.on) this.play(); off(); };
    const off = () => { if (!this.on || this.live) EV.forEach((n) => removeEventListener(n, wake, true)); };
    EV.forEach((n) => addEventListener(n, wake, true));
    document.addEventListener('visibilitychange', () => { if (!this.c) return; if (document.hidden) this.c.suspend(); else if (this.on) this.c.resume(); });
  }
  play() { if (!this.c) this.init(); if (this.c.state !== 'running') this.c.resume(); this.m.gain.setTargetAtTime(.9, this.c.currentTime, .4); }
  toggle(on) {
    this.on = on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { }
    if (on) this.play(); else this.m?.gain.setTargetAtTime(0, this.c.currentTime, .15);
  }

  init() {
    const c = this.c = new AudioContext(); this.m = c.createGain(); this.m.gain.value = 0; this.m.connect(c.destination);
    const white = this.noise(false), brown = this.noise(true);
    this.wind = this.loop(white, 'bandpass', 380, .9); this.howl = this.loop(white, 'bandpass', 900, 5);
    this.roar = this.loop(brown, 'lowpass', 140, .4); this.hiss = this.loop(white, 'highpass', 2600, .3);
  }
  noise(brown) {
    const sr = this.c.sampleRate, b = this.c.createBuffer(1, sr * LOOP, sr), d = b.getChannelData(0); let l = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = brown ? (l + .02 * w) / 1.02 : l * .6 + w * .4; d[i] = brown ? l * 3.4 : l; }
    for (let i = 0; i < SEAM; i++) { const k = i / SEAM; d[i] = d[i] * k + d[d.length - SEAM + i] * (1 - k); }
    return b;
  }
  loop(buffer, type, freq, q) {
    const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buffer; s.loop = true; s.loopEnd = LOOP - SEAM / c.sampleRate; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g).connect(this.m); s.start();
    return (gain, ease, fr) => { g.gain.setTargetAtTime(gain, c.currentTime, ease); if (fr) f.frequency.setTargetAtTime(fr, c.currentTime, .3); };
  }

  /** zoom: 0 - камера отведена до упора, 1 - вплотную; fire - расстояние до генератора */
  tick(zoom, fire) {
    if (!this.live) return;
    const w = U.uWindN.value, T = U.uTime.value, t = this.c.currentTime, all = .35 + .65 * zoom, heat = clamp(1 - fire / FIRE) ** 2, force = U.uForce.value;
    this.wind((.05 + w * .5) * all, .3, 260 + w * 420); this.howl(Math.max(0, w - .25) * .3 * all, .4, 620 + 420 * w + 160 * Math.sin(T * .8));
    this.roar(heat * 1.1 * (1 + force * .8), .3, 140 + force * 260 * (.8 + .2 * Math.sin(T * 31))); this.hiss(heat * (.035 + force * .12) * (1 + .6 * Math.sin(T * 2.4)), .1);
    if (t > this.next) { this.next = t + .55 + Math.random() * 1.6; this.clank(.004 + zoom * zoom * .08); }
  }
  /** удар парового копра */
  thud(dist) { const v = .7 * clamp(1 - dist / THUD) ** 2; if (this.live && v > .01) this.tone('sine', 95, v, .5, 34); }
  clank(v) { for (const [f, d] of [[820, .5], [1390, .3], [2210, .18]]) this.tone('triangle', f * (.94 + Math.random() * .12), v, d); }
  tone(type, freq, v, len, drop) {
    const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (drop) o.frequency.exponentialRampToValueAtTime(drop, t + .22);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(1e-4, t + len); o.connect(g).connect(this.m); o.start(t); o.stop(t + len);
  }
}
