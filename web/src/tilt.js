// Угломер: показывает наклон камеры в градусах, рычаг можно тянуть
import { scale, iron, bronze, FACE, EDGE } from './gauge.js';

const SIZE = 178, C = SIZE, R = 150, { at, pt, sector } = scale(C, C, -90);   // 0 - вдоль земли, 90 - отвесно вниз
const STEPS = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function draw(lo, hi) {
  let ticks = ''; for (let d = 5; d < 90; d += 5) ticks += `M${pt(R - 5, d)}L${pt(d % 15 ? R - 11 : R - 17, d)}`;
  // цифры рисуем дважды: тёмные на эмали и светлые на бронзе
  const nums = [20, 45, 70].map((d) => { const [x, y] = at(115.5, d); return `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}">${d}</text>`; }).join('');
  return `<svg viewBox="0 0 ${SIZE} ${SIZE}" role="slider" tabindex="0" aria-label="Наклон камеры" aria-valuemin="${lo}" aria-valuemax="${hi}"><defs>${iron('bt')}${bronze('bzt')}<clipPath id="tc"><path class="fill"/></clipPath></defs>
    <path d="${sector(0, R + 5, 0, 90)}" fill="url(#bt)"/><path d="${sector(0, R, 0, 90)}" fill="${FACE}"/>
    <path class="ring" d="${sector(100, R - 4, .8, 89.2)}"/><path class="fill"/><path d="${ticks}" stroke="#1b2830" stroke-width="2"/>
    <g class="num">${nums}</g><g class="num in" clip-path="url(#tc)">${nums}</g>
    <text class="deg" x="${C - 40}" y="${C - 39}"></text><text class="cap" x="${C - 44}" y="${C - 14}">Наклон</text>
    <g class="arm"><path d="M${C - 98} ${C - 2}H${C - R - 4}V${C + 2}H${C - 98}Z" fill="#1b2830"/><circle class="knob" cx="${C - R - 12}" cy="${C}" r="10" fill="url(#bt)" stroke="${EDGE}" stroke-width="1.5"/></g></svg>`;
}

/** set(deg, grip) - человек двигает рычаг, end() - отпустил */
export function makeTilt(root, [lo, hi], set, end) {
  root.innerHTML = draw(lo, hi);
  const svg = root.firstChild, fill = svg.querySelectorAll('.fill'), arm = svg.querySelector('.arm'), deg = svg.querySelector('.deg');
  let shown = -1, whole = -1, stuck = false, grip = false;
  const angle = (e) => { const b = svg.getBoundingClientRect(), k = SIZE / b.width, x = C - (e.clientX - b.left) * k, y = C - (e.clientY - b.top) * k; return Math.atan2(Math.max(0, y), Math.max(1e-3, x)) * 180 / Math.PI; };
  svg.addEventListener('mousedown', (e) => e.preventDefault());   // мышь не забирает фокус: стрелки продолжают двигать карту
  svg.addEventListener('pointerdown', (e) => { grip = true; svg.setPointerCapture(e.pointerId); set(angle(e), true); });
  svg.addEventListener('pointermove', (e) => { if (grip) set(angle(e), true); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(n, () => { if (grip) { grip = false; end(); } });
  svg.addEventListener('keydown', (e) => {
    const to = STEPS[e.key] ? whole + STEPS[e.key] : { Home: lo, End: hi }[e.key]; if (to === undefined) return;
    e.preventDefault(); set(to);
  });
  const turn = (a) => {
    shown = a; const d = sector(100, R - 19, .8, clamp(a, .9, 89.2)); fill.forEach((p) => p.setAttribute('d', d)); arm.setAttribute('transform', `rotate(${a.toFixed(2)} ${C} ${C})`);
    const w = Math.round(a); if (w === whole) return;
    whole = w; deg.textContent = `${w}°`; svg.setAttribute('aria-valuenow', w); svg.setAttribute('aria-valuetext', `${w}°`);
  };
  return {
    /** a - настоящий угол камеры, stop - упёрлась в препятствие */
    show(a, stop) { if (Math.abs(a - shown) > .04) turn(a); if (stop !== stuck) { stuck = stop; arm.classList.toggle('stop', stop); } },
  };
}
