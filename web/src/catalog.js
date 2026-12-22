// Вкладка «Карта объектов»: план города и осмотр любого объекта со всех сторон
import * as THREE from 'three';
import { U } from './env.js';
import { CATALOG, RINGS, PLACES, polar, prims, marks, isMech, makeMech, footOf, tickMaterials } from './city.js';
import { Sprut, makePeopleMesh, ACT, TOOL } from './agents.js';
import { makeSmoke, makeFire, makeHalos } from './fx.js';

const NS = 'http://www.w3.org/2000/svg';
const COL = { generator: '#e8a04e', workshop: '#c79c55', mine: '#c79c55', sawmill: '#c79c55', beacon: '#c79c55', heathub: '#c9764a', greenhouse: '#8fb56a', canteen: '#cf7f55', bunkhouse: '#93a9b5', tent: '#b3a486', crates: '#7d8d95' };

export class Stage {
  constructor(A, envTex, wrapControls) {
    this.A = A; const s = this.scene = new THREE.Scene(); s.environment = envTex; s.environmentIntensity = .55; s.background = this.backdrop();
    this.cam = new THREE.PerspectiveCamera(34, 1, .1, 400); this.ctl = wrapControls(this.cam); Object.assign(this.ctl, { enableDamping: true, dampingFactor: .07, autoRotate: true, autoRotateSpeed: .9, maxPolarAngle: 1.68, enablePan: true, enabled: false });
    s.add(new THREE.HemisphereLight('#a9c6de', '#3a3532', .9));
    const key = this.key = new THREE.DirectionalLight('#ffe2bd', 2.7); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0005; key.shadow.normalBias = .03; key.shadow.radius = 4; s.add(key, key.target);
    const rim = this.rim = new THREE.DirectionalLight('#7fb2e6', 1.9); s.add(rim);
    this.base = new THREE.Group(); s.add(this.base);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.04, .06, 72), new THREE.MeshStandardMaterial({ color: '#74868f', roughness: .8 })); disc.position.y = -.032; disc.receiveShadow = true; const rimM = new THREE.Mesh(new THREE.TorusGeometry(1.03, .014, 8, 96), new THREE.MeshStandardMaterial({ color: '#b08a4a', metalness: .9, roughness: .35 })); rimM.rotation.x = Math.PI / 2; rimM.position.y = -.03; this.base.add(disc, rimM);
    this.wire = false; this.t = 0; this.saved = {};
  }
  backdrop() { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#2c4352'); g.addColorStop(.55, '#45606f'); g.addColorStop(1, '#22333e'); x.fillStyle = g; x.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  build(key) {
    const A = this.A, g = new THREE.Group(), upd = []; let box;
    if (key === 'worker') {
      const m = makePeopleMesh(A, 3), { iA, iB, iC, im } = m.userData; g.add(m); const c = ['#4d6480', '#7d5a42', '#59664c'], mt = new THREE.Matrix4();
      const cfg = [[ACT.walk, TOOL.lantern, 1], [ACT.chop, TOOL.pick, 0], [ACT.carry, TOOL.crate, 2]];
      cfg.forEach(([a, tl, v], i) => { im.setMatrixAt(i, mt.makeTranslation((i - 1) * 1.35, 0, i === 1 ? .35 : 0)); const q = new THREE.Color(c[i]).multiplyScalar(1.4); iC.setXYZ(i, q.r, q.g, q.b); iB.setXYZW(i, v, tl, i * .37, 0); });
      upd.push((t) => { cfg.forEach(([a], i) => iA.setXYZW(i, t * (a === ACT.chop ? 3.2 : 4.2) + i, a, 0, 1)); iA.needsUpdate = true; }); box = new THREE.Box3(new THREE.Vector3(-1.9, 0, -.6), new THREE.Vector3(1.9, 2.15, .9));
    } else if (key === 'robot') {
      const r = new Sprut(A.robot, .3); g.add(r.obj); upd.push((t, dt) => { const c = t % 16, w = c < 6; r.pose(dt, w ? dt * 1.6 : 0, w, c > 9); }); box = new THREE.Box3(new THREE.Vector3(-2.7, 0, -2.4), new THREE.Vector3(2.7, 5.1, 1.4));
    } else {
      const o = A[key].clone(); g.add(o); o.traverse((n) => { if (isMech(n)) { const f = makeMech(n, .1); upd.push((t, dt) => f(t, dt, { roll: 2.2 })); } }); box = new THREE.Box3().setFromObject(o); if (key === 'airship') { o.position.y = 2.5; box.translate(new THREE.Vector3(0, 2.5, 0)); }
    }
    g.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    const off = key === 'airship' ? 2.5 : 0, mk = key === 'robot' ? [] : marks(A[key], key, /^(smoke|steam|fire|light)/).map((m) => ({ ...m, p: m.p.clone().setY(m.p.y + off) })), kind = { generator: 'big', greenhouse: 'puff', tent: 'puff', airship: 'puff' };
    const sm = mk.filter((m) => /^(smoke|steam)/.test(m.n)).map((m) => ({ p: m.p, kind: m.n.startsWith('steam') ? 'steam' : kind[key] || 'coal', rise: m.n.startsWith('steam') ? 3 : key === 'generator' ? 13 : 5 })); if (sm.length) g.add(makeSmoke(sm, { calm: true }));
    const lt = mk.filter((m) => m.n.startsWith('light') && key !== 'greenhouse').map((m) => ({ x: m.p.x, y: m.p.y, z: m.p.z, s: .7 })); if (lt.length) g.add(makeHalos(lt));
    if (key === 'generator') { g.add(makeFire({ p: new THREE.Vector3(0, 20.9, 0), r: 3.6, flames: 150, embers: 160, h: 13, scale: 2.9, gain: .15, calm: true })); const l = new THREE.PointLight('#ff7a2c', 110, 40, 1.6); l.position.set(0, 28, 0); g.add(l); }
    return { g, upd, box };
  }
  show(key) {
    if (this.cur) { this.scene.remove(this.cur.g); this.cur.g.traverse((o) => o.isSkinnedMesh && 0); }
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
      this.cur.w = add.map((o) => { let w; if (o.isSkinnedMesh) { w = new THREE.SkinnedMesh(o.geometry, mt); w.bind(o.skeleton, o.bindMatrix); } else if (o.isInstancedMesh) { const m2 = o.material.clone(); m2.onBeforeCompile = o.material.onBeforeCompile; m2.customProgramCacheKey = o.material.customProgramCacheKey; m2.wireframe = true; m2.map = m2.normalMap = m2.aoMap = m2.roughnessMap = m2.metalnessMap = null; m2.customProgramCacheKey = () => 'wire-p'; m2.emissive = new THREE.Color('#ffb860'); m2.emissiveIntensity = .8; w = new THREE.InstancedMesh(o.geometry, m2, o.count); w.instanceMatrix = o.instanceMatrix; } else w = new THREE.Mesh(o.geometry, mt); w.frustumCulled = false; w.renderOrder = 9; if (o.isInstancedMesh || o.isSkinnedMesh) o.parent.add(w); else o.add(w); return w; }); }
  }
  // подмена общих uniform-ов на студийные значения на время рендера
  enter() { const S = this.saved; for (const k of ['uNight', 'uCover', 'uWindN', 'uStorm', 'uPlume']) { S[k] = U[k].value; U[k].value = { uNight: .45, uCover: 0, uWindN: .14 }[k] ?? 0; } S.w = U.uWind.value.clone(); U.uWind.value.set(1.2, .4); S.l = U.uSmokeLit.value.clone(); U.uSmokeLit.value.set(.75, .8, .86); tickMaterials(); }
  leave() { const S = this.saved; for (const k of ['uNight', 'uCover', 'uWindN', 'uStorm', 'uPlume']) U[k].value = S[k]; U.uWind.value.copy(S.w); U.uSmokeLit.value.copy(S.l); tickMaterials(); }
  update(dt) { this.t += dt; this.cur?.upd.forEach((f) => f(this.t, dt)); this.ctl.update(); }
}

export function buildPlan(svg, city, topR, onPick, hint) {
  const el = (n, a, p = svg) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); p.appendChild(e); return e; };
  let d = ''; for (let i = 0; i <= 120; i++) { const a = i / 120 * 6.2832, r = topR(a); d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(-Math.sin(a) * r).toFixed(1)}`; }
  el('path', { d: d + 'Z', fill: '#2f4654', stroke: '#9cc3d6', 'stroke-width': 1.6, 'stroke-linejoin': 'bevel' });
  for (const r of RINGS) el('circle', { r, fill: 'none', stroke: '#4d6775', 'stroke-width': 1.7 });
  for (let k = 0; k < 8; k++) if (k !== 2) { const q = polar(k * 45, k === 0 || k === 7 ? 50 : 38); el('path', { d: `M0 0L${q.x} ${q.z}`, stroke: '#4d6775', 'stroke-width': 1.4 }); }
  el('path', { d: 'M0 -12V-45', stroke: '#c79c55', 'stroke-width': 1.8, 'stroke-dasharray': '.7 .7' });
  const label = (k) => CATALOG.find((c) => c.key === k).title, items = [];
  const hook = (e, key) => { e.classList.add('b'); e.dataset.k = key; e.setAttribute('role', 'button'); e.setAttribute('aria-label', label(key)); e.addEventListener('click', () => onPick(key)); e.addEventListener('pointerenter', () => hint.textContent = label(key)); e.addEventListener('pointerleave', () => hint.textContent = 'Нажмите на здание или движущуюся точку'); items.push(e); };
  for (const k of ['tree_a', 'tree_b']) for (const t of city.by[k]) if (Math.hypot(t.p.x, t.p.z) < 60) hook(el('circle', { cx: t.p.x, cy: t.p.z, r: .85, fill: '#5d7a72' }), k);
  for (const t of city.by.ice) if (Math.hypot(t.p.x, t.p.z) < 61) hook(el('path', { d: `M${t.p.x - 1.3} ${t.p.z + 1}l1.3 -2.6l1.3 2.6z`, fill: '#9cc3d6' }), 'ice');
  for (const [key, l] of Object.entries(city.by)) { if (!COL[key]) continue; for (const o of l) { const r = footOf(key) * .82 * o.s, deg = -o.ry * 180 / Math.PI, tr = `translate(${o.p.x} ${o.p.z}) rotate(${deg})`; let e; if (key === 'generator') e = el('circle', { r: 8.6, fill: COL[key] }); else if (['tent', 'canteen', 'heathub', 'beacon'].includes(key)) e = el('polygon', { points: [...Array(8)].map((_, i) => `${(Math.cos(i * .785 + .39) * r).toFixed(2)},${(Math.sin(i * .785 + .39) * r).toFixed(2)}`).join(' '), transform: tr, fill: COL[key] }); else { const w = r * (key === 'workshop' || key === 'sawmill' ? 1.75 : 1.4), h = r * (key === 'workshop' || key === 'sawmill' ? 1.25 : 1.65); e = el('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: .4, transform: tr, fill: COL[key] }); } hook(e, key); } }
  for (const l of city.by.lamp) hook(el('circle', { cx: l.p.x, cy: l.p.z, r: .75, fill: '#ffd58a' }), 'lamp');
  const ppl = el('path', { fill: 'none', stroke: '#eef4f6', 'stroke-width': 1.15, 'stroke-linecap': 'round' }); hook(ppl, 'worker'); ppl.style.stroke = '#eef4f6'; ppl.style.fill = 'none';
  const rb = [...Array(7)].map(() => { const e = el('circle', { r: 1.75, fill: '#ff8d3e', stroke: '#17242d', 'stroke-width': .5 }); hook(e, 'robot'); return e; });
  const ct = el('rect', { width: 2, height: 5.4, x: -1, fill: '#e7c27c' }); hook(ct, 'cart'); const sl = [...Array(7)].map(() => { const e = el('rect', { width: 1.5, height: 1.5, fill: '#b98a5c' }); hook(e, 'sled'); return e; });
  const air = el('path', { d: 'M0 -5C2.6 -3 2.6 3 0 5.5C-2.6 3 -2.6 -3 0 -5Z', fill: '#d9ccae', stroke: '#17242d', 'stroke-width': .5 }); hook(air, 'airship');
  return {
    select(k) { items.forEach((e) => e.classList.toggle('on', e.dataset.k === k)); },
    live(people, robots, ship) {
      ppl.setAttribute('d', people.list.filter((w) => w.vis).map((w) => `M${w.p.x.toFixed(1)} ${w.p.z.toFixed(1)}h.01`).join('')); robots.list.forEach((o, i) => { rb[i].setAttribute('cx', o.w.p.x.toFixed(2)); rb[i].setAttribute('cy', o.w.p.z.toFixed(2)); }); people.sm.forEach((s, i) => { sl[i].setAttribute('x', (s.p.x - .75).toFixed(2)); sl[i].setAttribute('y', (s.p.z - .75).toFixed(2)); });
      ct.setAttribute('y', city.carts[0].h.position.z - 4.2); air.setAttribute('transform', `translate(${ship.position.x.toFixed(1)} ${ship.position.z.toFixed(1)}) rotate(${(180 - ship.rotation.y * 180 / Math.PI).toFixed(1)})`);
    },
  };
}
