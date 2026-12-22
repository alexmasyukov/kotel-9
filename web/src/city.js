// Каталог объектов, планировка города, инстансинг, детализация и механика
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { U, patch, mulberry } from './env.js';
import { groundY, surfaceY, FLOOR } from './terrain.js';
import { W, M as MEM, N as DIM, STAGE_MECH, allocMech, putMech, nodeName } from './sim.js';

export const CATALOG = [
  ['generator', 'Генератор «Котёл-9»', 'Исполинский самовар-топка в центре кратера. Восемь топочных арок, змеевик, четыре трубы и открытая огненная чаша. Пока он горит, город живёт.'],
  ['walker', 'Шагоход «Мамонт»', 'Двенадцать метров железа на четырёх ногах. Обходит внешнее кольцо, несёт уголь на спине и светит хоботом под ноги. Перед рельсами ждёт, пока пройдёт состав.'],
  ['robot', 'Гуманоид «Спрут»', 'Шагающий котёл в водолазном шлеме. Шесть щупалец на спине: два несут фонари, четыре держат груз. Правая рука заканчивается паровым молотом.'],
  ['cliffmine', 'Шахта в скале «Пасть»', 'Штольня, пробитая в скальном выходе под ледником. Дверь-шестерня закатывается вбок, вагонетка ныряет в темноту, транспортёр сыплет уголь.'],
  ['mine', 'Шахта «Глубокая»', 'Копёр с двумя шкивами, клеть и машинный зал. Отсюда по рельсам уходит уголь к генератору.'],
  ['walldrill', 'Стенобур «Крот»', 'Паровоз с конусом из шестерён вместо буфера. Вгрызается в ледяную стену в поисках угля и железа.'],
  ['thumper', 'Паровой копр «Молотобоец»', 'Многотонная баба бьёт в мёрзлую землю и выгоняет уголь наверх. Слышно на другом конце впадины.'],
  ['foundry', 'Литейная «Геенна»', 'Домна с каупером, жёлоб с металлом, ковш и ряд изложниц. Шихту наверх тянет скиповый подъёмник.'],
  ['landship', 'Вмёрзший ледоход «Титан»', 'Сухопутный корабль, на котором люди пришли сюда. Встал на краю ледника и больше не сдвинулся. В рубке ещё живут.'],
  ['lift', 'Ледовый фуникулёр', 'Вагон ходит по стене наверх, к ледоходу и ветрякам.'],
  ['clock', 'Часовая башня', 'Отбивает смены. Механизм открыт нарочно, чтобы его могли смазывать на морозе.'],
  ['depot', 'Угольная башня', 'Ковшовый элеватор поднимает уголь в бункер, снизу его ссыпают в сани.'],
  ['gasholder', 'Газгольдер', 'Медный колокол медленно всплывает и оседает: по нему видно, сколько газа осталось фонарям.'],
  ['crane', 'Паровой кран', 'Поворотная стрела с лебёдкой разгружает склады у шахты.'],
  ['workshop', 'Механическая мастерская', 'Шедовая крыша, горн за воротами, зубчатая передача на фасаде и кран-балка. Здесь чинят «Спрутов».'],
  ['infirmary', 'Паровой лазарет', 'Обмороженных греют паром из трёх медных баков. Стеклянный фонарь на крыше горит всю ночь.'],
  ['sawmill', 'Паровая лесопилка', 'Навес с дисковой пилой и паровой машиной. Стоит у мёртвого леса.'],
  ['greenhouse', 'Паровая оранжерея', 'Стеклянный свод на железных рёбрах. Под грядками проложены трубы с горячей водой.'],
  ['canteen', 'Столовая «Казан»', 'Крышей служит перевёрнутый медный казан с ручками. Рядом кипит полевая кухня.'],
  ['bunkhouse', 'Паровой барак', 'Клёпаный свод на дощатых стенах. Труба отопления опоясывает дом снаружи.'],
  ['tent', 'Палатка старателей', 'Восьмигранный шатёр на оттяжках с печкой внутри. На ветру полотно хлопает.'],
  ['beacon', 'Маяк-прожектор', 'Решётчатая вышка с поворотным прожектором. В метель по нему возвращаются домой.'],
  ['windmill', 'Ветряк-насос', 'Качает талую воду. Чем сильнее ветер, тем быстрее крутится ротор.'],
  ['heathub', 'Тепловой узел', 'Распределяет пар от генератора по дальним улицам.'],
  ['pipe', 'Паропровод', 'Обмотанная парусиной магистраль на козлах. По шести лучам несёт пар от генератора к окраинам.'],
  ['pipeloop', 'Компенсатор над улицей', 'Петля гасит расширение горячей трубы, а заодно пропускает под собой «Спрутов».'],
  ['pipevalve', 'Вентильный узел', 'Здесь магистраль уходит под землю. Красный штурвал перекрывает луч.'],
  ['road', 'Дощатая мостовая', 'Настил на железных лагах. Без него улицы тонут в снежной каше.'],
  ['grate', 'Тёплая решётка', 'Под чугунными прутьями идёт горячая труба. Снег на ней не держится.'],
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
// мощёные лучи: угол -> до какого радиуса; 90 градусов занимает железная дорога
export const RAYS = { 0: 47, 45: 38.5, 135: 38.5, 180: 50, 225: 50, 270: 38.5, 315: 47 };
// паропроводы вдоль лучей: угол и сторона улицы
export const MAINS = [[0, -1], [45, -1], [135, -1], [180, -1], [225, -1], [315, 1]];
const D2R = Math.PI / 180;
export const polar = (deg, r) => new THREE.Vector3(Math.cos(deg * D2R) * r, 0, -Math.sin(deg * D2R) * r);

// [объект, угол, радиус, масштаб, доп. поворот]
export const PLACES = [
  ['generator', 0, 0],
  // ближнее кольцо
  ['workshop', 22.5, 19.6], ['canteen', 67.5, 19.8], ['greenhouse', 112.5, 19.7], ['infirmary', 157.5, 19.6], ['clock', 202.5, 19.8, .7], ['bunkhouse', 338.5, 19.4],
  ['tent', 237, 19, .9], ['tent', 258, 19, .9], ['bunkhouse', 292.5, 19.4], ['crates', 190, 19.5], ['crates', 214, 18.4, 1, 2],
  // среднее кольцо
  ['bunkhouse', 13.5, 31], ['bunkhouse', 31.5, 31], ['bunkhouse', 58.5, 31], ['depot', 76, 31], ['bunkhouse', 103.5, 31], ['greenhouse', 121.5, 31],
  ['tent', 146, 31, .92], ['tent', 157.5, 31.6, .92], ['tent', 169, 31, .92], ['tent', 191, 31, .92], ['tent', 202.5, 31.6, .92], ['tent', 214, 31, .92],
  ['tent', 236, 31, .92], ['heathub', 247.5, 31], ['tent', 259, 31, .92], ['bunkhouse', 283.5, 31], ['crates', 294, 30, 1, 1], ['tent', 304, 31, .92],
  ['gasholder', 335, 31], ['tent', 350, 31, .92],
  // дальний круг
  ['mine', 90, 50.5], ['sawmill', 22.5, 46.5], ['foundry', 43, 48], ['beacon', 60, 48.5], ['crates', 67, 42, 1.1], ['crane', 70.5, 45.5], ['crates', 74.5, 43.5, 1, 1.4], ['greenhouse', 113, 46],
  ['cliffmine', 135, 55], ['bunkhouse', 153, 45.5], ['tent', 164.5, 43.6, .92], ['crates', 171.5, 42.8], ['tent', 190, 43.8, .92], ['walldrill', 203, 52.5], ['beacon', 217, 47.5], ['tent', 236, 43.8, .92], ['lift', 248, 54.2],
  ['tent', 259.5, 43.6, .92], ['thumper', 272, 47.8], ['crates', 283, 42, 1, .6], ['tent', 294, 43.6, .92],
  // на плато
  ['landship', 109, 87, 1.1, .12], ['windmill', 22, 93, 1.5], ['windmill', 66, 90, 1.4], ['windmill', 158, 92, 1.5], ['windmill', 192, 90, 1.4], ['windmill', 300, 93, 1.5], ['windmill', 338, 94, 1.45],
];
const GLADES = [[.5, 49.5], [315, 50], [180, 55], [226, 54.5]];   // делянки, где работают люди и «Спруты»
const FOOT = { generator: 10.5, workshop: 6, canteen: 5.4, greenhouse: 5.4, bunkhouse: 5.2, tent: 3.8, heathub: 2.4, crates: 1.9, mine: 8.6, sawmill: 7.2, beacon: 3, cliffmine: 10.5, walldrill: 6.6, thumper: 5.6, foundry: 7.6, landship: 14, lift: 4.6, clock: 3.6, depot: 4.8, gasholder: 5, crane: 3.4, infirmary: 5.2, windmill: 3.2, pipe: 1.4, pipeloop: 1.4, pipevalve: 1.2, road: 0, grate: 0 };
export const footOf = (k) => FOOT[k] ?? 2;
export const DECK = new Set(['road', 'grate']);

// ---------- загрузка: геометрию распаковывает meshopt (WASM), текстуры - Basis (WASM) сразу в формат видеокарты ----------
// Город сначала собирается с мелкими копиями текстур из одного файла, а sharpen() потом подменяет их чёткими
const MAPS = ['color', 'normal', 'orm'], AT_ONCE = 3;
const parse = (K, buf) => new Promise((ok, no) => K.parse(buf, ok, no));
async function loadSmall(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  return (name) => { const [at, len] = index[name]; return buf.slice(4 + n + at, 4 + n + at + len); };
}
/** новая картинка в той же текстуре: материалы и их копии менять не нужно */
function refill(renderer, t, from) {
  t.dispose(); t.image = from.image; t.mipmaps = from.mipmaps; t.format = from.format; t.type = from.type; t.needsUpdate = true; renderer.initTexture(t);
}
export async function loadAssets(renderer, onProgress) {
  const base = import.meta.env.BASE_URL, K = new KTX2Loader().setTranscoderPath(base + 'basis/').detectSupport(renderer), L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), out = {}, tex = {}; let n = 0;
  const stats = fetch(base + 'models/stats.json').then((r) => r.json()), small = loadSmall(base + 'textures/small.bin');
  await Promise.all(CATALOG.map(async ({ key }) => {
    const [g, map, normalMap, orm] = await Promise.all([L.loadAsync(`${base}models/${key}.glb`), ...MAPS.map(async (m) => parse(K, (await small)(`${key}_${m}`)))]);
    map.colorSpace = THREE.SRGBColorSpace; normalMap.colorSpace = orm.colorSpace = THREE.NoColorSpace; for (const t of [map, normalMap, orm]) t.wrapS = t.wrapT = THREE.RepeatWrapping; map.anisotropy = 4;
    out[key] = g.scene; tex[key] = [map, normalMap, orm]; prepare(g.scene, key, { map, normalMap, orm }); onProgress?.(++n / CATALOG.length);
  }));
  const queue = CATALOG.map((c) => c.key);
  /** этот объект сейчас рассматривают: его чёткие текстуры нужны первыми */
  out.first = (key) => { const i = queue.indexOf(key); if (i > 0) queue.unshift(...queue.splice(i, 1)); };
  /** догрузить чёткие текстуры; если какая-то не пришла, у объекта остаётся мелкая */
  out.sharpen = async () => {
    const worker = async () => {
      for (let key; (key = queue.shift());) {
        try { const hi = await Promise.all(MAPS.map((m) => K.loadAsync(`${base}textures/${key}_${m}.ktx2`))); for (const [i, t] of hi.entries()) { refill(renderer, tex[key][i], t); await new Promise(requestAnimationFrame); } }
        catch (e) { console.warn('Чёткие текстуры не загрузились:', key, e); }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker)); K.dispose();
  };
  out.stats = await stats; return out;
}

// ---------- материалы ----------
const GLOWS = [];
const glowDef = {
  glow_window: ['#ff9c3e', `float fl = .86+.14*sin(uTime*2.3+floor(vWP.x*.4)*3.1+floor(vWP.z*.4)*5.7); totalEmissiveRadiance *= fl*(.72+.5*texture2D(uNoise,vWP.xy*.21+vWP.z*.17).r);`],
  glow_lamp: ['#ffbd6e'], glow_eye: ['#ffb12a'],
  glow_ember: ['#ffffff', `float n = texture2D(uNoise,vec2(vWP.x+vWP.z,vWP.y)*.16+vec2(0.,-uTime*.11)).r*.6+texture2D(uNoise,vec2(vWP.x-vWP.z,vWP.y*1.2)*.42+vec2(uTime*.03,-uTime*.2)).g*.4;
    float h = smoothstep(.22,.78,n); totalEmissiveRadiance = mix(vec3(.85,.07,.008),mix(vec3(2.6,.62,.07),vec3(3.6,1.75,.42),smoothstep(.55,1.,h)),h)*uFire*mix(1.15,1.55,uNight);`],
};
/** светящийся материал; opt добавляет, например, кости робота */
export function glowMat(name, opt = {}) {
  const [c, frag] = glowDef[name], m = patch(new THREE.MeshStandardMaterial({ color: '#1a0d06', emissive: c, emissiveIntensity: 1, roughness: .6, side: THREE.DoubleSide }), { detail: false, snow: false, frag, ...opt });
  m.name = name; GLOWS.push(m); return m;
}
export const GLOW = Object.fromEntries(Object.keys(glowDef).map((k) => [k, glowMat(k)]));
const GLASS = new THREE.MeshStandardMaterial({ color: '#8fb5a6', roughness: .12, metalness: .1, transparent: true, opacity: .26, side: THREE.DoubleSide, depthWrite: false, emissive: '#b9c94e', emissiveIntensity: .1 });
export function tickMaterials() {
  const n = U.uNight.value, I = { glow_window: .75 + n * 1.35, glow_lamp: 1 + n * 3, glow_eye: 1.8 + n * 2.6, glow_ember: 1 };
  for (const m of GLOWS) m.emissiveIntensity = I[m.name]; GLASS.emissiveIntensity = .06 + n * .42;
}
const MOVING = new Set(['robot', 'cart', 'airship', 'worker', 'sled', 'walker']);
export const prims = (o) => { const a = []; o.traverse((m) => m.isMesh && a.push(m)); return a; };
const isGlow = (m) => m.material.name.startsWith('glow_');
function prepare(scene, key, tex) {
  const q = new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normalMap, normalScale: new THREE.Vector2(1, -1), aoMap: tex.orm, roughnessMap: tex.orm, metalnessMap: tex.orm, roughness: 1, metalness: .86, envMapIntensity: 1.25, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  q.name = key + '_atlas'; if (key === 'ice') { q.color.set('#9ccbe4'); q.roughness = .55; q.emissive.set('#123244'); q.emissiveIntensity = .55; }
  if (key !== 'worker' && key !== 'robot') patch(q, { detail: !MOVING.has(key) && key[0] !== 't', snow: !(MOVING.has(key) || key === 'generator' || key === 'grate'), clamp: true, lean: key === 'lift' || undefined, sway: key.startsWith('tree') ? 'tree' : key === 'tent' ? 'tent' : undefined });
  scene.updateMatrixWorld(true);
  for (const m of prims(scene)) {
    const nm = m.material.name; m.material = key === 'lift' && GLOW[nm] ? glowMat(nm, { lean: true }) : GLOW[nm] || (nm === 'glass_green' ? GLASS : q);
    rank(m.geometry, key); m.castShadow = m.material === q; m.receiveShadow = m.material === q;
  }
}
/** Сортирует треугольники по вкладу в силуэт: первые идут в тень, затем в дальнюю детализацию, мелочь (заклёпки) в конец */
function rank(g, key) {
  if (g.userData.far) return; const p = g.attributes.position, ix = g.index, n = ix.count / 3, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ar = new Float32Array(n); let sum = 0;
  for (let i = 0; i < n; i++) { a.fromBufferAttribute(p, ix.getX(i * 3)); b.fromBufferAttribute(p, ix.getX(i * 3 + 1)).sub(a); c.fromBufferAttribute(p, ix.getX(i * 3 + 2)).sub(a); sum += ar[i] = b.cross(c).length() / 2; }
  const ord = [...ar.keys()].sort((x, y) => ar[y] - ar[x]), tree = key.startsWith('tree'), [ks, kf] = tree ? [.72, .8] : [.93, .965]; let acc = 0, s = 0, f = 0;
  for (let i = 0; i < n; i++) { acc += ar[ord[i]]; if (acc < sum * ks) s = i + 1; if (acc < sum * kf) f = i + 1; }
  const out = [ord.slice(0, s), ord.slice(s, f), ord.slice(f)].flatMap((q) => q.sort((x, y) => x - y)), arr = new (p.count > 65535 ? Uint32Array : Uint16Array)(n * 3);
  out.forEach((t, i) => { for (let k = 0; k < 3; k++) arr[i * 3 + k] = ix.getX(t * 3 + k); }); g.setIndex(new THREE.BufferAttribute(arr, 1)); g.userData.shadow = s * 3; g.userData.far = f * 3;
}
/** та же геометрия, но рисуются только первые count индексов */
export function slice(g, count) { const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(g.index); q.setDrawRange(0, count); q.boundingSphere = g.boundingSphere; q.boundingBox = g.boundingBox; q.userData = g.userData; return q; }
/** в проходе теней рисовать только крупные треугольники */
export const lightShadow = (m) => { const g = m.geometry, n = g.userData.shadow; if (n) { let keep; m.onBeforeShadow = () => { keep = g.drawRange.count; g.drawRange.count = n; }; m.onAfterShadow = () => { g.drawRange.count = keep; }; } return m; };
/** зеркальная копия по X: для парных деталей без отрицательных матриц */
export function mirrorX(g) {
  const q = g.clone(), p = q.attributes.position, n = q.attributes.normal, ix = q.index; for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); }
  for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } q.userData = g.userData; q.boundingSphere = q.boundingBox = null; return q;
}
export const staticPart = (scene, key) => scene.getObjectByName(`${key}_mesh`);
export function marks(scene, key, re) { scene.updateMatrixWorld(true); const r = []; scene.traverse((o) => { const n = nodeName(o); if (n && !n.endsWith('_mesh') && re.test(n)) r.push({ n, p: o.getWorldPosition(new THREE.Vector3()) }); }); return r; }
/** подвижные узлы модели (и прочие узлы с сеткой, кроме статической части) */
export const mechNodes = (scene, key) => (scene.getObjectByName(key) || scene).children.filter((o) => nodeName(o) && !o.isMesh && !o.name.endsWith('_mesh') && prims(o).length && !/^leg_/.test(nodeName(o)));
/** Общий буфер матриц: сотни механизмов уходят в видеокарту одной отправкой, а не шестьюдесятью */
export const shared = (arr) => { const b = new THREE.InstancedInterleavedBuffer(arr, 16); b.setUsage(THREE.DynamicDrawUsage); return b; };
export const at16 = (buf, from) => new THREE.InterleavedBufferAttribute(buf, 16, from * 16);
const MECH = shared(MEM.mechM.subarray(0, STAGE_MECH * 16));
const view = (arr, from, n, dyn = true) => { const a = new THREE.InstancedBufferAttribute(arr.subarray(from * 16, (from + n) * 16), 16); if (dyn) a.setUsage(THREE.DynamicDrawUsage); return a; };
/** инстансы поверх памяти ядра */
export function instanced(geo, mat, arr, from, n, o = {}) {
  const im = new THREE.InstancedMesh(geo, mat, 1); im.instanceMatrix = o.attr || view(arr, from, n, o.dynamic !== false); im.count = n; im.frustumCulled = false; im.castShadow = !!o.shadow; im.receiveShadow = !mat.name.startsWith('glow_'); im.matrixAutoUpdate = false; return im;
}

/** Механизмы одного типа: каждый узел - один InstancedMesh на все экземпляры. Матрицы считает WASM */
export function buildMech(group, S, key, mats, seed = (i) => i * .37 % 1) {
  const res = {}; for (const node of mechNodes(S, key)) {
    const big = (p) => { p.geometry.computeBoundingSphere(); return p.geometry.boundingSphere.radius > 1; };   // мелкие шестерни тень не отбрасывают
    const from = allocMech(mats.length); mats.forEach((m, i) => putMech(from + i, m.elements, node, seed(i))); const attr = at16(MECH, from); res[nodeName(node)] = { from };
    for (const p of prims(node)) group.add(lightShadow(instanced(p.geometry, p.material, MEM.mechM, from, mats.length, { attr, shadow: p.castShadow && big(p) })));
  } return res;
}
/** подвижные узлы как препятствия для камеры */
export const mechSolids = (S, key, res, n) => mechNodes(S, key).map((o) => ({ src: 1, from: res[nodeName(o)].from, n, geos: prims(o).map((p) => p.geometry), rule: key === 'lift' ? 1 : 0 }));
export const touchMech = () => { MECH.needsUpdate = true; };
export const setMechBase = (i, el) => MEM.mech.set(el, i * DIM.MF);

// ---------- город ----------
const Y = new THREE.Vector3(0, 1, 0);
export function buildCity(A) {
  const g = new THREE.Group(), smoke = [], lights = [], sparks = [], pick = [], beams = [], boiler = { nodes: [], parts: [] }, solids = [], proxies = new THREE.Group(), by = {}; proxies.visible = false;
  const mat = (x, y, z, ry, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, ry), new THREE.Vector3(s, s, s));
  for (const [key, deg, r, s = 1, rot = 0] of PLACES) {
    const p = polar(deg, r); p.y = r > FLOOR + 5 ? surfaceY(p.x, p.z) - .25 : groundY(p.x, p.z) * (r > 40 ? .8 : 1);
    (by[key] ||= []).push({ key, p, ry: r ? Math.atan2(-p.x, -p.z) + rot : 0, s, deg, r });
  }
  // паропроводы: стояк, прямая, петля над улицей, прямая, стояк
  const pipeLine = [];
  for (const [deg, side] of MAINS) {
    const d = polar(deg, 1), n = new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(-side * 2.75 * -1), ry = Math.atan2(-d.x, -d.z); pipeLine.push([d, n]);
    for (const [key, r, mir] of [['pipevalve', 15.7], ['pipe', 19.25], ['pipeloop', 25], ['pipe', 30.75], ['pipevalve', 34.3, 1]]) { const p = d.clone().multiplyScalar(r).add(n); p.y = groundY(p.x, p.z); (by[key] ||= []).push({ key, p, ry: ry + (mir ? Math.PI : 0), s: 1, mir }); }
  }
  const nearPipe = (p) => pipeLine.some(([d, n]) => { const t = p.x * d.x + p.z * d.z; return t > 14 && t < 36 && Math.hypot(p.x - d.x * t - n.x, p.z - d.z * t - n.z) < 1.5; });
  // мостовые: кольца и лучи, часть секций - тёплые решётки
  by.road = []; by.grate = []; const deck = (p, ry, hot, i) => { p.y = groundY(p.x, p.z) + (i % 2) * .008; const k = hot ? 'grate' : 'road'; by[k].push({ key: k, p, ry: ry + (i % 3 === 1 ? Math.PI : 0), s: 1 }); };
  RINGS.forEach((r, q) => { const n = Math.round(Math.PI * 2 * r / 2.12), ev = [3, 9, 15][q]; for (let i = 0; i < n; i++) { const a = i * 360 / n + 360 / n / 2, p = polar(a, r); deck(p, a * D2R, i % ev === 1, i); } });
  for (const [d, end] of Object.entries(RAYS)) for (const [a, b] of [[14.95, 23.05], [26.95, 35.05], [38.95, end]]) { const n = Math.round((b - a) / 2.05); for (let i = 0; i < n; i++) deck(polar(+d, a + (i + .5) * (b - a) / n), +d * D2R + Math.PI / 2, a < 20 && i === 1, i); }
  // фонари вдоль дорог
  by.lamp = [];
  for (const [r, n, o, k] of [[15.4, 8, 0, 7], [27.3, 16, 0, 5.4], [40.6, 14, 12, 4]]) for (let i = 0; i < n; i++) {
    const deg = i * 360 / n + o + k; if (Math.abs(((deg % 360) + 360) % 360 - 90) < 5 && r > 30) continue;
    const p = polar(deg, r); if (nearPipe(p) || PLACES.some(([kk, d, rr]) => rr && polar(d, rr).distanceTo(p) < footOf(kk) * .85)) continue;
    p.y = groundY(p.x, p.z); by.lamp.push({ key: 'lamp', p, ry: Math.atan2(p.x, p.z) + Math.PI, s: 1 });
  }
  // мёртвый лес
  const rnd = mulberry(99); by.tree_a = []; by.tree_b = [];
  const free = (p, d) => !PLACES.some(([k, dg, r]) => polar(dg, r).distanceTo(p) < footOf(k) + d) && !(Math.abs(((Math.atan2(-p.z, p.x) / D2R + 360) % 45)) * D2R * p.length() < 2.4 && p.length() < 51);
  const tree = (deg, r, big = 1) => { const p = polar(deg, r); if (!free(p, .6) || (r < FLOOR && GLADES.some(([d, q]) => polar(d, q).distanceTo(p) < 5.6))) return; p.y = surfaceY(p.x, p.z) - .1; const k = rnd() < .6 ? 'tree_a' : 'tree_b'; by[k].push({ key: k, p, ry: rnd() * 6.28, s: (.75 + rnd() * .6) * big }); };
  for (let i = 0; i < 170; i++) tree(-62 + rnd() * 78, 40.5 + Math.sqrt(rnd()) * 18);
  for (let i = 0; i < 26; i++) tree(262 + rnd() * 32, 47 + rnd() * 10);
  for (let i = 0; i < 22; i++) tree(150 + rnd() * 70, 50.5 + rnd() * 7, .85);
  for (let i = 0; i < 90; i++) tree(rnd() * 360, 78 + rnd() * 46, 1.1);
  // торосы
  by.ice = [];
  for (let i = 0; i < 64; i++) { const deg = rnd() * 360, r = i < 38 ? 55.5 + rnd() * 4.5 : 75 + rnd() * 14; const p = polar(deg, r); if (!free(p, 2.5)) continue; p.y = surfaceY(p.x, p.z) - .3; by.ice.push({ key: 'ice', p, ry: rnd() * 6.28, s: r > 70 ? .8 + rnd() * 1.3 : .6 + rnd() * .9 }); }

  // --- раскладка по партиям: видимость и детализацию каждого экземпляра выбирает WASM ---
  const kinds = { generator: 'big', workshop: 'coal', mine: 'coal', canteen: 'coal', bunkhouse: 'coal', sawmill: 'coal', foundry: 'coal', cliffmine: 'coal', thumper: 'coal', walldrill: 'coal', depot: 'coal', infirmary: 'coal' };
  const LOD = { tree_a: 58, tree_b: 58, lamp: 34, crates: 34, road: 32, grate: 32, tent: 44, pipe: 38, pipeloop: 42, pipevalve: 30, ice: 60, generator: 95, landship: 90, cliffmine: 80 }, glow = {}, batches = []; let top = 0;
  const addBatch = (key, list, mir) => {
    const S = A[key], st = staticPart(S, key), mats = list.map((l) => mat(l.p.x, l.p.y, l.p.z, l.ry, l.s)); if (!list.length || !st) return mats;
    const body = DECK.has(key) ? null : { src: 0, from: 0, n: mats.length, geos: [], rule: key === 'lift' ? 1 : 0 }; if (body) solids.push(body);   // во что упирается камера: корпус, стёкла и окна
    for (const m of prims(st)) {
      const geo = mir ? mirrorX(m.geometry) : m.geometry; body?.geos.push(geo);
      if (isGlow(m)) { const e = glow[m.material.name + (key === 'lift' ? '|lift' : '')] ||= Object.assign([], { mat: m.material }); mats.forEach((x) => e.push([geo, x])); continue; }   // фуникулёр ложится вместе со стеной, поэтому его огни отдельно
      if (m.material === GLASS) { const im = new THREE.InstancedMesh(geo, GLASS, mats.length); mats.forEach((x, i) => im.setMatrixAt(i, x)); im.renderOrder = 3; g.add(im); continue; }
      const n = mats.length, from = top, i = batches.length; top += n; if (top > DIM.STAT || i >= DIM.BATCH) throw new Error('построек больше, чем мест в ядре'); geo.computeBoundingSphere(); const bs = geo.boundingSphere, c = new THREE.Vector3();
      mats.forEach((x, k) => { MEM.statM.set(x.elements, (from + k) * 16); c.copy(bs.center).applyMatrix4(x); MEM.statS.set([c.x, c.y, c.z, bs.radius * list[k].s], (from + k) * 4); });
      MEM.batch.set([from, n, LOD[key] || 60, 0, 0, 0], i * 6); if (body) body.from = from;
      const near = instanced(geo, m.material, MEM.near, from, n), far = instanced(slice(geo, geo.userData.far), m.material, MEM.far, from, n), sh = instanced(slice(geo, geo.userData.shadow), m.material, MEM.statM, from, n, { shadow: !DECK.has(key), dynamic: false });
      sh.userData = { key, list, gen: key === 'generator' }; near.count = far.count = 0; g.add(near, far); if (!DECK.has(key)) proxies.add(sh); pick.push(sh); batches.push([near, far]); if (key === 'generator') boiler.parts.push(near, far);
    } return mats;
  };
  for (const [key, all] of Object.entries(by)) {
    const S = A[key], groups = [all.filter((l) => !l.mir), all.filter((l) => l.mir)], mk = marks(S, key, /^(smoke|steam|light|spark|fire)/);
    groups.forEach((list, mir) => {
      const mats = addBatch(key, list, mir); if (!list.length) return;
      if (!mir) { const holder = new THREE.Group(); const m = buildMech(holder, S, key, mats, (i) => (i * .37) % 1 + (key === 'mine' ? .1 : 0)); if (key === 'generator') { holder.userData.gen = true; boiler.parts.push(...holder.children); boiler.nodes.push(...Object.values(m).map((q) => q.from)); } if (holder.children.length) g.add(holder); solids.push(...mechSolids(S, key, m, mats.length)); if (m.yaw_head) mats.forEach((_, i) => beams.push(m.yaw_head.from + i)); }
      list.forEach((l, i) => { for (const { n, p } of mk) {
        const w = p.clone(); if (mir) w.x *= -1; w.applyMatrix4(mats[i]);
        if (n.startsWith('smoke')) smoke.push({ p: w, kind: kinds[key] || 'puff', ...(key === 'landship' ? { size: [.6, 3.6], rise: 7 } : {}) });
        else if (n.startsWith('steam')) { if (key === 'grate' && i % 2) continue; smoke.push({ p: w, kind: 'steam', ...(key === 'canteen' ? { size: [.4, 2.4], n: 14, rise: 6 } : key === 'grate' ? { size: [.3, 1.5], n: 6, rise: 2.2, op: .22 } : {}) }); }
        else if (n.startsWith('light')) lights.push({ x: w.x, y: w.y, z: w.z, s: key === 'lamp' ? 1 : key === 'greenhouse' ? 0 : .9, key });
        else if (n.startsWith('spark')) sparks.push(w);
      } });
    });
  }
  g.add(proxies);
  /** форсаж: шестерни и поршни котла крутятся быстрее остальных (вызывать после общего расчёта механики), а корпус дрожит */
  const strain = (t, dt, wn) => {
    const f = U.uForce.value; if (f < .002 && !boiler.on) return; boiler.on = f >= .002; const jet = U.uJet.value, a = boiler.on ? f * .035 : 0;
    for (const i of boiler.nodes) W.mech(i, 1, t + jet, dt * f * 2.6, wn);
    for (const m of boiler.parts) { m.matrix.setPosition(a * Math.sin(t * 61), a * .6 * Math.sin(t * 83 + 1), a * Math.sin(t * 71 + 2)); m.matrixWorldNeedsUpdate = true; }
  };
  // всё светящееся статичное - одной сеткой на материал
  for (const list of Object.values(glow)) {
    let nv = 0, ni = 0; for (const [q] of list) { nv += q.attributes.position.count; ni += q.index.count; } const P = new Float32Array(nv * 3), R = new Float32Array(nv * 3), I = new Uint32Array(ni), v = new THREE.Vector3(), nm3 = new THREE.Matrix3(); let a = 0, b = 0;
    for (const [q, x] of list) { nm3.getNormalMatrix(x); const p = q.attributes.position, r = q.attributes.normal, ix = q.index; for (let i = 0; i < ix.count; i++) I[b++] = ix.getX(i) + a; for (let i = 0; i < p.count; i++, a++) { v.fromBufferAttribute(p, i).applyMatrix4(x).toArray(P, a * 3); v.fromBufferAttribute(r, i).applyMatrix3(nm3).normalize().toArray(R, a * 3); } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('normal', new THREE.BufferAttribute(R, 3)); q.setIndex(new THREE.BufferAttribute(I, 1)); const m = new THREE.Mesh(q, list.mat); m.frustumCulled = false; g.add(m);
  }
  // рельсы: от шахты к генератору и от скалы к внешнему кольцу
  const steel = patch(new THREE.MeshStandardMaterial({ color: '#6d6a68', roughness: .45, metalness: .8 }), {}), wood = patch(new THREE.MeshStandardMaterial({ color: '#4a382a', roughness: .9 }), {});
  const railM = [], tieM = [], stopM = []; for (const [deg, a, b] of [[90, 12.1, 45.5], [135, 41.4, 48.8]]) {
    const ry = (deg - 90) * D2R, d = polar(deg, 1), n = new THREE.Vector3(-d.z, 0, d.x), c = d.clone().multiplyScalar((a + b) / 2); for (const x of [-.55, .55]) { const p = c.clone().addScaledVector(n, x); railM.push(mat(p.x, .2, p.z, ry).multiply(new THREE.Matrix4().makeScale(1, 1, b - a))); }
    for (let r = a + .3; r < b; r += .72) { const p = d.clone().multiplyScalar(r); tieM.push(mat(p.x, .1, p.z, ry + (rnd() - .5) * .08)); } const e = d.clone().multiplyScalar(a - .1); stopM.push(mat(e.x, .45, e.z, ry));
  }
  for (const [geo, mt, l] of [[new THREE.BoxGeometry(.12, .14, 1), steel, railM], [new THREE.BoxGeometry(1.9, .1, .34), wood, tieM], [new THREE.BoxGeometry(1.8, .7, .3), wood, stopM]]) { const im = new THREE.InstancedMesh(geo, mt, l.length); l.forEach((x, i) => im.setMatrixAt(i, x)); im.receiveShadow = true; g.add(im); }
  // растяжки от галереи к фонарям - одной сеткой
  const cab = [], up = new THREE.Vector3();
  by.lamp.filter((l) => { const r = Math.hypot(l.p.x, l.p.z); return r > 20 && r < 30; }).forEach((l) => {
    const a = Math.atan2(l.p.z, l.p.x), A0 = new THREE.Vector3(Math.cos(a) * 6.3, 15.3, Math.sin(a) * 6.3), B0 = l.p.clone().setY(l.p.y + 3.8), pts = [];
    for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push(up.lerpVectors(A0, B0, t).clone().setY(THREE.MathUtils.lerp(A0.y, B0.y, t) - Math.sin(Math.PI * t) * 2.2)); }
    cab.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, .035, 3));
  });
  const cp = [], ci = []; for (const c of cab) { const o = cp.length / 3; cp.push(...c.attributes.position.array); for (const i of c.index.array) ci.push(i + o); } const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setIndex(ci); cg.computeVertexNormals(); g.add(new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: '#17181b', roughness: .7 })));

  // вагонетки: две на главном пути, третья ныряет в скалу
  const cartM = new Float32Array(3 * 16), cattr = view(cartM, 0, 3), cm = [0, 1, 2].map(() => new THREE.Matrix4()), carts = [0, 1, 2].map(() => ({ p: new THREE.Vector3(), z: 0 })); for (const m of prims(staticPart(A.cart, 'cart'))) g.add(lightShadow(instanced(m.geometry, m.material, cartM, 0, 3, { attr: cattr, shadow: m.castShadow })));
  const cmech = buildMech(g, A.cart, 'cart', cm); solids.push({ src: 2, from: 2, n: 3, geos: prims(staticPart(A.cart, 'cart')).map((p) => p.geometry), rule: 0 }, ...mechSolids(A.cart, 'cart', cmech, 3)); const d135 = polar(135, 1), e = (x) => x * x * (3 - 2 * x), phase = (c, T1, T2, T3, a, b) => c < T1 ? THREE.MathUtils.lerp(a, b, e(c / T1)) : c < T2 ? b : c < T3 ? THREE.MathUtils.lerp(b, a, e((c - T2) / (T3 - T2))) : a;
  const cart = (t, dt) => {
    const z = -phase(t % 44, 15, 20, 37, 42.2, 14), q = phase(t % 30, 9, 14, 23, 63, 43.4), pos = [z, z - 2.95, q];
    carts.forEach((k, i) => { const v = dt ? (pos[i] - k.z) / dt : 0; k.z = pos[i]; if (i < 2) { k.p.set(0, .27, pos[i]); cm[i].makeTranslation(k.p.x, k.p.y, k.p.z); } else { k.p.copy(d135).multiplyScalar(q).setY(.27); cm[i].makeRotationY(Math.PI / 4).setPosition(k.p); } cm[i].toArray(cartM, i * 16); for (const m of Object.values(cmech)) { setMechBase(m.from + i, cm[i].elements); MEM.mech[(m.from + i) * DIM.MF + 25] = Math.abs(v) < 20 ? v / .38 * (i < 2 ? 1 : -1) : 0; } }); cattr.needsUpdate = true;
  };
  // состав стоит далеко от внешнего кольца: «Мамонту» можно переходить рельсы
  const railFree = (t) => { const c = t % 44; return c > 6.5 && c < 14; };

  // Постройки отбрасывают тень упрощёнными копиями: они видны только на время прохода теней
  const trig = new THREE.Mesh(new THREE.PlaneGeometry(.01, .01), new THREE.MeshBasicMaterial()); trig.geometry.setDrawRange(0, 0); trig.frustumCulled = false; trig.castShadow = true; trig.onBeforeShadow = () => { proxies.visible = true; }; g.children.unshift(trig); trig.parent = g;

  // --- отсечение ---
  const fr = new THREE.Frustum(), pv = new THREE.Matrix4();
  const cull = (cam) => {
    fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); fr.planes.forEach((p, i) => { MEM.planes[i * 4] = p.normal.x; MEM.planes[i * 4 + 1] = p.normal.y; MEM.planes[i * 4 + 2] = p.normal.z; MEM.planes[i * 4 + 3] = p.constant; });
    if (W.cull(batches.length, cam.position.x, cam.position.y, cam.position.z)) batches.forEach(([a, b], i) => { if (!MEM.batch[i * 6 + 5]) return; a.count = MEM.batch[i * 6 + 3]; b.count = MEM.batch[i * 6 + 4]; a.visible = a.count > 0; b.visible = b.count > 0; a.instanceMatrix.needsUpdate = b.instanceMatrix.needsUpdate = true; });
  };
  return { group: g, by, smoke, lights, sparks, pick, beams, solids, cart, carts, cartM, strain, cull, proxies, trig, railFree, frustum: fr };
}

// ---------- маска земли: R дороги, G контактные тени, B световые пятна ----------
export function buildMask(city) {
  const S = 1536, K = S / 128, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.globalCompositeOperation = 'lighter'; x.translate(S / 2, S / 2); x.scale(K, K);
  const arc = (r, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); };
  for (const r of RINGS) for (const [w, a] of [[4.6, .22], [3.4, .3], [2.2, .3]]) arc(r, w, `rgba(255,0,0,${a})`);
  for (let k = 0; k < 8; k++) { const d = polar(k * 45, 1), r1 = k === 2 ? 46 : k === 3 ? 52 : [0, 7].includes(k) ? 51 : [4, 5].includes(k) ? 56 : 38; for (const [w, a] of [[4, .2], [2.8, .3], [1.8, .3]]) { x.strokeStyle = `rgba(255,0,0,${a})`; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(d.x * 9, d.z * 9); x.lineTo(d.x * r1, d.z * r1); x.stroke(); } }
  const blob = (px, pz, r, col, a, p = .4) => { const gr = x.createRadialGradient(px, pz, r * p, px, pz, r); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); x.fillStyle = gr; x.beginPath(); x.arc(px, pz, r, 0, 7); x.fill(); };
  for (const [key, l] of Object.entries(city.by)) for (const o of l) {
    if (key === 'ice' || key === 'lamp' || DECK.has(key) || Math.hypot(o.p.x, o.p.z) > 64) continue;
    const f = footOf(key) * o.s; if (key.startsWith('tree')) { blob(o.p.x, o.p.z, 1.4, '0,255,0', .35, 0); continue; }
    blob(o.p.x, o.p.z, f * 1.35, '255,0,0', .5, .5); blob(o.p.x, o.p.z, f * 1.12, '0,255,0', .85, .62);
    if (o.r) { const d = o.p.clone().setLength(1); x.strokeStyle = 'rgba(255,0,0,.4)'; x.lineWidth = 1.7; x.beginPath(); x.moveTo(o.p.x, o.p.z); const rr = [...RINGS].reverse().find((q) => q < o.r) || 13; x.lineTo(d.x * rr, d.z * rr); x.stroke(); }
  }
  for (const l of city.lights) blob(l.x, l.z, l.key === 'lamp' ? 6.2 : l.key === 'beacon' ? 3 : 4.4, '0,0,255', l.key === 'lamp' ? .62 : .5, 0);
  const c2 = document.createElement('canvas'); c2.width = c2.height = S; const y = c2.getContext('2d'); y.filter = 'blur(9px)'; y.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c2); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
