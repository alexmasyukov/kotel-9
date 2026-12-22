// Машинный телеграф: внешнее кольцо - погода, среднее - ветер, ступица - день и ночь
const NS = 'http://www.w3.org/2000/svg', CX = 215, CY = 206;
const pt = (r, d) => { const a = d * Math.PI / 180; return [CX + r * Math.sin(a), CY - r * Math.cos(a)].map((v) => v.toFixed(2)).join(' '); };
const seg = (r0, r1, a, b) => `M${pt(r0, a)}L${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r0, b)}${r0 ? `A${r0} ${r0} 0 0 0 ${pt(r0, a)}` : ''}Z`;
export function makeDial(root, on) {
  const groups = {
    weather: { r: [148, 196], tr: 165, v: [['clear', 'Без снега'], ['snow', 'Снег'], ['storm', 'Метель']] },
    wind: { r: [94, 142], tr: 112, v: [[0, 'Слабый'], [1, 'Сильный'], [2, 'Мощный']], cls: 'in' },
    night: { r: [0, 86], v: [[0, 'День'], [1, 'Ночь']] },
  };
  const label = { weather: 'Погода', wind: 'Ветер', night: 'Время суток' };
  let h = `<svg viewBox="0 0 430 212" aria-label="Управление погодой"><defs><linearGradient id="br" x2="0" y2="1"><stop stop-color="#e6c384"/><stop offset=".5" stop-color="#b98f4a"/><stop offset="1" stop-color="#6e5228"/></linearGradient></defs><path d="${seg(0, 204, -90, 90)}" fill="url(#br)"/><path d="${seg(0, 199, -90, 90)}" fill="#26333a"/>`;
  for (const [g, o] of Object.entries(groups)) {
    const n = o.v.length, st = 180 / n; h += `<g role="radiogroup" aria-label="${label[g]}">`;
    o.v.forEach(([v, t], i) => {
      const a = -90 + i * st, b = a + st, gap = g === 'night' ? .9 : .55;
      h += `<g class="seg ${o.cls || ''}" role="radio" tabindex="0" aria-checked="false" data-g="${g}" data-v="${v}" aria-label="${g === 'wind' ? t + ' ветер' : t}"><path class="f" d="${seg(o.r[0] ? o.r[0] : 0, o.r[1], a + gap, b - gap)}"/>`;
      if (g === 'night') h += `<text x="${CX + (i ? 40 : -40)}" y="${CY - 22}">${t}</text>` + (i ? `<path d="M${CX + 46} ${CY - 65}a13 13 0 1 0 9 21a11 11 0 0 1 -9 -21z" fill="#26333a"/>` : `<circle cx="${CX - 40}" cy="${CY - 54}" r="8" fill="#26333a"/><g stroke="#26333a" stroke-width="2.4">${[...Array(8)].map((_, k) => { const q = k * Math.PI / 4; return `<path d="M${CX - 40 + 11 * Math.cos(q)} ${CY - 54 + 11 * Math.sin(q)}l${4.5 * Math.cos(q)} ${4.5 * Math.sin(q)}"/>`; }).join('')}</g>`);
      else h += `<path id="tp-${g}-${i}" d="M${pt(o.tr, a)}A${o.tr} ${o.tr} 0 0 1 ${pt(o.tr, b)}" fill="none"/><text><textPath href="#tp-${g}-${i}" startOffset="50%">${t}${g === 'wind' && i === 1 ? ' ветер' : ''}</textPath></text>`;
      h += '</g>';
    });
    h += '</g>';
  }
  h += `<g class="lev" data-l="weather" style="transform-origin:${CX}px ${CY}px"><path d="M${CX - 3} ${CY - 189}h6l3 -20h-12z" fill="url(#br)"/><circle cx="${CX}" cy="${CY - 213}" r="8.5" fill="url(#br)" stroke="#5b4320" stroke-width="1.5"/></g>`;
  h += `<g class="lev" data-l="wind" style="transform-origin:${CX}px ${CY}px"><path d="M${CX} ${CY - 153}l8.5 13h-17z" fill="url(#br)" stroke="#5b4320" stroke-width="1.2"/></g></svg>`;
  root.innerHTML = h;
  const segs = [...root.querySelectorAll('.seg')];
  const api = { set(g, v) { const o = groups[g]; const i = o.v.findIndex(([q]) => String(q) === String(v)); segs.filter((s) => s.dataset.g === g).forEach((s, k) => s.setAttribute('aria-checked', k === i)); const l = root.querySelector(`[data-l=${g}]`); if (l) l.style.transform = `rotate(${-60 + i * 60}deg)`; } };
  const fire = (s) => { const g = s.dataset.g; const v = g === 'weather' ? s.dataset.v : +s.dataset.v; api.set(g, v); on(g, v); };
  segs.forEach((s) => { s.addEventListener('click', () => fire(s)); s.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(s); } const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const q = segs.filter((k) => k.dataset.g === s.dataset.g), n = q[q.indexOf(s) + d]; if (n) { n.focus(); fire(n); } } }); });
  return api;
}
