import '@fontsource/oranienbaum/cyrillic-400.css'; import '@fontsource/oranienbaum/latin-400.css'; import '@fontsource/cuprum/cyrillic-400.css'; import '@fontsource/cuprum/latin-400.css';
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { U, Environment, WEATHER } from './env.js';
import { buildTerrain, surfaceY } from './terrain.js';
import { CATALOG, loadAssets, buildCity, buildMask, tickMaterials, prims, marks, makeMech, isMech, polar } from './city.js';
import { buildGraph, People, Robots } from './agents.js';
import { makeSmoke, makeFire, makeSparks, makeSnow, makeDrift, makeHalos, makeBeam } from './fx.js';
import { Stage, buildPlan } from './catalog.js';
import { makeDial } from './dial.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s), Q = new URLSearchParams(location.search);
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio, +Q.get('dpr') || 1.6);
renderer.setPixelRatio(DPR); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .5, 900); camera.position.set(34, 37, 66);
const controls = new OrbitControls(camera, canvas); Object.assign(controls, { enableDamping: true, dampingFactor: .06, minDistance: 7, maxDistance: 125, maxPolarAngle: 1.5, autoRotate: true, autoRotateSpeed: .28, zoomSpeed: .8 }); controls.target.set(0, 7.5, 0);

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uNoise: U.uNoise, uTime: U.uTime, uFrost: { value: 0 }, uNight: U.uNight, uAsp: { value: 1 }, uFx: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse,uNoise; uniform float uTime,uFrost,uNight,uAsp,uFx; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse,vUv).rgb; vec2 q = (vUv-.5)*vec2(min(uAsp,1.6),1.); float r = length(q);
      float l = dot(c,vec3(.3,.6,.1)); c = mix(c, c*vec3(.90,.98,1.10), (1.-smoothstep(.0,.55,l))*.55*uFx); c = mix(vec3(l),c,1.07); c = mix(c, smoothstep(0.,1.,c), .28*uFx);
      c *= 1.-smoothstep(.42,1.05,r)*.5*uFx;
      vec2 fu = vUv*vec2(uAsp,1.); float n = texture2D(uNoise,fu*.55).r*.5+texture2D(uNoise,fu*1.7).g*.3+texture2D(uNoise,fu*4.5).a*.2; float edge = smoothstep(.36,.98,r+(n-.5)*.62)*uFrost;
      float cr = texture2D(uNoise,vec2(fu.x+fu.y,fu.y-fu.x)*vec2(1.2,5.)+n*.2).a*.5+texture2D(uNoise,fu*7.).b*.5; c = mix(c, mix(vec3(.60,.70,.79),vec3(.90,.95,.99),cr)*mix(1.,.36,uNight), edge*smoothstep(.15,.75,cr+edge*.3)*.62);
      c += (fract(sin(dot(vUv+fract(uTime),vec2(12.9898,78.233)))*43758.5)-.5)*.018; gl_FragColor = vec4(c,1.); }`,
};
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt); composer.setPixelRatio(DPR);
const rp = new RenderPass(scene, camera), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .42, .62, 1.0), grade = new ShaderPass(GRADE);
composer.addPass(rp); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(grade);

let tab = 'city', stage, plan, focus = null, sound = new Sound(), cycle = false;
const state = { weather: 'clear', wind: 0, night: 0 };

async function boot() {
  const A = await loadAssets((p) => { $('.load i').style.width = `${p * 100}%`; });
  const env = new Environment(scene, renderer);
  const city = buildCity(A), mask = buildMask(city), ter = buildTerrain(mask); scene.add(ter.group, city.group);
  const G = buildGraph(), people = new People(A, G), robots = new Robots(A, G); scene.add(people.mesh, ...people.sleds, robots.group);

  // дирижабль
  const ship = new THREE.Group(), sm = A.airship.clone(); ship.add(sm); const shipM = []; sm.traverse((o) => isMech(o) && shipM.push(makeMech(o))); const beam = makeBeam(52, .35, 7.5); beam.position.set(0, .1, 3.2); beam.rotation.x = 1.12; ship.add(beam); scene.add(ship);
  const shipSmoke = marks(A.airship, 'airship', /^smoke/)[0].p;
  // лучи маяков и прожектор по земле
  city.beams.forEach((h) => { const b = makeBeam(58, .7, 6.5); b.position.set(0, 1.4, .5); b.rotation.x = .2; h.add(b); });
  const spot = new THREE.SpotLight('#ffe0ae', 0, 120, .17, .6, 1.2); scene.add(spot, spot.target);

  // эффекты
  const v = new THREE.Vector3(), gen = marks(A.generator, 'generator', /^fire/)[0].p;
  for (let i = 0; i < 44; i++) { ter.wallPoint(i / 44 * Math.PI * 2, 1, v); city.smoke.push({ p: v.clone().multiplyScalar(1.02).setY(v.y + .6), kind: 'plume' }); }
  const smoke = makeSmoke(city.smoke); scene.add(smoke);
  const dyn = []; robots.list.forEach(() => { dyn.push({ p: new THREE.Vector3(), kind: 'puff', n: 7 }, { p: new THREE.Vector3(), kind: 'puff', n: 7 }); }); dyn.push({ p: new THREE.Vector3(), kind: 'puff', n: 12, size: [.25, 1.7], life: 3 }); const dynSmoke = makeSmoke(dyn, { dynamic: true }); scene.add(dynSmoke);
  scene.add(makeFire({ p: gen, r: 3.7, flames: 150, embers: 340, h: 14, scale: 2.9, gain: .15 }));
  for (const o of city.by.canteen) { const f = polar(0, 0).set(-3.6, .1, 4.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), o.ry).add(o.p); scene.add(makeFire({ p: f, r: .4, flames: 26, embers: 14, h: 1.3, scale: .42 })); }
  const sparks = makeSparks(robots.list.length + city.sparks.length); scene.add(sparks); city.sparks.forEach((p, i) => sparks.pts[robots.list.length + i].set(p.x, p.y, p.z, 1));
  const snow = makeSnow(), drift = makeDrift(); scene.add(snow, drift);
  scene.add(makeHalos(city.lights.filter((l) => l.s > 0)));
  const rh = makeHalos(robots.list.flatMap(() => [{ x: 0, y: 0, z: 0, s: .8 }, { x: 0, y: 0, z: 0, s: .6 }, { x: 0, y: 0, z: 0, s: .6 }])); rh.at.setUsage(THREE.DynamicDrawUsage); scene.add(rh);

  // тени от топки рисуем один раз: генератор и жители в них не участвуют
  const bakeFire = () => { const off = []; const kill = (o) => o.traverse((m) => { if (m.isMesh && m.castShadow) { m.castShadow = false; off.push(m); } }); city.group.traverse((m) => { if (m.userData.gen) kill(m); }); kill(people.mesh); kill(robots.group); kill(ship); people.sleds.forEach(kill); env.fire.shadow.needsUpdate = true; renderer.render(scene, camera); off.forEach((m) => { m.castShadow = true; }); };

  // интерфейс
  const apply = () => { env.target.weather = state.weather; env.target.wind = state.wind; env.target.night = state.night; document.body.classList.toggle('night', !!state.night); const t = -29 + WEATHER[state.weather].t - state.night * 9 - state.wind * 5; $('#temp').innerHTML = `Снаружи <b>${String(t).replace('-', '−')} °C</b>`; };
  const dial = makeDial($('#dial'), (g, val) => { state[g] = val; if (g === 'night' && cycle) press('#b-cycle', cycle = false); apply(); });
  if (WEATHER[Q.get('weather')]) state.weather = Q.get('weather'); if (Q.get('wind')) state.wind = Math.min(2, +Q.get('wind') | 0); if (Q.get('night')) state.night = 1;
  const sync = () => { for (const k in state) dial.set(k, state[k]); apply(); }; sync();
  const press = (s, on) => $(s).setAttribute('aria-pressed', on);
  $('#b-orbit').onclick = () => press('#b-orbit', controls.autoRotate = !controls.autoRotate); $('#b-cycle').onclick = () => { press('#b-cycle', cycle = !cycle); cyT = 1e3; }; $('#b-sound').onclick = () => { sound.toggle(!sound.on); press('#b-sound', sound.on); };
  let cyT = 0; if (Q.has('still') || matchMedia('(prefers-reduced-motion:reduce)').matches) { controls.autoRotate = false; press('#b-orbit', false); }
  addEventListener('keydown', (e) => { if (e.target.closest?.('button,[role=radio]') || e.metaKey || e.ctrlKey) return; const w = { 1: 'clear', 2: 'snow', 3: 'storm' }[e.key]; if (w) state.weather = w; else if ('456'.includes(e.key)) state.wind = +e.key - 4; else if (e.code === 'KeyN') state.night = 1 - state.night; else return; sync(); });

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
  const thumbs = async () => { if (thumbs.done) return; thumbs.done = true; await new Promise((r) => setTimeout(r, 60)); const keep = stage.key_, W = 448, H = 336; for (const c of CATALOG) { const o = stage.build(c.key); const cam = stage.cam, asp = cam.aspect, pos = cam.position.clone(), tg = stage.ctl.target.clone(), near = cam.near, far = cam.far, vo = cam.view && { ...cam.view }; const old = stage.cur; if (old) old.g.visible = false; stage.scene.add(o.g); cam.clearViewOffset(); cam.aspect = W / H; stage.fitK = 0; const b = [stage.base.scale.clone(), stage.ctl.minDistance, stage.ctl.maxDistance]; stage.fit(o.box); o.upd.forEach((f) => { f(2.2, .016); }); stage.enter(); renderer.setRenderTarget(null); renderer.setPixelRatio(1); const sz = renderer.getSize(new THREE.Vector2()); renderer.setSize(Math.max(W, sz.x), Math.max(H, sz.y), false); renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H); renderer.setScissorTest(true); renderer.render(stage.scene, cam); const cv = list.querySelector(`[data-k=${c.key}] canvas`), dom = renderer.domElement; cv.getContext('2d').drawImage(dom, 0, dom.height - H, W, H, 0, 0, cv.width, cv.height); renderer.setScissorTest(false); renderer.setPixelRatio(DPR); renderer.setSize(sz.x, sz.y, false); stage.leave(); stage.scene.remove(o.g); if (old) old.g.visible = true; cam.aspect = asp; stage.fitK = 0; if (old) stage.fit(old.box); cam.position.copy(pos); stage.ctl.target.copy(tg); cam.near = near; cam.far = far; stage.base.scale.copy(b[0]); [, stage.ctl.minDistance, stage.ctl.maxDistance] = b; resize(); await new Promise((r) => setTimeout(r, 24)); } };
  function setTab(t) { tab = t; document.body.dataset.tab = t; $('#tab-city').setAttribute('aria-selected', t === 'city'); $('#tab-map').setAttribute('aria-selected', t === 'map'); $('#atlas').hidden = $('#info').hidden = t !== 'map'; $('#plate').hidden = true; controls.enabled = t === 'city'; stage.ctl.enabled = t === 'map'; resize(); if (t === 'map') { if (!stage.cur) inspect('generator'); thumbs(); } }
  $('#tab-city').onclick = () => setTab('city'); $('#tab-map').onclick = () => setTab('map');

  const posOf = (k) => k === 'robot' ? [robots.list[0].w.p, 13] : k === 'worker' ? [people.list.find((w) => w.vis && w.path).p, 8] : k === 'airship' ? [ship.position, 34] : k === 'cart' ? [city.carts[0].h.position, 11] : k === 'sled' ? [people.sm[0].p, 9] : k === 'generator' ? [new THREE.Vector3(0, 11, 0), 52] : (() => { const l = city.by[k], o = l[0]; return [o.p, { lamp: 9, crates: 10, heathub: 15, tent: 17, ice: 16, beacon: 30, mine: 34 }[k] || 25]; })();
  function flyTo(k) { const [p, d] = posOf(k), t = p.clone(); t.y += { mine: 7, beacon: 6, airship: 4, generator: 0 }[k] ?? 2; const live = ['robot', 'worker', 'airship', 'cart', 'sled'].includes(k); const out = t.clone().setY(0); const dir = k === 'generator' ? new THREE.Vector3(.5, .45, .85) : live ? new THREE.Vector3(.6, .5, .8) : out.multiplyScalar(-1).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), .5).setY(.55); focus = { t: 0, a: camera.position.clone(), b: t.clone().addScaledVector(dir.normalize(), d), ta: controls.target.clone(), tb: t, p: live ? p : null, last: p.clone() }; controls.autoRotate = false; press('#b-orbit', false); }
  // выбор объекта кликом в городе
  let dn = null; canvas.addEventListener('pointerdown', (e) => { dn = [e.clientX, e.clientY]; if (focus?.p) focus = null; });
  const ray = new THREE.Raycaster(), m2 = new THREE.Vector2();
  canvas.addEventListener('pointerup', (e) => {
    if (tab !== 'city' || !dn || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 5) return; m2.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(m2, camera);
    let best = null, bd = 1e9; const near = (k, p, r, y) => { v.copy(p); v.y += y; const d = v.distanceTo(ray.ray.origin); if (ray.ray.distanceToPoint(v) < r && d < bd) { bd = d; best = k; } };
    const h = ray.intersectObjects(city.pick, false)[0]; if (h) { best = h.object.userData.key; bd = h.distance; } robots.list.forEach((o) => near('robot', o.w.p, 2, 2.6)); people.list.forEach((o) => o.vis && near('worker', o.p, .8, 1)); near('airship', ship.position, 5, 5); city.carts.forEach((c) => near('cart', c.h.position, 1.5, 1));
    const pl = $('#plate'); if (!best) { pl.hidden = true; return; } const c = CATALOG.find((q) => q.key === best); pl.hidden = false; pl.querySelector('h2').textContent = c.title; pl.querySelector('p').textContent = c.text; pl.querySelector('.go').onclick = () => inspect(best);
  });
  $('#plate .x').onclick = () => { $('#plate').hidden = true; };

  function resize() {
    const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 56 : 40; camera.updateProjectionMatrix(); grade.uniforms.uAsp.value = w / h;
    const nar = w <= 860, ox = nar ? 0 : -Math.min(470, w * .4) * .42, bot = nar ? h * .63 - 8 - ($('.info').offsetHeight || 130) : 0, top = 112, oy = nar ? h / 2 - (top + bot) / 2 : 74; stage.cam.aspect = w / h; stage.fitK = nar ? 1 : (w - Math.min(470, w * .4)) / w * 1.05; stage.vK = nar ? Math.max(.22, (bot - top) / h * 1.12) : (h - 250) / h; stage.cam.setViewOffset(w, h, ox, oy, w, h); stage.cam.updateProjectionMatrix();
  }
  addEventListener('resize', () => { resize(); if (stage.cur) stage.fit(stage.cur.box); });
  resize();

  // ---------- цикл ----------
  let prev = performance.now(), mapT = 0; const clock = { fps: 60 };
  const sim = (dt) => {
    env.update(dt); const t = U.uTime.value; tickMaterials(); for (const f of city.mech) f(t, dt); city.cart(t, dt); people.update(dt); robots.update(dt, sparks.pts);
    if (cycle) { cyT += dt; if (cyT > 30) { cyT = 0; state.night = 1 - state.night; sync(); } }
    // дирижабль ходит кругом и рыскает на ветру
    const a = t * .034 + 1.2, wn = U.uWindN.value, R = 45 + 5 * Math.sin(t * .05); ship.position.set(Math.cos(a) * R, 40 + Math.sin(t * .4) * (1 + wn * 1.6), -Math.sin(a) * R); ship.rotation.set(Math.sin(t * .7) * (.02 + .06 * wn), Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.sin(t * .31) * .16 * wn, Math.sin(t * .9) * (.03 + .12 * wn), 'YXZ'); shipM.forEach((f) => f(t, dt)); ship.updateMatrixWorld(true);
    let i = 0; robots.list.forEach((o, k) => { o.r.obj.updateMatrixWorld(true); const M = o.r.obj.matrixWorld; let h = 0; for (const m of o.r.mk) { v.copy(m.p); if (m.n.startsWith('light')) { const T = o.r.tent[+m.n.slice(-1)][7]; T.b.localToWorld(v.set(0, .34, 0)); } else v.applyMatrix4(M); if (m.n.startsWith('smoke')) dynSmoke.setOrigin(k * 2 + +m.n.slice(-1), v); else { rh.at.setXYZ(k * 3 + h, v.x, v.y, v.z); h++; } } i++; }); rh.at.needsUpdate = true; dynSmoke.setOrigin(robots.list.length * 2, v.copy(shipSmoke).applyMatrix4(ship.matrixWorld));
    const bh = city.beams[0]; if (bh) { bh.getWorldPosition(v); spot.position.copy(v).y += 1.4; const f = new THREE.Vector3(0, -.2, 1).transformDirection(bh.matrixWorld); spot.target.position.copy(spot.position).addScaledVector(f, 40); spot.target.updateMatrixWorld(); spot.intensity = env.cur.night * 520; }
    grade.uniforms.uFrost.value = env.cur.frost; bloom.strength = .24 + env.cur.night * .2 + env.cur.storm * .08;
  };
  const frame = (now) => {
    const raw = (now - prev) / 1000, dt = Math.min(.05, raw); prev = now; clock.fps += (1 / Math.max(raw, 1e-3) - clock.fps) * .05; sim(dt);
    if (tab === 'city') {
      if (focus) { if (focus.t < 1) { focus.t = Math.min(1, focus.t + dt / 1.9); const e = focus.t < .5 ? 4 * focus.t ** 3 : 1 - (-2 * focus.t + 2) ** 3 / 2; if (focus.p) { v.subVectors(focus.p, focus.last); focus.b.add(v); focus.tb.add(v); focus.last.copy(focus.p); } camera.position.lerpVectors(focus.a, focus.b, e); controls.target.lerpVectors(focus.ta, focus.tb, e); } else if (focus.p) { v.subVectors(focus.p, focus.last); camera.position.add(v); controls.target.add(v); focus.last.copy(focus.p); } else focus = null; }
      controls.update(); const tr = Math.hypot(controls.target.x, controls.target.z); if (tr > 60) { controls.target.x *= 60 / tr; controls.target.z *= 60 / tr; } controls.target.y = Math.max(.5, Math.min(46, controls.target.y));
      const cr = Math.hypot(camera.position.x, camera.position.z), gy = Math.max(surfaceY(camera.position.x, camera.position.z) + 1.6, cr > 58 ? THREE.MathUtils.smoothstep(cr, 58, 70) * 40 + Math.max(0, cr - 70) * .6 : 0);   // за кромкой ледника камера смотрит поверх стены, а не в снег
      if (camera.position.y < gy) camera.position.y = gy;
      snow.tick(camera.position, controls.target, env.cur); drift.tick(); rp.scene = scene; rp.camera = camera; grade.uniforms.uFx.value = 1; composer.render(dt); sound.tick(camera.position.length());
    } else {
      mapT += dt; if (mapT > .12) { mapT = 0; plan.live(people, robots, ship); } stage.enter(); stage.update(dt); rp.scene = stage.scene; rp.camera = stage.cam; grade.uniforms.uFrost.value = 0; grade.uniforms.uFx.value = .5; bloom.strength = .3; composer.render(dt); stage.leave(); sound.tick(60);
    }
  };
  sim(.016); bakeFire(); renderer.setAnimationLoop(frame);
  if (Q.get('tab') === 'map') { setTab('map'); if (Q.get('obj')) inspect(Q.get('obj')); }
  $('.load').classList.add('off');
  window.__k9 = { scene, camera, controls, env, city, people, robots, renderer, stage, inspect, setTab, flyTo, state, sync, sim, clock, U, ship };
}
boot().catch((e) => { console.error(e); $('.load p').textContent = 'Сцена не запустилась: ' + e.message + '. Обновите страницу или откройте её в браузере с поддержкой WebGL 2.'; });
