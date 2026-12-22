// Общие детали нижних пультов: дуги, секторы и чёрное железо
const D = Math.PI / 180;
export const FACE = '#141c21', EDGE = '#0b1013';
export const iron = (id) => `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="#66747b"/><stop offset=".4" stop-color="#2c373d"/><stop offset="1" stop-color="#10171b"/></linearGradient>`;

/** круговая шкала с центром cx, cy; углы в градусах по часовой стрелке, ноль повёрнут на from от направления вверх */
export function scale(cx, cy, from = 0) {
  const at = (r, d) => { const a = (d + from) * D; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; };
  const pt = (r, d) => at(r, d).map((v) => v.toFixed(2)).join(' ');
  const arc = (r, a, b) => `M${pt(r, a)}A${r} ${r} 0 0 1 ${pt(r, b)}`;
  const sector = (r0, r1, a, b) => `M${pt(r0, a)}L${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r0, b)}${r0 ? `A${r0} ${r0} 0 0 0 ${pt(r0, a)}` : ''}Z`;
  return { at, pt, arc, sector };
}
