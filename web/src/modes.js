// Погода, ветер, время суток и форсаж котла: телеграф, клавиши 1-6, N и G, автоматическая смена суток
import { WEATHER } from './env.js';
import { makeDial } from './dial.js';
import { $, press } from './dom.js';

const HOT = { Digit1: ['weather', 'clear'], Digit2: ['weather', 'snow'], Digit3: ['weather', 'storm'], Digit4: ['wind', 0], Digit5: ['wind', 1], Digit6: ['wind', 2] };
const HALF_DAY = 30;   // секунд до смены дня и ночи

export class Modes {
  constructor(env, Q) {
    this.env = env; this.state = { weather: 'snow', wind: 0, night: 0 }; this.boost = Q.has('boost'); this.cycle = false; this.clock = 0; this.bars = {}; const s = this.state;
    if (WEATHER[Q.get('weather')]) s.weather = Q.get('weather'); if (Q.get('wind')) s.wind = Math.min(2, +Q.get('wind') | 0); if (Q.get('night')) s.night = 1;
    this.dial = makeDial($('#dial'), (g, value) => { s[g] = value; if (g === 'night') this.setCycle(false); this.apply(); });
    $('#b-cycle').onclick = () => { this.setCycle(!this.cycle); this.clock = HALF_DAY; };   // первая смена сразу
    $('#b-boost').onclick = () => this.setBoost(!this.boost);
    addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) this.key(e.code.replace('Numpad', 'Digit')); });
    this.sync();
  }
  key(code) {
    if (code === 'KeyG') { this.setBoost(!this.boost); return; }
    if (code === 'KeyN') { this.state.night = 1 - this.state.night; this.setCycle(false); } else if (HOT[code]) { const [g, value] = HOT[code]; this.state[g] = value; } else return;
    this.sync();
  }
  setBoost(on) { this.boost = on; this.apply(); }
  setCycle(on) { this.cycle = on; press('#b-cycle', on); $('#b-cycle').classList.toggle('on', on); }
  /** показать состояние на телеграфе и передать его погоде */
  sync() { for (const g in this.state) this.dial.set(g, this.state[g]); this.apply(); }
  apply() {
    const { weather, wind, night } = this.state; Object.assign(this.env.target, { weather, wind, night, boost: this.boost }); $('#b-boost').classList.toggle('on', this.boost); $('#b-boost b').textContent = this.boost ? 'Выключить форсаж' : 'Включить форсаж!'; document.body.classList.toggle('night', !!night);
    // на форсаже котёл отбивает мороз от города, снаружи холод прежний
    const cold = WEATHER[weather].t - night * 9 - wind * 5, t = this.boost ? Math.round(9 + cold / 8) : cold - 29; $('#temp').innerHTML = `${this.boost ? 'В городе' : 'Снаружи'} <b>${t > 0 ? '+' : ''}${String(t).replace('-', '−')} °C</b>`;
  }
  bar(id, k) { const v = Math.min(1, k).toFixed(2); if (this.bars[id] !== v) { this.bars[id] = v; $(id).style.setProperty('--k', v); } }
  tick(dt) {
    this.bar('#b-boost', this.env.cur.melt); this.bar('#b-cycle', this.cycle ? this.clock / HALF_DAY : 0);   // сколько растаяло и сколько прошло от половины суток
    if (!this.cycle) return; this.clock += dt; if (this.clock > HALF_DAY) { this.clock = 0; this.state.night = 1 - this.state.night; this.sync(); }
  }
}
