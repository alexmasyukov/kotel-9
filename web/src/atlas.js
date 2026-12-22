// Интерфейс вкладки «Карта объектов»: план, список с миниатюрами и карточка объекта
import * as THREE from 'three';
import { CATALOG } from './city.js';
import { buildPlan } from './catalog.js';
import { $, press } from './dom.js';

const nf = new Intl.NumberFormat('ru-RU'), W = 448, H = 336;   // W, H - размер кадра миниатюры
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const entry = (key) => CATALOG.find((c) => c.key === key);

export class Atlas {
  /** open() - показать вкладку, find(key) - показать объект в городе, restore() - вернуть размеры после съёмки миниатюр */
  constructor(A, stage, renderer, { city, ter }, on) {
    Object.assign(this, { A, stage, renderer, on, list: $('#list'), shot: false }); const v = new THREE.Vector3();
    this.plan = buildPlan($('#plan'), city, (a) => { ter.wallPoint(a, .1, v); return Math.hypot(v.x, v.z); }, (k) => this.inspect(k), $('#hint'));
    for (const c of CATALOG) this.list.append(this.card(c));
    $('#i-wire').onclick = () => { stage.setWire(!stage.wire); press('#i-wire', stage.wire); };
    $('#i-spin').onclick = () => press('#i-spin', stage.ctl.autoRotate = !stage.ctl.autoRotate);
    $('#i-find').onclick = () => on.find(stage.key_);
  }
  card(c) {
    const li = document.createElement('li'), b = document.createElement('button'), cv = document.createElement('canvas'); cv.width = W / 2; cv.height = H / 2;
    b.append(cv, c.title); b.dataset.k = c.key; b.onclick = () => this.inspect(c.key); li.append(b); return li;
  }
  inspect(k) {
    this.on.open(); this.A.first(k); this.stage.show(k); this.plan.select(k); this.list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', b.dataset.k === k));
    const c = entry(k), s = this.A.stats[k], fact = (id, n, unit) => { $(id).innerHTML = `${nf.format(n)} <small>${unit}</small>`; };
    $('#info h2').textContent = c.title; $('#info .d').textContent = c.text; fact('#i-src', s.source_tris, 'тр.'); fact('#i-web', s.web_tris, 'тр.'); fact('#i-kb', s.kb, 'КБ');
  }
  enter() { if (!this.stage.cur) this.inspect('generator'); this.thumbs(); }
  /** миниатюры снимаем один раз, по одной, чтобы вкладка не замирала */
  async thumbs() { if (this.shot) return; this.shot = true; await wait(60); for (const c of CATALOG) { this.shoot(c.key); await wait(24); } }
  shoot(key) {
    const { stage, renderer: r } = this, { cam, ctl, base, cur } = stage, o = stage.build(key, true), size = r.getSize(new THREE.Vector2()), ratio = r.getPixelRatio();
    const was = { pos: cam.position.clone(), target: ctl.target.clone(), near: cam.near, far: cam.far, base: base.scale.clone(), min: ctl.minDistance, max: ctl.maxDistance };
    if (cur) cur.g.visible = false; stage.scene.add(o.g); cam.clearViewOffset(); cam.aspect = W / H; stage.fitK = 0; stage.fit(o.box); o.upd.forEach((f) => f(2.2, .016));
    stage.enter(); r.setRenderTarget(null); r.setPixelRatio(1); r.setSize(Math.max(W, size.x), Math.max(H, size.y), false); r.setViewport(0, 0, W, H); r.setScissor(0, 0, W, H); r.setScissorTest(true); r.render(stage.scene, cam);
    const cv = this.list.querySelector(`[data-k=${key}] canvas`), dom = r.domElement; cv.getContext('2d').drawImage(dom, 0, dom.height - H, W, H, 0, 0, cv.width, cv.height);
    r.setScissorTest(false); r.setPixelRatio(ratio); r.setSize(size.x, size.y, false); stage.leave(); stage.scene.remove(o.g); if (cur) cur.g.visible = true;
    cam.position.copy(was.pos); ctl.target.copy(was.target); cam.near = was.near; cam.far = was.far; base.scale.copy(was.base); ctl.minDistance = was.min; ctl.maxDistance = was.max; this.on.restore();
  }
}

/** место модели на экране: рядом со списком на широком окне, между шапкой и карточкой на узком */
export function layoutStage(stage, w, h) {
  const { cam } = stage, side = Math.min(470, w * .4), top = 112; let ox, oy; cam.aspect = w / h;
  if (w <= 860) { const bottom = h * .63 - 8 - ($('.info').offsetHeight || 130); ox = 0; oy = h / 2 - (top + bottom) / 2; stage.fitK = 1; stage.vK = Math.max(.22, (bottom - top) / h * 1.12); }
  else { ox = -side * .42; oy = 74; stage.fitK = (w - side) / w * 1.05; stage.vK = (h - 250) / h; }
  cam.setViewOffset(w, h, ox, oy, w, h); cam.updateProjectionMatrix();
}
