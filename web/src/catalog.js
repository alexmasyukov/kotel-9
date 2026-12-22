// Вкладка «Карта объектов»: план города и осмотр любого объекта со всех сторон
import * as THREE from 'three';
import { U } from './env.js';
import { CATALOG, RINGS, RAYS, MAINS, polar, prims, marks, footOf, tickMaterials, mechNodes, staticPart } from './city.js';
import { makePeopleMesh, mammothMesh, rig, ACT, TOOL, STAGE_ROBOT } from './agents.js';
import { makeSmoke, makeFire, makeHalos } from './fx.js';
import { W, M as MEM, N as DIM, F, STAGE_MECH, putMech } from './sim.js';

const NS = 'http://www.w3.org/2000/svg';
const COL = { generator: '#e8a04e', workshop: '#c79c55', mine: '#c79c55', sawmill: '#c79c55', beacon: '#c79c55', cliffmine: '#d9a85c', walldrill: '#c79c55', thumper: '#c79c55', foundry: '#e08a4a', depot: '#c79c55', clock: '#e7c27c', gasholder: '#cf8a5a', crane: '#c79c55', infirmary: '#a9c7c4', lift: '#c79c55', landship: '#c07b52', windmill: '#c79c55', heathub: '#c9764a', greenhouse: '#8fb56a', canteen: '#cf7f55', bunkhouse: '#93a9b5', tent: '#b3a486', crates: '#7d8d95' };

const WIDE = new Set(['workshop', 'sawmill', 'foundry', 'cliffmine']);

export class Stage {
  constructor(A, envTex, wrapControls) {
    this.A = A; const s = this.scene = new THREE.Scene(); s.environment = envTex; s.environmentIntensity = .55; s.background = this.backdrop();
    this.cam = new THREE.PerspectiveCamera(34, 1, .1, 400); this.ctl = wrapControls(this.cam); Object.assign(this.ctl, { enableDamping: true, dampingFactor: .07, autoRotate: true, autoRotateSpeed: .9, maxPolarAngle: 1.68, enablePan: true, enabled: false });
    s.add(new THREE.HemisphereLight('#a9c6de', '#3a3532', .9));
    const key = this.key = new THREE.DirectionalLight('#ffe2bd', 2.7); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0005; key.shadow.normalBias = .03; key.shadow.radius = 4; s.add(key, key.target);
    const rim = this.rim = new THREE.DirectionalLight('#7fb2e6', 1.9); s.add(rim);
    this.base = new THREE.Group(); s.add(this.base);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.04, .06, 72), new THREE.MeshStandardMaterial({ color: '#74868f', roughness: .8 })); disc.position.y = -.032; disc.receiveShadow = true; const rimM = new THREE.Mesh(new THREE.TorusGeometry(1.03, .014, 8, 96), new THREE.MeshStandardMaterial({ color: '#b08a4a', metalness: .9, roughness: .35 })); rimM.rotation.x = Math.PI / 2; rimM.position.y = -.03; this.base.add(disc, rimM);
    this.wire = false; this.half = 0; this.t = 0; this.saved = {};
  }
  backdrop() { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#2c4352'); g.addColorStop(.55, '#45606f'); g.addColorStop(1, '#22333e'); x.fillStyle = g; x.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  /** thumb - миниатюра: берёт вторую половину мест в ядре, чтобы не задеть открытую модель */
  build(key, thumb) {
    const A = this.A, g = new THREE.Group(), upd = []; let box;
    const slot = STAGE_MECH + (thumb ? 32 - this.half : (this.half = 32 - this.half)), I = new THREE.Matrix4(); let nm = 0;
    // подвижные узлы получают места в ядре WASM и возвращают готовые матрицы
    const mechs = (S, k, parent, get) => { for (const n of mechNodes(S, k)) { const i = slot + nm++, h = new THREE.Group(); putMech(i, I.elements, n, .1); if (k === 'cart') MEM.mech[i * DIM.MF + 25] = 2.2; h.matrixAutoUpdate = false; for (const p of prims(n)) { const q = new THREE.Mesh(p.geometry, p.material); q.castShadow = p.castShadow; q.receiveShadow = p.receiveShadow; h.add(q); } parent.add(h); get?.(i); upd.push(() => { h.matrix.fromArray(MEM.mechM, i * 16); h.matrixWorldNeedsUpdate = true; }); } };
    if (key === 'worker') {
      const cfg = [[ACT.walk, TOOL.lantern, 1, 6], [ACT.chop, TOOL.pick, 0, 1], [ACT.carry, TOOL.crate, 2, 3]], iM = new Float32Array(48), iA = new Float32Array(12), iB = new Float32Array(12), m = makePeopleMesh(A, iM, iA, iB, 3); g.add(m);
      cfg.forEach(([, tl, v, c], i) => { I.makeTranslation((i - 1) * 1.35, 0, i === 1 ? .35 : 0).toArray(iM, i * 16); iB.set([v, tl, i * .37, c], i * 4); });
      upd.push((t) => { cfg.forEach(([a], i) => iA.set([t * (a === ACT.chop ? 3.2 : 4.2) + i, a, 0, 1], i * 4)); m.userData.touch(3); }); box = new THREE.Box3(new THREE.Vector3(-1.9, 0, -.6), new THREE.Vector3(1.9, 2.15, .9));
    } else if (key === 'robot') {
      const R = rig(A), m = R.make(new Float32Array([STAGE_ROBOT])), a = DIM.PEOPLE + STAGE_ROBOT, o = a * DIM.AF; g.add(m); MEM.agents[o + F.seed] = .3;
      upd.push((t, dt) => { const c = t % 16, w = c < 6; MEM.agents[o + F.pn] = +w; MEM.agents[o + F.working] = +(c > 9); W.robot_pose(STAGE_ROBOT, a, dt, w ? dt * 1.6 : 0, 0, 0, 0, 0); R.tex.needsUpdate = true; }); box = new THREE.Box3(new THREE.Vector3(-2.7, 0, -2.4), new THREE.Vector3(2.7, 5.1, 1.4));
    } else if (key === 'walker') {
      const m = mammothMesh(A, 1), at = []; g.add(m); mechs(A.walker, 'walker', g, (i) => at.push(i)); const go = (t) => { const c = t % 18; return c < 12 ? 1 : 0; }; let s = 0, v = 1;
      upd.unshift((t, dt) => { v += (go(t) - v) * Math.min(1, dt * 1.6); s += dt * 1.2 * v; W.mammoth(1, s, t, 0); m.userData.touch(); at.forEach((i, k) => { MEM.mech.set(m.userData.body, i * DIM.MF); MEM.mech[i * DIM.MF + 25] = (k ? -1.55 : .8) * (.25 + v); }); }); box = new THREE.Box3(new THREE.Vector3(-3.4, 0, -6.6), new THREE.Vector3(3.4, 15.2, 9));
    } else {
      const S = A[key], o = new THREE.Group(); g.add(o); for (const p of prims(staticPart(S, key))) { const q = new THREE.Mesh(p.geometry, p.material); q.castShadow = p.castShadow; q.receiveShadow = p.receiveShadow; if (p.material.transparent) q.renderOrder = 3; o.add(q); } mechs(S, key, o); box = new THREE.Box3().setFromObject(S); if (key === 'airship') { o.position.y = 2.5; box.translate(new THREE.Vector3(0, 2.5, 0)); }
    }
    if (nm) upd.splice(key === 'walker' ? 1 : 0, 0, (t, dt) => W.mech(slot, nm, t, dt, .14));
    g.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    const off = key === 'airship' ? 2.5 : 0, mk = key === 'robot' || key === 'walker' ? [] : marks(A[key], key, /^(smoke|steam|fire|light)/).map((m) => ({ ...m, p: m.p.clone().setY(m.p.y + off) })), kind = { generator: 'big', greenhouse: 'puff', tent: 'puff', airship: 'puff' };
    const sm = mk.filter((m) => /^(smoke|steam)/.test(m.n)).map((m) => ({ p: m.p, kind: m.n.startsWith('steam') ? 'steam' : kind[key] || 'coal', rise: m.n.startsWith('steam') ? 3 : key === 'generator' ? 13 : 5 })); if (sm.length) g.add(makeSmoke(sm, { calm: true }));
    const lt = mk.filter((m) => m.n.startsWith('light') && key !== 'greenhouse').map((m) => ({ x: m.p.x, y: m.p.y, z: m.p.z, s: .7 })); if (lt.length) g.add(makeHalos(lt));
    if (key === 'generator') { g.add(makeFire({ p: new THREE.Vector3(0, 20.9, 0), r: 3.6, flames: 150, embers: 160, h: 13, scale: 2.9, gain: .15, calm: true })); const l = new THREE.PointLight('#ff7a2c', 110, 40, 1.6); l.position.set(0, 28, 0); g.add(l); }
    return { g, upd, box };
  }
  show(key) {
    if (this.cur) { this.scene.remove(this.cur.g); }
    this.key_ = key; const c = this.cur = this.build(key); this.scene.add(c.g); this.fit(c.box); this.setWire(this.wire);
  }
  fit(box) {
    const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), r = s.length() / 2, R = Math.max(Math.hypot(s.x, s.z) / 2 * 1.08, 1);
    this.base.scale.set(R, Math.max(1, R * .5), R); this.ctl.target.copy(c); const vf = Math.min(1, this.cam.aspect * (this.fitK || 1), this.fitK ? this.vK || 1 : 1), d = r / Math.sin(this.cam.fov * Math.PI / 360) / vf * .97;
    this.cam.position.set(c.x + d * .5, c.y + d * .27, c.z + d * .82); this.cam.near = d / 100; this.cam.far = d * 12; this.cam.updateProjectionMatrix(); this.ctl.minDistance = r * .28; this.ctl.maxDistance = d * 1.7;
    this.key.position.set(c.x - r * 1.5, c.y + r * 2.1, c.z + r * 1.6); this.key.target.position.copy(c); this.rim.position.set(r * 1.4, r, -r * 1.9); const q = this.key.shadow.camera; q.left = q.bottom = -r * 1.3; q.right = q.top = r * 1.3; q.near = .1; q.far = r * 6; q.updateProjectionMatrix(); this.ctl.update();
  }
  setWire(on) {
    this.wire = on; if (!this.cur) return;
    if (this.cur.w) { this.cur.w.forEach((w) => w.parent.remove(w)); this.cur.w = null; }
    if (on) { const add = []; this.cur.g.traverse((o) => { if (o.isMesh && !(o.material.isShaderMaterial)) add.push(o); }); const mt = new THREE.MeshBasicMaterial({ color: '#ffd08a', wireframe: true, transparent: true, opacity: .42, depthTest: true, polygonOffset: true, polygonOffsetFactor: -1 });
      this.cur.w = add.map((o) => {
        let w; if (o.isInstancedMesh || o.geometry.isInstancedBufferGeometry) { const m2 = o.material.clone(); m2.onBeforeCompile = o.material.onBeforeCompile; const k = 'wire' + o.material.customProgramCacheKey(); m2.customProgramCacheKey = () => k; m2.wireframe = true; m2.map = m2.normalMap = m2.aoMap = m2.roughnessMap = m2.metalnessMap = null; m2.emissive = new THREE.Color('#ffb860'); m2.emissiveIntensity = .8; if (o.isInstancedMesh) { w = new THREE.InstancedMesh(o.geometry, m2, 1); w.instanceMatrix = o.instanceMatrix; w.count = o.count; } else w = new THREE.Mesh(o.geometry, m2); o.parent.add(w); } else { w = new THREE.Mesh(o.geometry, mt); o.add(w); }
        w.frustumCulled = false; w.renderOrder = 9; return w;
      }); }
  }
  // подмена общих uniform-ов на студийные значения на время рендера
  enter() { const S = this.saved; for (const k of ['uNight', 'uCover', 'uWindN', 'uStorm', 'uPlume', 'uMelt', 'uForce']) { S[k] = U[k].value; U[k].value = { uNight: .45, uCover: 0, uWindN: .14 }[k] ?? 0; } S.w = U.uWind.value.clone(); U.uWind.value.set(1.2, .4); S.l = U.uSmokeLit.value.clone(); U.uSmokeLit.value.set(.75, .8, .86); tickMaterials(); }
  leave() { const S = this.saved; for (const k of ['uNight', 'uCover', 'uWindN', 'uStorm', 'uPlume', 'uMelt', 'uForce']) U[k].value = S[k]; U.uWind.value.copy(S.w); U.uSmokeLit.value.copy(S.l); tickMaterials(); }
  update(dt) { this.t += dt; this.cur?.upd.forEach((f) => f(this.t, dt)); this.ctl.update(); }
}

export function buildPlan(svg, city, topR, onPick, hint) {
  const el = (n, a, p = svg) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); p.appendChild(e); return e; };
  let d = ''; for (let i = 0; i <= 120; i++) { const a = i / 120 * 6.2832, r = topR(a); d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(-Math.sin(a) * r).toFixed(1)}`; }
  el('path', { d: d + 'Z', fill: '#2f4654', stroke: '#9cc3d6', 'stroke-width': 1.6, 'stroke-linejoin': 'bevel' });
  for (const r of RINGS) el('circle', { r, fill: 'none', stroke: '#4d6775', 'stroke-width': 1.7 });
  for (const [a, r] of Object.entries(RAYS)) { const q = polar(+a, r); el('path', { d: `M0 0L${q.x} ${q.z}`, stroke: '#4d6775', 'stroke-width': 1.7 }); }
  el('path', { d: `M0 -12V-45M${polar(135, 41.4).x} ${polar(135, 41.4).z}L${polar(135, 50).x} ${polar(135, 50).z}`, stroke: '#c79c55', 'stroke-width': 1.8, 'stroke-dasharray': '.7 .7' });
  const label = (k) => CATALOG.find((c) => c.key === k).title, items = [];
  const hook = (e, key) => { e.classList.add('b'); e.dataset.k = key; e.setAttribute('role', 'button'); e.setAttribute('aria-label', label(key)); e.addEventListener('click', () => onPick(key)); e.addEventListener('pointerenter', () => hint.textContent = label(key)); e.addEventListener('pointerleave', () => hint.textContent = 'Нажмите на здание или движущуюся точку'); items.push(e); };
  // паропроводы: медные нитки вдоль лучей, петли и вентили отдельно
  for (const [k, col, w] of [['pipe', '#b8714a', 1.1], ['pipeloop', '#e09a6a', 1.5], ['pipevalve', '#d8604a', 1.7]]) for (const o of city.by[k]) { const q = o.p.clone().setLength(1), h = k === 'pipevalve' ? .5 : 2.8, d = new THREE.Vector3(Math.sin(o.ry), 0, Math.cos(o.ry)).multiplyScalar(h); hook(el('path', { d: `M${(o.p.x - d.x).toFixed(1)} ${(o.p.z - d.z).toFixed(1)}L${(o.p.x + d.x).toFixed(1)} ${(o.p.z + d.z).toFixed(1)}`, stroke: col, 'stroke-width': w, 'stroke-linecap': 'round' }), k); }
  for (const k of ['tree_a', 'tree_b']) for (const t of city.by[k]) if (Math.hypot(t.p.x, t.p.z) < 60) hook(el('circle', { cx: t.p.x, cy: t.p.z, r: .85, fill: '#5d7a72' }), k);
  for (const t of city.by.ice) if (Math.hypot(t.p.x, t.p.z) < 61) hook(el('path', { d: `M${t.p.x - 1.3} ${t.p.z + 1}l1.3 -2.6l1.3 2.6z`, fill: '#9cc3d6' }), 'ice');
  for (const [key, l] of Object.entries(city.by)) { if (!COL[key]) continue; for (const q of l) { const far = Math.hypot(q.p.x, q.p.z), o = far > 67 ? { ...q, p: q.p.clone().multiplyScalar(69 / far), s: q.s * .62 } : q, r = footOf(key) * .82 * o.s, deg = -o.ry * 180 / Math.PI, tr = `translate(${o.p.x} ${o.p.z}) rotate(${deg})`; let e; if (key === 'generator') e = el('circle', { r: 8.6, fill: COL[key] }); else if (['tent', 'canteen', 'heathub', 'beacon', 'gasholder', 'windmill', 'clock', 'thumper'].includes(key)) e = el('polygon', { points: [...Array(8)].map((_, i) => `${(Math.cos(i * .785 + .39) * r).toFixed(2)},${(Math.sin(i * .785 + .39) * r).toFixed(2)}`).join(' '), transform: tr, fill: COL[key] }); else { const w = r * (WIDE.has(key) ? 1.75 : 1.4), h = r * (WIDE.has(key) ? 1.25 : 1.65); e = el('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: .4, transform: tr, fill: COL[key] }); } hook(e, key); } }
  for (const l of city.by.lamp) hook(el('circle', { cx: l.p.x, cy: l.p.z, r: .75, fill: '#ffd58a' }), 'lamp');
  const ppl = el('path', { fill: 'none', stroke: '#eef4f6', 'stroke-width': 1.15, 'stroke-linecap': 'round' }); hook(ppl, 'worker'); ppl.style.stroke = '#eef4f6'; ppl.style.fill = 'none';
  const rb = [...Array(8)].map(() => { const e = el('circle', { r: 1.75, fill: '#ff8d3e', stroke: '#17242d', 'stroke-width': .5 }); hook(e, 'robot'); return e; });
  const ct = el('rect', { width: 2, height: 5.4, x: -1, fill: '#e7c27c' }), c3 = el('circle', { r: 1.3, fill: '#e7c27c' }); hook(ct, 'cart'); hook(c3, 'cart'); const sl = [...Array(7)].map(() => { const e = el('rect', { width: 1.5, height: 1.5, fill: '#b98a5c' }); hook(e, 'sled'); return e; });
  const air = el('path', { d: 'M0 -5C2.6 -3 2.6 3 0 5.5C-2.6 3 -2.6 -3 0 -5Z', fill: '#d9ccae', stroke: '#17242d', 'stroke-width': .5 }); hook(air, 'airship');
  const mam = el('path', { d: 'M-1.6 -3.4L-1.1 -5.4L-.6 -3.6H.6L1.1 -5.4L1.6 -3.4L2.4 0L1.8 3.6H-1.8L-2.4 0Z', fill: '#ff8d3e', stroke: '#17242d', 'stroke-width': .5 }); hook(mam, 'walker');
  return {
    select(k) { items.forEach((e) => e.classList.toggle('on', e.dataset.k === k)); },
    live(people, robots, ship, walker, carts) {
      const f = (x) => x.toFixed(1); ppl.setAttribute('d', people.list.filter((w) => w.get('vis')).map((w) => `M${f(w.get('x'))} ${f(w.get('z'))}h.01`).join('')); robots.list.forEach((w, i) => { rb[i].setAttribute('cx', f(w.get('x'))); rb[i].setAttribute('cy', f(w.get('z'))); });
      sl.forEach((e, i) => { e.setAttribute('x', f(MEM.sledM[i * 16 + 12] - .75)); e.setAttribute('y', f(MEM.sledM[i * 16 + 14] - .75)); }); ct.setAttribute('y', f(carts[0].p.z - 4.2)); c3.setAttribute('cx', f(carts[2].p.x)); c3.setAttribute('cy', f(carts[2].p.z));
      air.setAttribute('transform', `translate(${f(ship.position.x)} ${f(ship.position.z)}) rotate(${f(180 - ship.rotation.y * 180 / Math.PI)})`); mam.setAttribute('transform', `translate(${f(walker.p.x)} ${f(walker.p.z)}) rotate(${f(-walker.s / walker.R * 180 / Math.PI)})`);
    },
  };
}
