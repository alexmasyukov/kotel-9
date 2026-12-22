// Темп отрисовки: выбор 60/120 кадров, ровный шаг и разрешение, которое подстраивается под ноутбук
const BUDGET = { 60: 2.2e6, 120: 1.7e6 };   // сколько пикселей рисуем за кадр
const REST = 30, LINGER = 1200;   // пока камера стоит, хватает 30 кадров; LINGER - сколько миллисекунд после движения держим полный темп
export class Pace {
  constructor(Q) {
    let s; try { s = localStorage.getItem('k9-fps'); } catch { } this.fps = [60, 120].includes(+(Q.get('fps') || s)) ? +(Q.get('fps') || s) : 60;
    this.cap = +Q.get('dpr') || 1.6; this.scale = 1; this.top = 1; this.last = this.prev = 0; this.display = 1000 / 60; this.gaps = []; this.sum = this.n = this.calm = 0; this.real = 0; this.cpu = 0; this.dirty = false; this.awake = 0; this.rate = this.fps;
  }
  set(fps) { this.fps = fps; try { localStorage.setItem('k9-fps', fps); } catch { } this.scale = this.top = 1; this.sum = this.n = this.calm = 0; this.dirty = true; }
  fit(w, h) { this.dpr = Math.min(devicePixelRatio, this.cap, Math.sqrt(BUDGET[this.fps] / (w * h))); this.dpr = Math.max(this.dpr, .75); this.dirty = false; }
  /** камеру двигают: рисуем в полном темпе */
  wake() { this.awake = performance.now() + LINGER; }
  /** шаг времени в секундах или 0, если этот тик экрана пропускаем */
  tick(now) {
    const gap = now - this.prev, rate = now < this.awake ? this.fps : Math.min(this.fps, REST), step = 1000 / rate; this.prev = now;
    if (gap > 0 && gap < 100) { this.gaps.push(gap); if (this.gaps.length > 30) { const m = this.gaps.sort((a, b) => a - b)[15]; this.display = Math.max(4, Math.min(this.display, m)); this.gaps.length = 0; } }
    if (now - this.last < step - 1.5) return 0;
    const raw = now - (this.real_ || now - step); this.real_ = now; this.last = Math.max(this.last + step, now - step); this.t0 = performance.now();
    const same = rate === this.rate; if (!same) { this.rate = rate; this.sum = this.n = 0; }   // о мощности ноутбука судим только в полном темпе
    this.born ??= now; if (same && rate === this.fps && raw < 80 && now - this.born > 4000) { this.sum += raw; this.n++; }   // первые секунды идёт прогрев шейдеров, их не судим
    if (this.n >= 50) this.judge(Math.max(step, this.display));
    return Math.min(.05, Math.max(raw, .5) / 1000);
  }
  // не успеваем - снижаем внутреннее разрешение; долго успеваем - пробуем вернуть
  judge(goal) {
    const avg = this.sum / this.n; this.real = 1000 / avg; this.sum = this.n = 0;
    if (avg > goal * 1.17) { this.calm = 0; if (this.scale > .56) { this.top = this.scale; this.scale = Math.max(.55, this.scale * .86); this.dirty = true; } }
    else if (++this.calm > 14 && this.scale < 1) { this.calm = 0; const n = Math.min(1, this.scale / .93); if (n < this.top * .99 || this.top === 1) { this.scale = n; this.dirty = true; } }
  }
  done() { this.cpu += (performance.now() - this.t0 - this.cpu) * .05; }
}
