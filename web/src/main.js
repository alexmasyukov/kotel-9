// Сборка сцены и главный цикл
import '@fontsource/oranienbaum/cyrillic-400.css'; import '@fontsource/oranienbaum/latin-400.css'; import '@fontsource/cuprum/cyrillic-400.css'; import '@fontsource/cuprum/latin-400.css';
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { $, press } from './dom.js';
import { U, Environment } from './env.js';
import { buildTerrain } from './terrain.js';
import { loadAssets, buildCity, buildMask, tickMaterials, touchMech } from './city.js';
import { buildGraph, People, Robots, Mammoth } from './agents.js';
import { Airship } from './airship.js';
import { Effects } from './effects.js';
import { W, M as MEM, mechCount } from './sim.js';
import { Post } from './post.js';
import { tuneLight } from './light.js';
import { SunShadow } from './shadow.js';
import { Pace } from './pace.js';
import { Rts, TILT } from './rts.js';
import { Solid } from './solid.js';
import { Flight } from './flight.js';
import { makePicker } from './pick.js';
import { makeTilt } from './tilt.js';
import { Modes } from './modes.js';
import { Stage } from './catalog.js';
import { Atlas, entry, layoutStage } from './atlas.js';
import { Sound } from './audio.js';

const SHADOW_STEP = 1 / 32, PLAN_STEP = 1 / 8;   // тени 30 раз в секунду: на глаз то же, а сцена рисуется вдвое реже; план города обновляем ещё реже
const START = { tilt: 37, turn: 27.3, dist: 105 };   // откуда смотрим при запуске: наклон и поворот в градусах, расстояние до точки взгляда
const Q = new URLSearchParams(location.search), canvas = $('#view');

function makeRenderer() {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1; r.info.autoReset = false;
  return r;
}

/** тени от топки рисуем один раз: генератор и всё, что движется, в них не участвует */
function bakeFire(renderer, scene, camera, env, city, moving) {
  const off = [], mute = (root) => root.traverse((m) => { if (m.isMesh && m.castShadow) { m.castShadow = false; off.push(m); } });
  city.group.traverse((m) => { if (m.userData.gen) mute(m); }); moving.forEach(mute);
  env.fire.shadow.needsUpdate = true; renderer.render(scene, camera); off.forEach((m) => { m.castShadow = true; });
}

async function boot() {
  tuneLight();
  const renderer = makeRenderer(), post = new Post(renderer, 4), pace = new Pace(Q), sound = new Sound(), scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, .5, 900);
  const controls = new OrbitControls(camera, canvas); Object.assign(controls, { enableDamping: true, dampingFactor: .06, minDistance: 7, maxDistance: 175, autoRotate: true, autoRotateSpeed: .28, zoomSpeed: .8 }); controls.target.set(0, 7.5, 0);
  camera.position.setFromSphericalCoords(START.dist, THREE.MathUtils.degToRad(90 - START.tilt), THREE.MathUtils.degToRad(START.turn)).add(controls.target);

  // ---------- мир ----------
  const A = await loadAssets(renderer, (p) => { $('.load i').style.width = `${p * 100}%`; });
  const env = new Environment(scene, renderer), city = buildCity(A), ter = buildTerrain(buildMask(city)), graph = buildGraph();
  const people = new People(A, graph), robots = new Robots(A, graph), walker = new Mammoth(A, city.railFree), ship = new Airship(A, scene);
  scene.add(ter.group, city.group, people.group, robots.group, walker.group);
  const world = { city, ter, people, robots, walker, ship }, effects = new Effects(A, scene, world);
  const shade = new SunShadow(scene, env.sun, city.trig, (m) => m === ter.wall || m.parent === city.proxies);

  // ---------- камера ----------
  let tab = 'city'; const inCity = () => tab === 'city';
  const setOrbit = (on) => press('#b-orbit', controls.autoRotate = on);
  const solid = new Solid([...city.solids, ...walker.solids, ...ship.solids], ter.wallGeo, robots.list);   // камера упирается во всё твёрдое
  const flight = new Flight(camera, controls, solid, world, () => setOrbit(false));
  const rig = new Rts(camera, controls, canvas, solid, {
    active: inCity,
    use(how) { flight.release(how); if (controls.autoRotate) setOrbit(false); },
    key(code, on) { $(`#keys [data-k=${code}]`)?.classList.toggle('on', on); },
  });
  const tilt = makeTilt($('#tilt'), TILT, (deg, grip) => rig.tiltTo(deg, grip), () => { rig.grip = false; });

  // ---------- интерфейс ----------
  const modes = new Modes(env, Q), stage = new Stage(A, env.envTex, (c) => new OrbitControls(c, canvas));
  const atlas = new Atlas(A, stage, renderer, world, { open() { if (inCity()) setTab('map'); }, find(k) { setTab('city'); flight.to(k); }, restore: resize });
  const plate = $('#plate');
  makePicker(canvas, camera, world, inCity, (key) => {
    plate.hidden = !key; if (!key) return; const c = entry(key);
    plate.querySelector('h2').textContent = c.title; plate.querySelector('p').textContent = c.text; plate.querySelector('.go').onclick = () => atlas.inspect(key);
  });
  plate.querySelector('.x').onclick = () => { plate.hidden = true; };
  function setTab(t) {
    tab = t; const map = t === 'map'; document.body.dataset.tab = t; $('#tab-city').setAttribute('aria-selected', !map); $('#tab-map').setAttribute('aria-selected', map);
    $('#atlas').hidden = $('#info').hidden = !map; plate.hidden = true; rig.release(); controls.enabled = !map; stage.ctl.enabled = map; resize(); if (map) atlas.enter();
  }
  $('#tab-city').onclick = () => setTab('city'); $('#tab-map').onclick = () => setTab('map');
  $('#b-orbit').onclick = () => setOrbit(!controls.autoRotate); if (Q.has('still') || matchMedia('(prefers-reduced-motion:reduce)').matches) setOrbit(false);
  const showFps = () => $('#fps').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', +b.dataset.fps === pace.fps)); showFps();
  $('#fps').onclick = (e) => { const b = e.target.closest('button'); if (b) { pace.set(+b.dataset.fps); showFps(); } };
  // пока браузер держит звук немым, первое нажатие на кнопку включает его, а не выключает
  const bSound = $('#b-sound'); bSound.onclick = () => { sound.toggle(!sound.live); press('#b-sound', sound.on); }; press('#b-sound', sound.on); sound.arm(bSound);

  function resize() {
    const w = innerWidth, h = innerHeight, k = () => pace.dpr * pace.scale; pace.fit(w, h); renderer.setPixelRatio(pace.dpr); renderer.setSize(w, h, false); post.setSize(Math.round(w * k()), Math.round(h * k()));
    camera.aspect = w / h; camera.fov = w < h ? 56 : 40; camera.updateProjectionMatrix(); layoutStage(stage, w, h);
  }
  addEventListener('resize', () => { resize(); if (stage.cur) stage.fit(stage.cur.box); });
  resize();

  // ---------- цикл ----------
  let shadowT = 0, planT = 0, ram = 0;
  const sim = (dt) => {
    env.update(dt); const t = U.uTime.value, wind = U.uWindN.value; tickMaterials();
    city.cart(t, dt); people.update(dt); robots.update(dt, effects.sparks.pts); walker.update(dt, t); modes.tick(dt); ship.update(t, wind);
    W.mech(0, mechCount(), t, dt, wind); city.strain(t, dt, wind); touchMech(); effects.update(env.cur);
    const beat = (t * .27) % 1; if (ram < .76 && beat >= .76) sound.thud(camera.position.distanceTo(city.by.thumper[0].p)); ram = beat;   // удар копра
  };
  const look = (frost, fx, strength) => { post.grade.uFrost.value = frost; post.grade.uFx.value = fx; post.strength = strength; };
  const drawCity = (dt) => {
    sim(dt); MEM.colM.set(ship.group.matrixWorld.elements, 16); MEM.colM.set(city.cartM, 32);
    const fly = flight.flying; rig.update(dt, flight.step(dt), fly); rig.cut(); tilt.show(rig.tilt, rig.stop.includes('phi')); env.thin(rig.dist);
    camera.updateMatrixWorld(); city.cull(camera); people.draw(camera); robots.draw(camera, city.frustum);
    shadowT += dt; if (shadowT > SHADOW_STEP) { shadowT = 0; shade.update(); }
    effects.snow.tick(camera.position, controls.target, env.cur); effects.drift.tick();
    look(env.cur.frost * (1 - env.cur.melt * .7), 1, .24 + env.cur.night * .2 + env.cur.storm * .08); post.render(scene, camera); sound.tick(rig.zoom, camera.position.length());
  };
  const drawStage = (dt) => {
    planT += dt; if (planT > PLAN_STEP) { sim(planT); atlas.plan.live(people, robots, ship.group, walker, city.carts); planT = 0; }
    stage.enter(); stage.update(dt); look(0, .5, .3); post.render(stage.scene, stage.cam); stage.leave(); sound.tick(.4, 60);
  };
  const seen = new THREE.Matrix4(), moved = (c) => { const a = c.matrixWorld.elements, b = seen.elements, m = a.some((x, i) => Math.abs(x - b[i]) > 1e-4); if (m) seen.copy(c.matrixWorld); return m; };
  for (const n of ['pointerdown', 'wheel', 'keydown']) addEventListener(n, () => pace.wake(), { passive: true, capture: true });   // просыпаемся сразу, не дожидаясь следующего кадра
  const frame = (now) => {
    const dt = pace.tick(now); if (!dt) return; if (pace.dirty) resize(); renderer.info.reset();
    (inCity() ? drawCity : drawStage)(dt); if (moved(inCity() ? camera : stage.cam)) pace.wake(); pace.done();
  };
  scene.onAfterRender = () => { city.proxies.visible = false; };
  sim(.016); camera.updateMatrixWorld(); city.cull(camera); shade.update();
  bakeFire(renderer, scene, camera, env, city, [people.group, robots.group, ship.group, ship.mech, walker.group]); renderer.setAnimationLoop(frame);
  if (Q.get('tab') === 'map') { setTab('map'); if (Q.get('obj')) atlas.inspect(Q.get('obj')); }
  $('.load').classList.add('off');
  const sharp = A.sharpen();   // чёткие текстуры догружаются, пока город уже живёт
  window.__k9 = { ...world, scene, camera, controls, env, effects, renderer, stage, atlas, modes, flight, setTab, sim, frame, rig, solid, sound, pace, post, sharp, shade, U, W, MEM };   // для отладки из консоли
}
boot().catch((e) => { console.error(e); $('.load p').textContent = 'Сцена не запустилась: ' + e.message + '. Обновите страницу или откройте её в браузере с поддержкой WebGL 2.'; });
