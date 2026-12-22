import '@fontsource/oranienbaum/cyrillic-400.css'; import '@fontsource/oranienbaum/latin-400.css'; import '@fontsource/cuprum/cyrillic-400.css'; import '@fontsource/cuprum/latin-400.css';
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { U, Environment, WEATHER, isSunk } from './env.js';
import { buildTerrain, surfaceY } from './terrain.js';
import { CATALOG, loadAssets, buildCity, buildMask, tickMaterials, prims, marks, polar, buildMech, mechSolids, setMechBase, staticPart, touchMech, lightShadow } from './city.js';
import { buildGraph, People, Robots, Mammoth } from './agents.js';
import { W, M as MEM, mechCount } from './sim.js';
import { Post } from './post.js';
import { Pace } from './pace.js';
import { Rts, TILT } from './rts.js';
import { Solid } from './solid.js';
import { makeTilt } from './tilt.js';
import { makeSmoke, makeFire, makeSparks, makeSnow, makeDrift, makeHalos, makeBeam } from './fx.js';
import { Stage, buildPlan } from './catalog.js';
import { makeDial } from './dial.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s), Q = new URLSearchParams(location.search);
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .5, 900); camera.position.set(31, 36, 60);
const controls = new OrbitControls(camera, canvas); Object.assign(controls, { enableDamping: true, dampingFactor: .06, minDistance: 7, maxDistance: 125, autoRotate: true, autoRotateSpeed: .28, zoomSpeed: .8 }); controls.target.set(0, 7.5, 0);

const post = new Post(renderer, 4), pace = new Pace(Q);

let tab = 'city', stage, plan, focus = null, sound = new Sound(), cycle = false;
const state = { weather: 'snow', wind: 0, night: 0 };

async function boot() {
  const A = await loadAssets(renderer, (p) => { $('.load i').style.width = `${p * 100}%`; });
  const env = new Environment(scene, renderer);
  const city = buildCity(A), mask = buildMask(city), ter = buildTerrain(mask); scene.add(ter.group, city.group);
  const G = buildGraph(), people = new People(A, G), robots = new Robots(A, G); scene.add(people.group, robots.group); const walker = new Mammoth(A, city.railFree); scene.add(walker.group);

  // дирижабль
  const ship = new THREE.Group(), shipMech = new THREE.Group(), shipI = buildMech(shipMech, A.airship, 'airship', [new THREE.Matrix4()]); for (const m of prims(staticPart(A.airship, 'airship'))) { const q = lightShadow(new THREE.Mesh(m.geometry, m.material)); q.castShadow = m.castShadow; q.receiveShadow = m.receiveShadow; ship.add(q); }
  const beam = makeBeam(52, .35, 7.5); beam.position.set(0, .1, 3.2); beam.rotation.x = 1.12; ship.add(beam); scene.add(ship, shipMech);
  const shipSolids = [{ src: 2, from: 1, n: 1, geos: prims(staticPart(A.airship, 'airship')).map((m) => m.geometry), rule: 2 }, ...mechSolids(A.airship, 'airship', shipI, 1)];
  const shipSmoke = marks(A.airship, 'airship', /^smoke/)[0].p;
  // лучи маяков и прожектор по земле
  const beamL = new THREE.Matrix4().makeRotationX(.2).setPosition(0, 1.4, .5), headM = new THREE.Matrix4(), beams = city.beams.map((i) => { const b = makeBeam(58, .7, 6.5); b.matrixAutoUpdate = false; scene.add(b); return { i, b }; });
  // хобот «Мамонта» светит под ноги
  const trunk = makeBeam(6.5, .4, 2.3), trunkL = new THREE.Matrix4().makeRotationX(1.35).setPosition(0, 3.4, 6.2); trunk.matrixAutoUpdate = false; scene.add(trunk);
  const spot = new THREE.SpotLight('#ffe0ae', 0, 120, .17, .6, 1.2); scene.add(spot, spot.target);

  // эффекты
  const v = new THREE.Vector3(), gen = marks(A.generator, 'generator', /^fire/)[0].p;
  for (let i = 0; i < 44; i++) { ter.wallPoint(i / 44 * Math.PI * 2, 1, v); city.smoke.push({ p: v.clone().multiplyScalar(1.02).setY(v.y + .6), kind: 'plume' }); }
  const smoke = makeSmoke(city.smoke); scene.add(smoke);
  const dyn = []; robots.list.forEach(() => { dyn.push({ p: new THREE.Vector3(), kind: 'puff', n: 7 }, { p: new THREE.Vector3(), kind: 'puff', n: 7 }); }); dyn.push({ p: new THREE.Vector3(), kind: 'puff', n: 12, size: [.25, 1.7], life: 3 }, { p: new THREE.Vector3(), kind: 'coal', n: 16, size: [.4, 2.6] }, { p: new THREE.Vector3(), kind: 'coal', n: 16, size: [.4, 2.6] }, { p: new THREE.Vector3(), kind: 'steam' }); const dynSmoke = makeSmoke(dyn, { dynamic: true }); scene.add(dynSmoke);
  scene.add(makeFire({ p: gen, r: 3.7, flames: 150, embers: 340, h: 14, scale: 2.9, gain: .15 }));
  for (const o of city.by.canteen) { const f = polar(0, 0).set(-3.6, .1, 4.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), o.ry).add(o.p); scene.add(makeFire({ p: f, r: .4, flames: 26, embers: 14, h: 1.3, scale: .42 })); }
  const sparks = makeSparks(robots.list.length + city.sparks.length); scene.add(sparks); city.sparks.forEach((p, i) => sparks.pts[robots.list.length + i].set(p.x, p.y, p.z, 1));
  const snow = makeSnow(), drift = makeDrift(); scene.add(snow, drift);
  scene.add(makeHalos(city.lights.filter((l) => l.s > 0)));
  const rh = makeHalos(robots.list.flatMap(() => [{ x: 0, y: 0, z: 0, s: .8 }, { x: 0, y: 0, z: 0, s: .6 }, { x: 0, y: 0, z: 0, s: .6 }]).concat({ x: 0, y: 0, z: 0, s: 1.3 })); rh.at.setUsage(THREE.DynamicDrawUsage); scene.add(rh);

  // тени от топки рисуем один раз: генератор и жители в них не участвуют
  const bakeFire = () => { const off = []; const kill = (o) => o.traverse((m) => { if (m.isMesh && m.castShadow) { m.castShadow = false; off.push(m); } }); city.group.traverse((m) => { if (m.userData.gen) kill(m); }); kill(people.group); kill(robots.group); kill(ship); kill(shipMech); kill(walker.group); env.fire.shadow.needsUpdate = true; renderer.render(scene, camera); off.forEach((m) => { m.castShadow = true; }); };

  // интерфейс
  const apply = () => { env.target.weather = state.weather; env.target.wind = state.wind; env.target.night = state.night; document.body.classList.toggle('night', !!state.night); const t = -29 + WEATHER[state.weather].t - state.night * 9 - state.wind * 5; $('#temp').innerHTML = `Снаружи <b>${String(t).replace('-', '−')} °C</b>`; };
  const dial = makeDial($('#dial'), (g, val) => { state[g] = val; if (g === 'night' && cycle) press('#b-cycle', cycle = false); apply(); });
  if (WEATHER[Q.get('weather')]) state.weather = Q.get('weather'); if (Q.get('wind')) state.wind = Math.min(2, +Q.get('wind') | 0); if (Q.get('night')) state.night = 1;
  const sync = () => { for (const k in state) dial.set(k, state[k]); apply(); }; sync();
  // те же режимы с клавиатуры: 1-3 погода, 4-6 ветер, N ночь
  const HOT = { Digit1: ['weather', 'clear'], Digit2: ['weather', 'snow'], Digit3: ['weather', 'storm'], Digit4: ['wind', 0], Digit5: ['wind', 1], Digit6: ['wind', 2] };
  const weather = (code) => { if (code === 'KeyN') { state.night = 1 - state.night; if (cycle) press('#b-cycle', cycle = false); } else if (HOT[code]) state[HOT[code][0]] = HOT[code][1]; else return; sync(); };
  const press = (s, on) => $(s).setAttribute('aria-pressed', on);
  $('#b-orbit').onclick = () => press('#b-orbit', controls.autoRotate = !controls.autoRotate); $('#b-cycle').onclick = () => { press('#b-cycle', cycle = !cycle); cyT = 1e3; }; $('#fps').onclick = (e) => { const b = e.target.closest('button'); if (b) { pace.set(+b.dataset.fps); fpsUi(); } }; $('#b-sound').onclick = () => { sound.toggle(!sound.live); press('#b-sound', sound.on); }; press('#b-sound', sound.on); sound.arm($('#b-sound'));
  const fpsUi = () => $('#fps').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', +b.dataset.fps === pace.fps)); fpsUi();
  let cyT = 0; if (Q.has('still') || matchMedia('(prefers-reduced-motion:reduce)').matches) { controls.autoRotate = false; press('#b-orbit', false); }
  addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (!e.repeat) weather(e.code.replace('Numpad', 'Digit')); });

  // каталог
  stage = new Stage(A, env.envTex, (c) => new OrbitControls(c, canvas));
  const V2 = new THREE.Vector3(); plan = buildPlan($('#plan'), city, (a) => { ter.wallPoint(a, .1, V2); return Math.hypot(V2.x, V2.z); }, (k) => inspect(k), $('#hint'));
  const list = $('#list'); for (const c of CATALOG) { const li = document.createElement('li'), b = document.createElement('button'), cv = document.createElement('canvas'); cv.width = 224; cv.height = 168; b.append(cv, c.title); b.dataset.k = c.key; b.onclick = () => inspect(c.key); li.append(b); list.append(li); }
  const nf = new Intl.NumberFormat('ru-RU');
  const inspect = (k) => {
    if (tab !== 'map') setTab('map'); const c = CATALOG.find((q) => q.key === k), s = A.stats[k]; stage.show(k); plan.select(k); list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', b.dataset.k === k));
    $('#info h2').textContent = c.title; $('#info .d').textContent = c.text; $('#i-src').innerHTML = `${nf.format(s.source_tris)} <small>тр.</small>`; $('#i-web').innerHTML = `${nf.format(s.web_tris)} <small>тр.</small>`; $('#i-kb').innerHTML = `${nf.format(s.kb)} <small>КБ</small>`;
  };
  $('#i-wire').onclick = () => { stage.setWire(!stage.wire); press('#i-wire', stage.wire); }; $('#i-spin').onclick = () => press('#i-spin', stage.ctl.autoRotate = !stage.ctl.autoRotate);
  $('#i-find').onclick = () => { const k = stage.key_; setTab('city'); flyTo(k); };
  const thumbs = async () => { if (thumbs.done) return; thumbs.done = true; await new Promise((r) => setTimeout(r, 60)); const keep = stage.key_, W = 448, H = 336; for (const c of CATALOG) { const o = stage.build(c.key, true); const cam = stage.cam, asp = cam.aspect, pos = cam.position.clone(), tg = stage.ctl.target.clone(), near = cam.near, far = cam.far, vo = cam.view && { ...cam.view }; const old = stage.cur; if (old) old.g.visible = false; stage.scene.add(o.g); cam.clearViewOffset(); cam.aspect = W / H; stage.fitK = 0; const b = [stage.base.scale.clone(), stage.ctl.minDistance, stage.ctl.maxDistance]; stage.fit(o.box); o.upd.forEach((f) => { f(2.2, .016); }); stage.enter(); renderer.setRenderTarget(null); renderer.setPixelRatio(1); const sz = renderer.getSize(new THREE.Vector2()); renderer.setSize(Math.max(W, sz.x), Math.max(H, sz.y), false); renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H); renderer.setScissorTest(true); renderer.render(stage.scene, cam); const cv = list.querySelector(`[data-k=${c.key}] canvas`), dom = renderer.domElement; cv.getContext('2d').drawImage(dom, 0, dom.height - H, W, H, 0, 0, cv.width, cv.height); renderer.setScissorTest(false); renderer.setPixelRatio(pace.dpr); renderer.setSize(sz.x, sz.y, false); stage.leave(); stage.scene.remove(o.g); if (old) old.g.visible = true; cam.aspect = asp; stage.fitK = 0; if (old) stage.fit(old.box); cam.position.copy(pos); stage.ctl.target.copy(tg); cam.near = near; cam.far = far; stage.base.scale.copy(b[0]); [, stage.ctl.minDistance, stage.ctl.maxDistance] = b; resize(); await new Promise((r) => setTimeout(r, 24)); } };
  function setTab(t) { tab = t; document.body.dataset.tab = t; $('#tab-city').setAttribute('aria-selected', t === 'city'); $('#tab-map').setAttribute('aria-selected', t === 'map'); $('#atlas').hidden = $('#info').hidden = t !== 'map'; $('#plate').hidden = true; rig.release(); controls.enabled = t === 'city'; stage.ctl.enabled = t === 'map'; resize(); if (t === 'map') { if (!stage.cur) inspect('generator'); thumbs(); } }
  $('#tab-city').onclick = () => setTab('city'); $('#tab-map').onclick = () => setTab('map');

  const LIVE = { robot: [() => robots.list[0].p, 13], worker: [() => (people.list.find((w) => w.get('vis') && w.busy) || people.list[0]).p, 8], airship: [() => ship.position, 34], cart: [() => city.carts[0].p, 11], walker: [() => walker.p, 30], sled: [() => S0.set(MEM.sledM[12], MEM.sledM[13], MEM.sledM[14]), 9] }, S0 = new THREE.Vector3();
  const FAR = { generator: 52, lamp: 9, crates: 10, heathub: 15, tent: 17, ice: 16, beacon: 30, mine: 34, cliffmine: 30, walldrill: 26, thumper: 28, foundry: 30, landship: 52, lift: 36, clock: 30, depot: 24, windmill: 26, pipe: 11, pipeloop: 17, pipevalve: 10, road: 8, grate: 7, crane: 24 }, UP = { mine: 7, beacon: 6, airship: 4, generator: 0, walker: 6.5, cliffmine: 5, thumper: 6, foundry: 6, landship: 9, clock: 8, lift: 12, depot: 5, crane: 5, gasholder: 4, windmill: 6 };
  function flyTo(k) {
    const live = LIVE[k]; let get = live?.[0]; if (k === 'worker') { const w = people.list.find((q) => q.get('vis') && q.busy) || people.list[0]; get = () => w.p; }
    const p = get ? get().clone() : k === 'generator' ? new THREE.Vector3(0, 11, 0) : (k === 'grate' ? city.by.grate.find((o) => Math.hypot(o.p.x, o.p.z) > 20) : city.by[k][0]).p, t = p.clone(); t.y += UP[k] ?? (live ? 2 : 1.6);
    const dir = k === 'generator' ? new THREE.Vector3(.5, .45, .85) : k === 'walker' ? t.clone().setY(0).normalize().multiplyScalar(-.72).applyAxisAngle(new THREE.Vector3(0, 1, 0), -.75).setY(.3) : live ? new THREE.Vector3(.6, .5, .8) : t.clone().setY(0).multiplyScalar(-1).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), .5).setY(.5);
    const a = camera.position.clone(), ta = controls.target.clone(), b = solid.perch(t.clone().addScaledVector(dir.normalize(), live?.[1] ?? FAR[k] ?? 25), t); focus = { t: 0, a, b, ta, tb: t, h: solid.arch(a, b, ta, t), get, last: p.clone() }; controls.autoRotate = false; press('#b-orbit', false);
  }
  // выбор объекта кликом в городе
  let dn = null; canvas.addEventListener('pointerdown', (e) => { dn = e.button ? null : [e.clientX, e.clientY]; });
  // камера упирается во всё твёрдое
  const solid = new Solid([...city.solids, ...walker.solids, ...shipSolids], ter.wallGeo, robots.list);
  // камера в руках игрока: движение отпускает слежение, поворот оставляет его
  const rig = new Rts(camera, controls, canvas, solid, {
    active: () => tab === 'city',
    use(how) { if (focus && (how === 'move' || focus.t < 1)) focus = null; if (controls.autoRotate) press('#b-orbit', controls.autoRotate = false); },
    key(code, on) { $(`#keys [data-k=${code}]`)?.classList.toggle('on', on); },
  });
  const tilt = makeTilt($('#tilt'), TILT, (deg, grip) => rig.tiltTo(deg, grip), () => { rig.grip = false; });
  const ray = new THREE.Raycaster(), m2 = new THREE.Vector2();
  canvas.addEventListener('pointerup', (e) => {
    if (tab !== 'city' || !dn || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 5) return; m2.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(m2, camera);
    let best = null, bd = 1e9; const near = (k, p, r, y) => { v.copy(p); v.y += y; const d = v.distanceTo(ray.ray.origin); if (ray.ray.distanceToPoint(v) < r && d < bd) { bd = d; best = k; } };
    const h = ray.intersectObjects(city.pick, false).find((q) => { const a = q.object.instanceMatrix.array, i = q.instanceId * 16; return !isSunk(a[i + 12], a[i + 14]); }); if (h) { best = h.object.userData.key; bd = h.distance; } robots.list.forEach((o) => near('robot', o.p, 2, 2.6)); people.list.forEach((o) => o.get('vis') && near('worker', o.p, .8, 1)); near('airship', ship.position, 5, 5); city.by.gasholder.forEach((o) => near('gasholder', o.p, 4.6, 4.5)); city.by.windmill.forEach((o) => isSunk(o.p.x, o.p.z) || near('windmill', o.p, 3.4 * o.s, 9.5 * o.s)); near('walker', walker.p, 4.6, 8); city.carts.forEach((c) => near('cart', c.p, 1.5, 1));
    const pl = $('#plate'); if (!best) { pl.hidden = true; return; } const c = CATALOG.find((q) => q.key === best); pl.hidden = false; pl.querySelector('h2').textContent = c.title; pl.querySelector('p').textContent = c.text; pl.querySelector('.go').onclick = () => inspect(best);
  });
  $('#plate .x').onclick = () => { $('#plate').hidden = true; };

  function resize() {
    const w = innerWidth, h = innerHeight; pace.fit(w, h); renderer.setPixelRatio(pace.dpr); renderer.setSize(w, h, false); post.setSize(Math.round(w * pace.dpr * pace.scale), Math.round(h * pace.dpr * pace.scale)); camera.aspect = w / h; camera.fov = w < h ? 56 : 40; camera.updateProjectionMatrix();
    const nar = w <= 860, ox = nar ? 0 : -Math.min(470, w * .4) * .42, bot = nar ? h * .63 - 8 - ($('.info').offsetHeight || 130) : 0, top = 112, oy = nar ? h / 2 - (top + bot) / 2 : 74; stage.cam.aspect = w / h; stage.fitK = nar ? 1 : (w - Math.min(470, w * .4)) / w * 1.05; stage.vK = nar ? Math.max(.22, (bot - top) / h * 1.12) : (h - 250) / h; stage.cam.setViewOffset(w, h, ox, oy, w, h); stage.cam.updateProjectionMatrix();
  }
  addEventListener('resize', () => { resize(); if (stage.cur) stage.fit(stage.cur.box); });
  resize();

  // ---------- цикл ----------
  let shadowT = 0, planT = 0, ramF = 0; const nR = robots.list.length, FWD = new THREE.Vector3(), LO = [0, 1, 2, 3, 4];
  const base = (I, el) => { for (const m of Object.values(I)) setMechBase(m.from, el); };
  const sim = (dt) => {
    env.update(dt); const t = U.uTime.value, wn = U.uWindN.value; tickMaterials(); city.cart(t, dt); people.update(dt); robots.update(dt, sparks.pts); walker.update(dt, t);
    if (cycle) { cyT += dt; if (cyT > 30) { cyT = 0; state.night = 1 - state.night; sync(); } }
    // дирижабль ходит кругом и рыскает на ветру
    const a = t * .034 + 1.2, R = 45 + 5 * Math.sin(t * .05); ship.position.set(Math.cos(a) * R, 40 + Math.sin(t * .4) * (1 + wn * 1.6), -Math.sin(a) * R); ship.rotation.set(Math.sin(t * .7) * (.02 + .06 * wn), Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.sin(t * .31) * .16 * wn, Math.sin(t * .9) * (.03 + .12 * wn), 'YXZ'); ship.updateMatrixWorld(true); base(shipI, ship.matrixWorld.elements);
    W.mech(0, mechCount(), t, dt, wn); touchMech();
    // дым, глаза и фонари движущихся машин
    const O = MEM.rOut; for (let k = 0; k < nR; k++) for (const j of LO) { const o = (k * 5 + j) * 4; if (j < 2) dynSmoke.setOrigin(k * 2 + j, O[o], O[o + 1], O[o + 2]); else rh.at.setXYZ(k * 3 + j - 2, O[o], O[o + 1], O[o + 2]); }
    v.copy(shipSmoke).applyMatrix4(ship.matrixWorld); dynSmoke.setOrigin(nR * 2, v.x, v.y, v.z); ['smoke_0', 'smoke_1', 'steam_0'].forEach((n, i) => { v.copy(walker.mk[n]).applyMatrix4(walker.m); dynSmoke.setOrigin(nR * 2 + 1 + i, v.x, v.y, v.z); });
    v.copy(walker.mk.light_0).applyMatrix4(walker.m); rh.at.setXYZ(nR * 3, v.x, v.y, v.z); rh.at.needsUpdate = true; trunk.matrix.multiplyMatrices(walker.m, trunkL); trunk.matrixWorldNeedsUpdate = true;
    beams.forEach(({ i, b }, k) => { headM.fromArray(MEM.mechM, i * 16); b.matrix.multiplyMatrices(headM, beamL); b.matrixWorldNeedsUpdate = true; if (k) return; v.setFromMatrixPosition(headM); spot.position.copy(v).y += 1.4; FWD.set(0, -.2, 1).transformDirection(headM); spot.target.position.copy(spot.position).addScaledVector(FWD, 40); spot.intensity = env.cur.night * 520; });
    const rf = (t * .27) % 1; if (ramF < .76 && rf >= .76) sound.thud(camera.position.distanceTo(city.by.thumper[0].p)); ramF = rf;
    post.grade.uFrost.value = env.cur.frost; post.strength = .24 + env.cur.night * .2 + env.cur.storm * .08;
  };
  scene.onAfterRender = () => { city.proxies.visible = false; };
  const frame = (now) => {
    const dt = pace.tick(now); if (!dt) return; if (pace.dirty) resize(); renderer.info.reset();
    if (tab === 'city') {
      sim(dt);
      MEM.colM.set(ship.matrixWorld.elements, 16); MEM.colM.set(city.cartM, 32); let carry = null; const fly = !!focus && focus.t < 1;
      if (focus) {
        const p = focus.get?.(); if (p) { v.subVectors(p, focus.last); focus.last.copy(p); }
        if (fly) { focus.t = Math.min(1, focus.t + dt / 1.9); const e = focus.t < .5 ? 4 * focus.t ** 3 : 1 - (-2 * focus.t + 2) ** 3 / 2; if (p) { focus.b.add(v); focus.tb.add(v); } camera.position.lerpVectors(focus.a, focus.b, e); camera.position.y += Math.sin(Math.PI * e) * focus.h; controls.target.lerpVectors(focus.ta, focus.tb, e); }
        else if (p) carry = v; else focus = null;
      }
      rig.update(dt, carry, fly); rig.cut(); env.thin(rig.dist); tilt.show(rig.tilt, rig.stop.includes('phi'));
      camera.updateMatrixWorld(); city.cull(camera); people.draw(camera); robots.draw(camera, city.frustum);
      shadowT += dt; if (shadowT > 1 / 32) { shadowT = 0; env.sun.shadow.needsUpdate = true; }   // тени 30 раз в секунду: на глаз то же, а сцена рисуется вдвое реже
      snow.tick(camera.position, controls.target, env.cur); drift.tick(); post.grade.uFx.value = 1; post.render(scene, camera); sound.tick(rig.zoom, camera.position.length());
    } else {
      planT += dt; if (planT > .125) { sim(planT); plan.live(people, robots, ship, walker, city.carts); planT = 0; } stage.enter(); stage.update(dt); post.grade.uFrost.value = 0; post.grade.uFx.value = .5; post.strength = .3; post.render(stage.scene, stage.cam); stage.leave(); sound.tick(.4, 60);
    }
    pace.done();
  };
  sim(.016); camera.updateMatrixWorld(); city.cull(camera); env.sun.shadow.needsUpdate = true; bakeFire(); renderer.setAnimationLoop(frame);
  if (Q.get('tab') === 'map') { setTab('map'); if (Q.get('obj')) inspect(Q.get('obj')); }
  $('.load').classList.add('off');
  window.__k9 = { scene, camera, controls, env, city, people, robots, walker, renderer, stage, inspect, setTab, flyTo, state, sync, sim, frame, rig, solid, pace, post, U, ship, W, MEM };
}
boot().catch((e) => { console.error(e); $('.load p').textContent = 'Сцена не запустилась: ' + e.message + '. Обновите страницу или откройте её в браузере с поддержкой WebGL 2.'; });
