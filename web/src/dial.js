// Машинный телеграф: внешнее кольцо - погода, среднее - ветер, ступица - день и ночь
import { scale, iron, bronze, FACE, EDGE } from './gauge.js';

const CX = 215, CY = 206, { arc, sector } = scale(CX, CY);
const RINGS = {
  weather: { label: 'Погода', r: [148, 196], text: 163, items: [['clear', 'Без снега'], ['snow', 'Снег'], ['storm', 'Метель']] },
  wind: { label: 'Ветер', r: [94, 142], text: 110, cls: 'in', items: [[0, 'Слабый'], [1, 'Сильный'], [2, 'Мощный']], full: (t) => `${t} ветер` },
  night: { label: 'Время суток', r: [0, 86], gap: .9, items: [[0, 'День'], [1, 'Ночь']] },
};

const rays = (x, y) => [...Array(8)].map((_, k) => { const c = Math.cos(k * Math.PI / 4), s = Math.sin(k * Math.PI / 4); return `<path d="M${x + 11 * c} ${y + 11 * s}l${4.5 * c} ${4.5 * s}"/>`; }).join('');
const sun = `<circle class="ico" cx="${CX - 40}" cy="${CY - 54}" r="8"/><g class="ray" stroke-width="2.4">${rays(CX - 40, CY - 54)}</g>`;
const moon = `<path class="ico" d="M${CX + 46} ${CY - 65}a13 13 0 1 0 9 21a11 11 0 0 1 -9 -21z"/>`;

function segment(g, ring, i) {
  const [value, text] = ring.items[i], step = 180 / ring.items.length, a = -90 + i * step, b = a + step, gap = ring.gap || .55, name = ring.full?.(text) ?? text, id = `tp-${g}-${i}`;
  const face = ring.text
    ? `<path id="${id}" d="${arc(ring.text, a, b)}" fill="none"/><text><textPath href="#${id}" startOffset="50%">${text}</textPath></text>`
    : `<text x="${CX + (i ? 40 : -40)}" y="${CY - 16}">${text}</text>${i ? moon : sun}`;
  return `<g class="seg ${ring.cls || ''}" role="radio" tabindex="0" aria-checked="false" data-g="${g}" data-v="${value}" aria-label="${name}"><title>${name}</title><path class="f" d="${sector(...ring.r, a + gap, b - gap)}"/>${face}</g>`;
}
const lever = (g, inner) => `<g class="lev" data-l="${g}" style="transform-origin:${CX}px ${CY}px">${inner}</g>`;

/** on(кольцо, значение) - человек выбрал деление */
export function makeDial(root, on) {
  root.innerHTML = `<svg viewBox="0 0 430 ${CY}" aria-label="Управление погодой"><defs>${iron('br')}${bronze('bz')}</defs>
    <path d="${sector(0, 204, -90, 90)}" fill="url(#br)"/><path d="${sector(0, 199, -90, 90)}" fill="${FACE}"/>
    ${Object.entries(RINGS).map(([g, ring]) => `<g role="radiogroup" aria-label="${ring.label}">${ring.items.map((_, i) => segment(g, ring, i)).join('')}</g>`).join('')}
    ${lever('weather', `<path d="M${CX - 3} ${CY - 189}h6l3 -20h-12z" fill="url(#br)"/><circle cx="${CX}" cy="${CY - 213}" r="8.5" fill="url(#br)" stroke="${EDGE}" stroke-width="1.5"/>`)}
    ${lever('wind', `<path d="M${CX} ${CY - 153}l8.5 13h-17z" fill="url(#br)" stroke="${EDGE}" stroke-width="1.2"/>`)}</svg>`;
  const segs = [...root.querySelectorAll('.seg')], ringOf = (g) => segs.filter((s) => s.dataset.g === g);
  const set = (g, value) => {
    const i = RINGS[g].items.findIndex(([v]) => String(v) === String(value)), lev = root.querySelector(`[data-l=${g}]`);
    ringOf(g).forEach((s, k) => s.setAttribute('aria-checked', k === i)); if (lev) lev.style.transform = `rotate(${-60 + i * 60}deg)`;
  };
  const choose = (s) => { const { g, v } = s.dataset, value = g === 'weather' ? v : +v; set(g, value); on(g, value); };
  for (const s of segs) {
    s.addEventListener('click', () => choose(s));
    s.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(s); return; }
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
      const ring = ringOf(s.dataset.g), next = ring[ring.indexOf(s) + step]; if (next) { next.focus(); choose(next); }
    });
  }
  return { set };
}
