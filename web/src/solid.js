// Камера как твёрдый шар: упирается в здания, механизмы, «Мамонта», дирижабль, роботов и лёд
import * as THREE from 'three';
import { W, M as MEM } from './sim.js';
import { U, cutOf, cutK } from './env.js';
import { surfaceY } from './terrain.js';

const CT = 32, SKIN = .02, FLOOR_GAP = 1.2;
export const R_MOVE = 1.1, R_TURN = 1.45;   // при повороте и приближении держимся чуть дальше: потом можно ехать вдоль крыши, не цепляясь за заклёпки

/** раскладывает треугольники тела пучками по соседству, чтобы ядро проверяло только ближние */
let top = 0, bodies = 0;
function pack({ src, from, n, geos, rule }) {
  const tri = [], a = new THREE.Vector3(); for (const g of geos) { const p = g.attributes.position, ix = g.index, m = g.userData.far || (ix ? ix.count : p.count); for (let i = 0; i < m; i++) { a.fromBufferAttribute(p, ix ? ix.getX(i) : i); tri.push(a.x, a.y, a.z); } }
  const nt = tri.length / 9; if (!nt) return; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < tri.length; i++) { const k = i % 3; if (tri[i] < lo[k]) lo[k] = tri[i]; if (tri[i] > hi[k]) hi[k] = tri[i]; }
  // порядок Мортона по центрам треугольников
  const key = new Float64Array(nt), size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-3);
  for (let t = 0; t < nt; t++) { let c = 0; const q = [0, 1, 2].map((k) => Math.min(1023, ((tri[t * 9 + k] + tri[t * 9 + 3 + k] + tri[t * 9 + 6 + k]) / 3 - lo[k]) / size * 1023 | 0)); for (let b = 9; b >= 0; b--) for (let k = 0; k < 3; k++) c = c * 2 + (q[k] >> b & 1); key[t] = c; }
  const ord = Array.from(key.keys()).sort((x, y) => key[x] - key[y]), nc = Math.ceil(nt / CT), first = top; top += nc; if (top * 4 > MEM.colS.length || bodies * 12 >= MEM.colB.length) throw new Error('препятствий больше, чем мест в ядре');
  for (let c = 0; c < nc; c++) {
    const l = [1e9, 1e9, 1e9], h = [-1e9, -1e9, -1e9], o = (first + c) * CT * 9;
    for (let i = 0; i < CT; i++) { const t = ord[Math.min(nt - 1, c * CT + i)] * 9; for (let k = 0; k < 9; k++) { const v = MEM.colT[o + i * 9 + k] = tri[t + k]; l[k % 3] = Math.min(l[k % 3], v); h[k % 3] = Math.max(h[k % 3], v); } }
    const m = [0, 1, 2].map((k) => (l[k] + h[k]) / 2); let r = 0; for (let i = 0; i < CT * 9; i += 3) r = Math.max(r, Math.hypot(MEM.colT[o + i] - m[0], MEM.colT[o + i + 1] - m[1], MEM.colT[o + i + 2] - m[2])); MEM.colS.set([...m, r], (first + c) * 4);
  }
  const m = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2); let r = 0; for (let i = 0; i < tri.length; i += 3) r = Math.max(r, Math.hypot(tri[i] - m[0], tri[i + 1] - m[1], tri[i + 2] - m[2]));
  MEM.colB.set([src, from, n, first, nc, ...m, r, rule, 0, 0], bodies++ * 12);
}

export class Solid {
  /** robots - живой список роботов: их проще считать шарами */
  constructor(solids, wallGeo, robots) {
    solids.forEach(pack); this.n = bodies; new THREE.Matrix4().toArray(MEM.colM, 0); pack({ src: 2, from: 0, n: 1, geos: [wallGeo], rule: 2 }); this.robots = robots;
    this.c = new THREE.Vector3(0, 1, 0); this.p = new THREE.Vector3(); this.q = new THREE.Vector3(); this.s = new THREE.Spherical(); this.o = new THREE.Vector3(); this.hx = this.hz = 0; this.way = false;
  }
  /** глубина касания шара радиуса r в точке P при взгляде на T; в hx, hz - куда отъехать по горизонтали, way - есть ли куда */
  probe(P, T, r) {
    const c = cutOf(P, T, this.c), O = MEM.colO; let best = W.touch(0, this.n, P.x, P.y, P.z, r, c.x, c.y, c.z); this.way = false;
    const side = (qx, qy, qz, R) => { const x = P.x - qx, z = P.z - qz, h = Math.hypot(x, z), y = P.y - qy, need = Math.sqrt(Math.max(0, (R + SKIN) ** 2 - y * y)) - h; this.way = h > 1e-3 && need > 0; if (this.way) { const k = Math.min(need, r) / h; this.hx = x * k; this.hz = z * k; } };
    if (best > 0) side(O[0], O[1], O[2], r); else best = 0;
    for (const { p } of this.robots) { const d = r + 2.1 - Math.hypot(P.x - p.x, P.y - p.y - 2.3, P.z - p.z); if (d > best) { best = d; side(p.x, p.y + 2.3, p.z, r + 2.1); } }
    const R = Math.hypot(P.x, P.z); if (R > 38) {
      // ледяная стена: проверяем в её исходной форме, поэтому высоту камеры «разжимаем» обратно
      if (R > 50) { const k = .94 * cutK(c, P.x, P.z, 56, 61), y = P.y > 3.2 ? 3.2 + (P.y - 3.2) / (1 - k) : P.y, d = W.touch(this.n, this.n + 1, P.x, y, P.z, r, 0, 1, 0); if (d > best) { best = d; const qx = O[0], qz = O[2], qy = P.y - (y - O[1]); side(qx, qy, qz, r); } }
      const h = this.land(P.x, P.z) + FLOOR_GAP - P.y; if (h > best) { best = h; const e = .7, gx = this.land(P.x + e, P.z) - this.land(P.x - e, P.z), gz = this.land(P.x, P.z + e) - this.land(P.x, P.z - e), g = Math.hypot(gx, gz) / (2 * e); this.way = g > .12; if (this.way) { const k = Math.min(r, h / g + SKIN) / (g * 2 * e); this.hx = -gx * k; this.hz = -gz * k; } }
    } else if (FLOOR_GAP - P.y > best) { best = FLOOR_GAP - P.y; this.way = false; }
    return best;
  }
  /** высота снега с учётом опущенного края */
  land(x, z) { const y = surfaceY(x, z); return y - Math.max(y - 3.2, 0) * .94 * cutK(this.c, x, z, 56, 61); }
  /** сдвиг в горизонтальной плоскости: вдоль препятствия скользим, в лоб упираемся. Возвращает true, если задели */
  slide(P, T, dx, dz, both = true) {
    const L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / (R_MOVE * .55))), p = this.p.copy(P), t = this.q.copy(T); let hit = false, was = this.probe(p, t, R_MOVE);
    for (let i = 0; i < n; i++) {
      const x = p.x, z = p.z; p.x += dx / n; p.z += dz / n; if (both) { t.x = T.x + p.x - P.x; t.z = T.z + p.z - P.z; } let d = this.probe(p, t, R_MOVE);
      for (let k = 0; d > 0 && this.way && k < 5; k++) { hit = true; p.x += this.hx; p.z += this.hz; if (both) { t.x = T.x + p.x - P.x; t.z = T.z + p.z - P.z; } d = this.probe(p, t, R_MOVE); }
      // в узкой щели выталкивание из одного предмета не должно перебросить камеру за другой
      if (d > was + 1e-4 || Math.hypot(p.x - x, p.z - z) > L / n * 1.3 + was + .04) { p.x = x; p.z = z; hit = true; break; } was = d;
    }
    if (both) { T.x += p.x - P.x; T.z += p.z - P.z; } P.x = p.x; P.z = p.z; return hit;
  }
  /** поворот, наклон и приближение вокруг T к положению to: каждое движение идёт до касания. Возвращает, что упёрлось */
  turn(P, T, to) {
    const s = this.s.setFromVector3(this.o.subVectors(P, T)), p = this.p, at = () => p.setFromSpherical(s).add(T); let depth = this.probe(P, T, R_TURN), r = R_TURN, hit = '', moved = false; if (depth > 0) depth = this.probe(P, T, r = R_MOVE);
    for (const k of ['theta', 'phi', 'radius']) {
      let d = to[k] - s[k]; if (k === 'theta') d = Math.atan2(Math.sin(d), Math.cos(d)); const arc = Math.abs(d) * (k === 'radius' ? 1 : k === 'phi' ? s.radius : s.radius * Math.sin(s.phi)); if (arc < 1e-5) continue;
      const a = s[k], n = Math.min(160, Math.ceil(arc / .7)); let ok = 0, bad = 0;
      for (let i = 1; i <= n; i++) { s[k] = a + d * i / n; const q = this.probe(at(), T, r); if (q > depth + 1e-3) { bad = i / n; break; } depth = q; ok = i / n; }
      if (bad) { hit += k + ' '; for (let i = 0; i < 5; i++) { const m = (ok + bad) / 2; s[k] = a + d * m; const q = this.probe(at(), T, r); if (q > depth + 1e-3) bad = m; else { ok = m; depth = q; } } }
      s[k] = a + d * ok; moved ||= ok > 0;
    }
    if (moved) P.copy(at()); return hit;
  }
  /** на камеру наехали: дирижабль, стрела крана, «Мамонт». Отодвигаем её, не меняя высоты */
  yield(P, T, both = true) {
    let was = this.probe(P, T, R_MOVE); if (!was) return false;
    for (let k = 0; k < 10 && was > 0; k++) {
      let x = this.hx, z = this.hz; if (!this.way) { const O = MEM.colO, h = Math.hypot(P.x - O[0], P.z - O[2]) || 1; x = (P.x - O[0]) / h * .2 || .2; z = (P.z - O[2]) / h * .2; }
      const m = Math.min(1, .3 / Math.hypot(x, z)); x *= m; z *= m; const move = (q) => { P.x += x * q; P.z += z * q; if (both) { T.x += x * q; T.z += z * q; } };
      move(1); const d = this.probe(P, T, R_MOVE); if (d > was + .02) { move(-1); break; } was = d;
    } return true;
  }
  /** над точкой чистое небо: значит, она не внутри здания */
  open(P, T) { const p = this.o.copy(P); for (let i = 0; i < 34; i++) { p.y += 1.4; if (W.touch(0, this.n, p.x, p.y, p.z, .75, this.c.x, this.c.y, this.c.z) > 0) return false; } return true; }
  /** место для осмотра: если точка P занята, поднимаемся выше вокруг T */
  perch(P, T) { const s = new THREE.Spherical().setFromVector3(new THREE.Vector3().subVectors(P, T)), p = new THREE.Vector3(), phi = s.phi; let spare = null; for (let i = 0; i < 14; i++) { s.phi = Math.max(.09, phi - i * .09); p.setFromSpherical(s).add(T); if (this.probe(p, T, R_TURN) > 0) continue; if (this.open(p, T)) return P.copy(p); spare ||= p.clone(); } return spare ? P.copy(spare) : P; }
  /** на сколько поднять перелёт из a в b, чтобы не пройти сквозь здания */
  arch(a, b, ta, tb) { const p = new THREE.Vector3(), t = new THREE.Vector3(); let best = 0, bn = 1e9; for (const h of [0, 4, 9, 16, 25, 36, 50]) { let n = 0; for (let i = 1; i < 40; i++) { const e = i / 40; p.lerpVectors(a, b, e); p.y += Math.sin(Math.PI * e) * h; if (this.probe(p, t.lerpVectors(ta, tb, e), .9) > 0) n++; } if (n < bn) { bn = n; best = h; } if (!n) break; } return best; }
}
