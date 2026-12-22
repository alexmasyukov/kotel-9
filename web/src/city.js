// Каталог объектов, планировка города, инстансинг и механика
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { U, patch, mulberry } from './env.js';
import { groundY, surfaceY, FLOOR } from './terrain.js';

export const CATALOG = [
  ['generator', 'Генератор «Котёл-9»', 'Исполинский самовар-топка в центре кратера. Восемь топочных арок, змеевик, четыре трубы и открытая огненная чаша. Пока он горит, город живёт.'],
  ['robot', 'Гуманоид «Спрут»', 'Шагающий котёл в водолазном шлеме. Шесть щупалец на спине: два несут фонари, четыре держат груз. Правая рука заканчивается паровым молотом.'],
  ['mine', 'Шахта «Глубокая»', 'Копёр с двумя шкивами, клеть и машинный зал. Отсюда по рельсам уходит уголь к генератору.'],
  ['workshop', 'Механическая мастерская', 'Шедовая крыша, горн за воротами, зубчатая передача на фасаде и кран-балка. Здесь чинят «Спрутов».'],
  ['sawmill', 'Паровая лесопилка', 'Навес с дисковой пилой и паровой машиной. Стоит у мёртвого леса.'],
  ['greenhouse', 'Паровая оранжерея', 'Стеклянный свод на железных рёбрах. Под грядками проложены трубы с горячей водой.'],
  ['canteen', 'Столовая «Казан»', 'Крышей служит перевёрнутый медный казан с ручками. Рядом кипит полевая кухня.'],
  ['bunkhouse', 'Паровой барак', 'Клёпаный свод на дощатых стенах. Труба отопления опоясывает дом снаружи.'],
  ['tent', 'Палатка старателей', 'Восьмигранный шатёр на оттяжках с печкой внутри. На ветру полотно хлопает.'],
  ['beacon', 'Маяк-прожектор', 'Решётчатая вышка с поворотным прожектором. В метель по нему возвращаются домой.'],
  ['heathub', 'Тепловой узел', 'Распределяет пар от генератора по дальним улицам.'],
  ['airship', 'Дирижабль «Стриж»', 'Разведчик на паровом ходу. Кружит над ледником и светит вниз прожектором.'],
  ['cart', 'Вагонетка с углём', 'Клёпаный кузов на четырёх колёсах. Ходит между шахтой и генератором.'],
  ['worker', 'Рабочий', 'Шинель, валенки, очки и шарф. Головной убор и инструмент зависят от профессии.'],
  ['lamp', 'Газовый фонарь', 'Горит вдоль кольцевых дорог.'],
  ['tree_a', 'Сухая лиственница', 'Промёрзла насквозь, гнётся на ветру.'],
  ['tree_b', 'Мёртвый кедр', 'Идёт на доски и дрова.'],
  ['crates', 'Склад припасов', 'Ящики и бочки под снегом.'],
  ['sled', 'Сани с дровами', 'Их тянут люди от леса к лесопилке.'],
  ['ice', 'Ледяной торос', 'Осколки стен впадины.'],
].map(([key, title, text]) => ({ key, title, text }));

export const RINGS = [13, 25, 37];
const D2R = Math.PI / 180;
export const polar = (deg, r) => new THREE.Vector3(Math.cos(deg * D2R) * r, 0, -Math.sin(deg * D2R) * r);

// [объект, угол, радиус, масштаб, доп. поворот]
export const PLACES = [
  ['generator', 0, 0],
  // ближнее кольцо
  ['workshop', 22.5, 19.6], ['canteen', 67.5, 19.8], ['greenhouse', 112.5, 19.7], ['bunkhouse', 157.5, 19.4], ['bunkhouse', 202.5, 19.4], ['bunkhouse', 337.5, 19.4],
  ['tent', 237, 19, .9], ['tent', 258, 19, .9], ['heathub', 292.5, 19], ['crates', 281, 19.5], ['crates', 304, 18.6, 1, 2],
  // среднее кольцо
  ['bunkhouse', 13.5, 31], ['bunkhouse', 31.5, 31], ['bunkhouse', 58.5, 31], ['bunkhouse', 76.5, 31], ['bunkhouse', 103.5, 31], ['greenhouse', 121.5, 31],
  ['tent', 146, 31, .92], ['tent', 157.5, 31.6, .92], ['tent', 169, 31, .92], ['tent', 191, 31, .92], ['tent', 202.5, 31.6, .92], ['tent', 214, 31, .92],
  ['tent', 236, 31, .92], ['heathub', 247.5, 31], ['tent', 259, 31, .92], ['bunkhouse', 283.5, 31], ['crates', 294, 30, 1, 1], ['tent', 304, 31, .92],
  ['tent', 326, 31, .92], ['tent', 337.5, 31.6, .92], ['tent', 349, 31, .92],
  // дальний круг
  ['mine', 90, 50.5], ['sawmill', 22.5, 46.5], ['beacon', 57, 47.5], ['crates', 68, 42, 1.1], ['crates', 71.5, 43.5, 1, 1.4], ['greenhouse', 121, 45.5], ['bunkhouse', 145, 45],
  ['tent', 161, 43.5, .92], ['crates', 170.5, 42.5], ['tent', 194, 43.5, .92], ['tent', 206, 43.8, .92], ['beacon', 216, 48.5], ['tent', 239, 43.5, .92], ['heathub', 248, 44], ['tent', 257, 43.5, .92],
  ['crates', 283, 42, 1, .6], ['tent', 295, 43.5, .92],
];
const GLADES = [[.5, 49.5], [315, 50], [180, 55], [226, 54.5]];   // делянки, где работают люди и «Спруты»
const FOOT = { generator: 10.5, workshop: 6, canteen: 5.4, greenhouse: 5.4, bunkhouse: 5.2, tent: 3.8, heathub: 2.4, crates: 1.9, mine: 8.6, sawmill: 7.2, beacon: 3 };
export const footOf = (k) => FOOT[k] || 2;

export async function loadAssets(onProgress) {
  const L = new GLTFLoader(), out = {}; let n = 0;
  const base = import.meta.env.BASE_URL;
  out.stats = await (await fetch(base + 'models/stats.json')).json();
  await Promise.all(CATALOG.map(async ({ key }) => { const g = await L.loadAsync(`${base}models/${key}.glb`); out[key] = g.scene; prepare(g.scene, key); onProgress?.(++n / CATALOG.length); }));
  return out;
}

// ---------- материалы ----------
const glowMat = (c, frag) => patch(new THREE.MeshStandardMaterial({ color: '#1a0d06', emissive: c, emissiveIntensity: 1, roughness: .6, side: THREE.DoubleSide }), { detail: false, snow: false, frag });
export const GLOW = {
  glow_window: glowMat('#ff9c3e', `float fl = .86+.14*sin(uTime*2.3+floor(vWP.x*.4)*3.1+floor(vWP.z*.4)*5.7); totalEmissiveRadiance *= fl*(.72+.5*texture2D(uNoise,vWP.xy*.21+vWP.z*.17).r);`),
  glow_lamp: glowMat('#ffbd6e'), glow_eye: glowMat('#ffb12a'),
  glow_ember: glowMat('#ffffff', `float n = texture2D(uNoise,vec2(vWP.x+vWP.z,vWP.y)*.16+vec2(0.,-uTime*.11)).r*.6+texture2D(uNoise,vec2(vWP.x-vWP.z,vWP.y*1.2)*.42+vec2(uTime*.03,-uTime*.2)).g*.4;
    float h = smoothstep(.22,.78,n); totalEmissiveRadiance = mix(vec3(.85,.07,.008),mix(vec3(2.6,.62,.07),vec3(3.6,1.75,.42),smoothstep(.55,1.,h)),h)*uFire*mix(1.15,1.55,uNight);`),
};
const GLASS = new THREE.MeshStandardMaterial({ color: '#8fb5a6', roughness: .12, metalness: .1, transparent: true, opacity: .26, side: THREE.DoubleSide, depthWrite: false, emissive: '#b9c94e', emissiveIntensity: .1 });
export function tickMaterials() {
  const n = U.uNight.value;
  GLOW.glow_window.emissiveIntensity = .75 + n * 1.35; GLOW.glow_lamp.emissiveIntensity = 1 + n * 3; GLOW.glow_eye.emissiveIntensity = 1.8 + n * 2.6;
  GLASS.emissiveIntensity = .06 + n * .42;
}
const MOVING = new Set(['robot', 'cart', 'airship', 'worker', 'sled']);
export const prims = (o) => { const a = []; o.traverse((m) => m.isMesh && a.push(m)); return a; };
function prepare(scene, key) {
  const seen = new Map();
  for (const m of prims(scene)) {
    const nm = m.material.name;
    if (GLOW[nm]) m.material = GLOW[nm]; else if (nm === 'glass_green') m.material = GLASS;
    else {
      if (!seen.has(nm)) {
        const q = m.material; q.side = THREE.DoubleSide; q.shadowSide = THREE.DoubleSide; q.aoMapIntensity = 1; q.envMapIntensity = 1.25; q.metalness = .86;
        for (const t of [q.map, q.normalMap, q.aoMap, q.roughnessMap]) if (t) t.anisotropy = 8;
        if (key === 'ice') { q.color.set('#9ccbe4'); q.roughness = .55; q.emissive.set('#123244'); q.emissiveIntensity = .55; }
        if (key !== 'worker') patch(q, { detail: !MOVING.has(key) && key[0] !== 't', snow: !(MOVING.has(key) || key === 'generator'), clamp: true, sway: key.startsWith('tree') ? 'tree' : key === 'tent' ? 'tent' : undefined });
        seen.set(nm, q);
      }
      m.material = seen.get(nm);
    }
    m.castShadow = m.material !== GLASS && !GLOW[nm]; m.receiveShadow = !GLOW[nm];
  }
}
export const staticPart = (scene, key) => scene.getObjectByName(`${key}_mesh`);
export function marks(scene, key, re) { scene.updateMatrixWorld(true); const r = []; scene.traverse((o) => { const n = o.name.split('__')[1]; if (n && !n.endsWith('_mesh') && re.test(n)) r.push({ n, p: o.getWorldPosition(new THREE.Vector3()) }); }); return r; }

// ---------- анимация механизмов (общая для города и осмотра) ----------
const SPIN = { spin_gear0: .42, spin_gear1: -.42, spin_pinion0: -.42 * 26 / 11, spin_pinion1: .42 * 26 / 11, spin_wheel0: 0, spin_wheel1: 0, spin_g0: .6, spin_g1: -1.08, spin_g2: .83, spin_saw: 14, spin_fly: 5, spin_prop0: 13, spin_prop1: -13, spin_valve: .12 };
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
export function makeMech(node, seed = 0) {
  const n = node.name.split('__')[1]; const q0 = node.quaternion.clone(), p0 = node.position.clone(); let ang = seed;
  return (t, dt, o = {}) => {
    if (n.startsWith('spin_wheel') || n === 'cage') {
      const c = (t * .07 + seed) % 1, d = c < .32 ? c / .32 : c < .5 ? 1 : c < .82 ? 1 - (c - .5) / .32 : 0, e = d * d * (3 - 2 * d);
      if (n === 'cage') node.position.y = p0.y - e * 3.5 + .02; else node.quaternion.copy(q0).multiply(qa.setFromAxisAngle(Y, e * 26 * (n.endsWith('0') ? 1 : -1)));
    } else if (n.startsWith('spin_axle')) { ang += (o.roll ?? 2) * dt; node.quaternion.copy(q0).multiply(qa.setFromAxisAngle(Y, ang)); }
    else if (n.startsWith('spin_')) { ang += (SPIN[n] ?? 1) * dt; node.quaternion.copy(q0).multiply(qa.setFromAxisAngle(Y, ang % 6.28318)); }
    else if (n.startsWith('piston')) node.position.y = p0.y + .85 * (.5 - .5 * Math.cos(t * 2.4 + +n.slice(-1) * 1.57));
    else if (n === 'slide_log') node.position.x = p0.x + 1.9 * Math.sin(t * .45 + seed);
    else if (n === 'yaw_head') node.quaternion.copy(q0).multiply(qa.setFromAxisAngle(Y, t * .32 + seed * 2));
    else if (n.startsWith('sway')) { const w = U.uWindN.value; node.quaternion.copy(q0).multiply(qa.setFromAxisAngle(X, Math.sin(t * 1.9 + seed) * (.05 + w * .3))).multiply(qb.setFromAxisAngle(Z, w * .3 + Math.sin(t * 2.3 + seed) * (.03 + w * .2))); }
  };
}
export const isMech = (o) => { const n = o.name.split('__')[1]; return n && !n.endsWith('_mesh') && /^(spin|piston|cage|slide|yaw|sway)/.test(n); };

// ---------- город ----------
export function buildCity(A) {
  const g = new THREE.Group(), mech = [], smoke = [], lights = [], sparks = [], pick = [], beams = [];
  const by = {};
  const mat = (x, y, z, ry, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, ry), new THREE.Vector3(s, s, s));
  for (const [key, deg, r, s = 1, rot = 0] of PLACES) {
    const p = polar(deg, r); p.y = groundY(p.x, p.z) * (r > 40 ? .8 : 1);
    (by[key] ||= []).push({ key, p, ry: r ? Math.atan2(-p.x, -p.z) + rot : 0, s, deg, r });
  }
  // фонари вдоль дорог
  by.lamp = [];
  for (const [r, n, o, k] of [[15.2, 8, 0, 6.5], [27.2, 16, 0, 5], [39, 14, 12, 4]]) for (let i = 0; i < n; i++) {
    const deg = i * 360 / n + o + k; if (Math.abs(((deg % 360) + 360) % 360 - 90) < 5 && r > 30) continue;
    const p = polar(deg, r); if (PLACES.some(([kk, d, rr]) => rr && polar(d, rr).distanceTo(p) < footOf(kk) * .82)) continue;
    p.y = groundY(p.x, p.z); by.lamp.push({ key: 'lamp', p, ry: Math.atan2(p.x, p.z) + Math.PI, s: 1 });
  }
  // мёртвый лес
  const rnd = mulberry(99); by.tree_a = []; by.tree_b = [];
  const free = (p, d) => !PLACES.some(([k, dg, r]) => polar(dg, r).distanceTo(p) < footOf(k) + d) && !(Math.abs(((Math.atan2(-p.z, p.x) / D2R + 360) % 45)) * D2R * p.length() < 2.4 && p.length() < 51);
  const tree = (deg, r, big = 1) => { const p = polar(deg, r); if (r < FLOOR && (!free(p, .6) || GLADES.some(([d, q]) => polar(d, q).distanceTo(p) < 5.6))) return; p.y = surfaceY(p.x, p.z) - .1; const k = rnd() < .6 ? 'tree_a' : 'tree_b'; by[k].push({ key: k, p, ry: rnd() * 6.28, s: (.75 + rnd() * .6) * big }); };
  for (let i = 0; i < 170; i++) tree(-62 + rnd() * 78, 40.5 + Math.sqrt(rnd()) * 18);
  for (let i = 0; i < 26; i++) tree(262 + rnd() * 32, 47 + rnd() * 10);
  for (let i = 0; i < 22; i++) tree(128 + rnd() * 90, 50.5 + rnd() * 7, .85);
  for (let i = 0; i < 90; i++) tree(rnd() * 360, 78 + rnd() * 46, 1.1);
  // торосы
  by.ice = [];
  for (let i = 0; i < 64; i++) { const deg = rnd() * 360, r = i < 38 ? 55.5 + rnd() * 4.5 : 75 + rnd() * 14; const p = polar(deg, r); if (r < FLOOR && !free(p, 2)) continue; p.y = surfaceY(p.x, p.z) - .3; by.ice.push({ key: 'ice', p, ry: rnd() * 6.28, s: r > 70 ? .8 + rnd() * 1.3 : .6 + rnd() * .9 }); }

  const kinds = { generator: 'big', workshop: 'coal', mine: 'coal', canteen: 'coal', bunkhouse: 'coal', sawmill: 'coal', greenhouse: 'puff', tent: 'puff' };
  for (const [key, list] of Object.entries(by)) {
    const S = A[key], st = staticPart(S, key), M = list.map((l) => mat(l.p.x, l.p.y, l.p.z, l.ry, l.s));
    for (const m of prims(st)) {
      const im = new THREE.InstancedMesh(m.geometry, m.material, list.length); M.forEach((x, i) => im.setMatrixAt(i, x)); im.castShadow = m.castShadow; im.receiveShadow = m.receiveShadow; im.computeBoundingSphere();
      im.userData = { key, list }; im.renderOrder = m.material === GLASS ? 3 : 0; g.add(im); pick.push(im); if (key === 'generator') im.userData.gen = true;
    }
    const mk = marks(S, key, /^(smoke|steam|light|spark|fire)/);
    list.forEach((l, i) => {
      const holder = new THREE.Group(); holder.applyMatrix4(M[i]); let used = false;
      S.traverse((o) => { if (isMech(o) && o.parent.name === key) { const c = o.clone(); holder.add(c); mech.push(makeMech(c, (i * .37) % 1 + (key === 'mine' ? .1 : 0))); used = true; if (c.name.includes('yaw_head')) beams.push(c); if (key === 'generator') c.traverse((q) => q.userData.gen = true); } });
      if (used) g.add(holder);
      for (const { n, p } of mk) {
        const w = p.clone().applyMatrix4(M[i]);
        if (n.startsWith('smoke')) smoke.push({ p: w, kind: kinds[key] || 'puff' });
        else if (n.startsWith('steam')) smoke.push({ p: w, kind: 'steam', ...(key === 'canteen' ? { size: [.4, 2.4], n: 14, rise: 6 } : {}) });
        else if (n.startsWith('light')) lights.push({ x: w.x, y: w.y, z: w.z, s: key === 'lamp' ? 1 : key === 'greenhouse' ? 0 : .9, key });
        else if (n.startsWith('spark')) sparks.push(w);
      }
    });
  }
  // рельсы от шахты к генератору
  const railG = new THREE.BoxGeometry(.12, .14, 33.4), tieG = new THREE.BoxGeometry(1.9, .1, .34);
  const steel = patch(new THREE.MeshStandardMaterial({ color: '#6d6a68', roughness: .45, metalness: .8 }), {}), wood = patch(new THREE.MeshStandardMaterial({ color: '#4a382a', roughness: .9 }), {});
  for (const x of [-.55, .55]) { const r = new THREE.Mesh(railG, steel); r.position.set(x, .2, -28.8); r.receiveShadow = r.castShadow = true; g.add(r); }
  const ties = new THREE.InstancedMesh(tieG, wood, 46); for (let i = 0; i < 46; i++) ties.setMatrixAt(i, mat((rnd() - .5) * .1, .1, -12.4 - i * .72, (rnd() - .5) * .08)); ties.receiveShadow = true; g.add(ties);
  const stop = new THREE.Mesh(new THREE.BoxGeometry(1.8, .7, .3), wood); stop.position.set(0, .45, -11.95); stop.castShadow = true; g.add(stop);
  // паропроводы-растяжки от галереи к фонарям
  const cab = [], up = new THREE.Vector3();
  by.lamp.filter((l) => { const r = Math.hypot(l.p.x, l.p.z); return r > 20 && r < 30; }).forEach((l, i) => {
    const a = Math.atan2(l.p.z, l.p.x), A0 = new THREE.Vector3(Math.cos(a) * 6.3, 15.3, Math.sin(a) * 6.3), B0 = l.p.clone().setY(l.p.y + 3.8), pts = [];
    for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push(up.lerpVectors(A0, B0, t).clone().setY(THREE.MathUtils.lerp(A0.y, B0.y, t) - Math.sin(Math.PI * t) * 2.2)); }
    cab.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, .035, 4));
  });
  const cm = new THREE.MeshStandardMaterial({ color: '#17181b', roughness: .7 }); cab.forEach((c) => { g.add(new THREE.Mesh(c, cm)); });

  // вагонетки
  const carts = [0, 1].map((i) => { const h = new THREE.Group(); const c = A.cart.clone(); h.add(c); g.add(h); const ms = []; c.traverse((o) => isMech(o) && ms.push(makeMech(o))); return { h, ms, off: i * 2.95 }; });
  let last = 0;
  const cart = (t, dt) => {
    const T = 44, c = t % T, e = (x) => x * x * (3 - 2 * x); let z;
    if (c < 15) z = THREE.MathUtils.lerp(-42.2, -14, e(c / 15)); else if (c < 20) z = -14; else if (c < 37) z = THREE.MathUtils.lerp(-14, -42.2, e((c - 20) / 17)); else z = -42.2;
    const v = dt ? (z - last) / dt : 0; last = z;
    for (const k of carts) { k.h.position.set(0, .27, z - k.off); k.ms.forEach((f) => f(t, dt, { roll: Math.abs(v) < 20 ? v / .38 : 0 })); }
  };
  return { group: g, by, mech, smoke, lights, sparks, pick, beams, cart, carts };
}

// ---------- маска земли: R дороги, G контактные тени, B световые пятна ----------
export function buildMask(city) {
  const S = 1536, K = S / 128, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.globalCompositeOperation = 'lighter'; x.translate(S / 2, S / 2); x.scale(K, K);
  const arc = (r, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); };
  for (const r of RINGS) for (const [w, a] of [[4.6, .22], [3.4, .3], [2.2, .3]]) arc(r, w, `rgba(255,0,0,${a})`);
  for (let k = 0; k < 8; k++) { const d = polar(k * 45, 1), r1 = k === 2 ? 46 : [0, 7].includes(k) ? 51 : [4, 5].includes(k) ? 56 : 38; for (const [w, a] of [[4, .2], [2.8, .3], [1.8, .3]]) { x.strokeStyle = `rgba(255,0,0,${a})`; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(d.x * 9, d.z * 9); x.lineTo(d.x * r1, d.z * r1); x.stroke(); } }
  const blob = (px, pz, r, col, a, p = .4) => { const gr = x.createRadialGradient(px, pz, r * p, px, pz, r); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); x.fillStyle = gr; x.beginPath(); x.arc(px, pz, r, 0, 7); x.fill(); };
  for (const [key, l] of Object.entries(city.by)) for (const o of l) {
    if (key === 'ice' || key === 'lamp') continue;
    const f = footOf(key) * o.s; if (key.startsWith('tree')) { blob(o.p.x, o.p.z, 1.4, '0,255,0', .35, 0); continue; }
    blob(o.p.x, o.p.z, f * 1.35, '255,0,0', .5, .5); blob(o.p.x, o.p.z, f * 1.12, '0,255,0', .85, .62);
    if (o.r) { const d = o.p.clone().setLength(1); x.strokeStyle = 'rgba(255,0,0,.4)'; x.lineWidth = 1.7; x.beginPath(); x.moveTo(o.p.x, o.p.z); const rr = [...RINGS].reverse().find((q) => q < o.r) || 13; x.lineTo(d.x * rr, d.z * rr); x.stroke(); }
  }
  for (const l of city.lights) blob(l.x, l.z, l.key === 'lamp' ? 6.2 : l.key === 'beacon' ? 3 : 4.4, '0,0,255', l.key === 'lamp' ? .62 : .5, 0);
  const c2 = document.createElement('canvas'); c2.width = c2.height = S; const y = c2.getContext('2d'); y.filter = 'blur(9px)'; y.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c2); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
