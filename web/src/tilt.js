// Угломер: показывает наклон камеры в градусах, рычаг можно тянуть. Собран из тех же деталей, что и машинный телеграф
const C = 178, R = 150, D = Math.PI / 180;
const pt = (r, d) => `${(C - r * Math.cos(d * D)).toFixed(2)} ${(C - r * Math.sin(d * D)).toFixed(2)}`;
const wedge = (r0, r1, a, b) => `M${pt(r0, a)}L${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r0, b)}A${r0} ${r0} 0 0 0 ${pt(r0, a)}Z`;
/** set(deg, grip) - человек двигает рычаг, end() - отпустил */
export function makeTilt(root, [lo, hi], set, end) {
  let ticks = ''; for (let d = 5; d < 90; d += 5) ticks += `M${pt(R - 6, d)}L${pt(d % 15 ? R - 12 : R - 17, d)}`;
  root.innerHTML = `<svg viewBox="0 0 178 178" role="slider" tabindex="0" aria-label="Наклон камеры" aria-valuemin="${lo}" aria-valuemax="${hi}"><defs><linearGradient id="bt" x2="0" y2="1"><stop stop-color="#e6c384"/><stop offset=".5" stop-color="#b98f4a"/><stop offset="1" stop-color="#6e5228"/></linearGradient></defs>
    <path d="M${C} ${C}L${pt(R + 5, 0)}A${R + 5} ${R + 5} 0 0 1 ${pt(R + 5, 90)}Z" fill="url(#bt)"/><path d="M${C} ${C}L${pt(R, 0)}A${R} ${R} 0 0 1 ${pt(R, 90)}Z" fill="#26333a"/>
    <path class="ring" d="${wedge(100, R - 4, .8, 89.2)}"/><path class="fill"/><path d="${ticks}" stroke="#1b2830" stroke-width="1.6"/>
    ${[15, 30, 45, 60, 75].map((d) => { const [x, y] = pt(119, d).split(' '); return `<text class="num" x="${x}" y="${y}">${d}</text>`; }).join('')}
    <text class="deg" x="${C - 42}" y="${C - 34}"></text><text class="cap" x="${C - 44}" y="${C - 13}">Наклон</text>
    <g class="arm"><path d="M${C - 98} ${C - 2}H${C - R - 4}V${C + 2}H${C - 98}Z" fill="#1b2830"/><circle class="knob" cx="${C - R - 12}" cy="${C}" r="10" fill="url(#bt)" stroke="#5b4320" stroke-width="1.5"/></g></svg>`;
  const svg = root.firstChild, fill = svg.querySelector('.fill'), arm = svg.querySelector('.arm'), deg = svg.querySelector('.deg'); let at = -1, whole = -1, stuck = false, grip = false;
  const angle = (e) => { const b = svg.getBoundingClientRect(), k = 178 / b.width, x = C - (e.clientX - b.left) * k, y = C - (e.clientY - b.top) * k; return Math.atan2(Math.max(0, y), Math.max(1e-3, x)) / D; };
  svg.addEventListener('mousedown', (e) => e.preventDefault());   // мышь не забирает фокус: стрелки продолжают двигать карту
  svg.addEventListener('pointerdown', (e) => { grip = true; svg.setPointerCapture(e.pointerId); set(angle(e), true); });
  svg.addEventListener('pointermove', (e) => { if (grip) set(angle(e), true); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(n, () => { if (grip) { grip = false; end(); } });
  svg.addEventListener('keydown', (e) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); set(whole + d); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); set(e.key === 'Home' ? lo : hi); } });
  return {
    /** a - настоящий угол камеры, stop - упёрлась в препятствие */
    show(a, stop) {
      if (Math.abs(a - at) > .04) { at = a; const q = Math.min(89.2, Math.max(.9, a)); fill.setAttribute('d', wedge(100, R - 4, .8, q)); arm.setAttribute('transform', `rotate(${a.toFixed(2)} ${C} ${C})`); const w = Math.round(a); if (w !== whole) { whole = w; deg.textContent = `${w}°`; svg.setAttribute('aria-valuenow', w); svg.setAttribute('aria-valuetext', `${w}°`); } }
      if (stop !== stuck) { stuck = stop; arm.classList.toggle('stop', stop); }
    },
  };
}
