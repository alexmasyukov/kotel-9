// Общие детали нижних пультов: дуги, секторы и чёрное железо с бронзой
const D = Math.PI / 180;
export const FACE = '#141c21', EDGE = '#0b1013';
const metal = (dir, stops) => (id) => `<linearGradient id="${id}" ${dir}>${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join('')}</linearGradient>`;
export const iron = metal('x2="0" y2="1"', [[0, '#66747b'], [.4, '#2c373d'], [1, '#10171b']]);
// полированная бронза: косой блик, тень за ним и слабый отсвет у дальнего края
export const bronze = metal('x2="1" y2="1"', [[0, '#6b4622'], [.16, '#a8763f'], [.3, '#f3d6a4'], [.38, '#cf9f62'], [.55, '#8f6231'], [.76, '#5f3e1d'], [.9, '#b98750'], [1, '#7a5229']]);

/** круговая шкала с центром cx, cy; углы в градусах по часовой стрелке, ноль повёрнут на from от направления вверх */
export function scale(cx, cy, from = 0) {
  const at = (r, d) => { const a = (d + from) * D; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; };
  const pt = (r, d) => at(r, d).map((v) => v.toFixed(2)).join(' ');
  const arc = (r, a, b) => `M${pt(r, a)}A${r} ${r} 0 0 1 ${pt(r, b)}`;
  const sector = (r0, r1, a, b) => `M${pt(r0, a)}L${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r0, b)}${r0 ? `A${r0} ${r0} 0 0 0 ${pt(r0, a)}` : ''}Z`;
  return { at, pt, arc, sector };
}
