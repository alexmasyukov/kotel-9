// Камера как в стратегиях: WASD и левая кнопка двигают карту, Q/E и правая поворачивают, R/F наклоняют, колесо приближает
import * as THREE from 'three';
import { U, cutOf } from './env.js';

const KEYS = { KeyW: 'KeyW', KeyA: 'KeyA', KeyS: 'KeyS', KeyD: 'KeyD', KeyQ: 'KeyQ', KeyE: 'KeyE', KeyR: 'KeyR', KeyF: 'KeyF', ArrowUp: 'KeyW', ArrowLeft: 'KeyA', ArrowDown: 'KeyS', ArrowRight: 'KeyD' };
const LIMIT = 56, SLIP = 4, PLANE = 7.5;   // дальше стен впадины не уезжаем; сдвиг до 4 px считаем щелчком; PLANE - высота точки взгляда
export const TILT = [5, 85];   // пределы наклона в градусах: 0 - вдоль земли, 90 - отвесно вниз
const D = Math.PI / 180;

export class Rts {
  /** on.active() - можно ли управлять, on.use('move' | 'turn') - человек взял камеру в руки, on.key(code, down) - для подсветки подсказки */
  constructor(camera, controls, canvas, solid, on) {
    Object.assign(this, { camera, controls, canvas, solid, on, pos: camera.position.clone(), lean: 0, goal: null, grip: false, stop: '', free: 9, held: new Set(), fast: false, vel: new THREE.Vector2(), drag: new THREE.Vector2(), spin: 0, ptr: new Map(), calm: matchMedia('(prefers-reduced-motion:reduce)').matches });
    controls.enablePan = false; controls.minPolarAngle = (90 - TILT[1]) * D; controls.maxPolarAngle = (90 - TILT[0]) * D; controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }; controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
    addEventListener('keydown', (e) => {
      this.fast = e.shiftKey; const k = KEYS[e.code]; if (!k || e.metaKey || e.ctrlKey || e.altKey || !on.active() || e.target.closest?.('input,textarea') || (e.code[0] === 'A' && e.code[1] === 'r' && e.target.closest?.('[role=radio],[role=slider]'))) return;
      e.preventDefault(); this.held.add(e.code); on.key(k, true);
    });
    addEventListener('keyup', (e) => { this.fast = e.shiftKey; if (this.held.delete(e.code)) on.key(KEYS[e.code], this.is(KEYS[e.code])); });
    addEventListener('blur', () => this.release()); document.addEventListener('visibilitychange', () => this.release());
    canvas.addEventListener('pointerdown', (e) => { if (!on.active()) return; this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, pan: e.pointerType === 'touch' || e.button === 0, live: false }); this.vel.set(0, 0); });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p) return;
      if (!p.live) { if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < SLIP) return; p.live = true; p.x = e.clientX; p.y = e.clientY; on.use(p.pan && this.ptr.size === 1 ? 'move' : 'turn'); return; }
      if (p.pan && this.ptr.size === 1) { const a = this.ground(p.x, p.y), ax = a.x, az = a.z, b = this.ground(e.clientX, e.clientY); this.drag.x += ax - b.x; this.drag.y += az - b.z; } p.x = e.clientX; p.y = e.clientY;
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, (e) => { this.ptr.delete(e.pointerId); });
    this.a = new THREE.Vector3(); this.off = new THREE.Vector3(); this.s0 = new THREE.Spherical(); this.s1 = new THREE.Spherical();
  }
  is(k) { for (const c of this.held) if (KEYS[c] === k) return true; return false; }
  release() { for (const c of this.held) this.on.key(KEYS[c], false); this.held.clear(); this.fast = false; this.ptr.clear(); }
  /** точка земли под курсором относительно камеры: за неё и тащим карту */
  ground(x, y) { const c = this.camera, d = this.a.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, .5).unproject(c).sub(c.position).normalize(), dy = Math.max(.22, -d.y), T = this.controls.target; return d.multiplyScalar(Math.max(4, c.position.y - (T.y > 13 ? T.y - 8 : 0)) / dy); }
  get dist() { return this.camera.position.distanceTo(this.controls.target); }
  /** 0 - камера отведена до упора, 1 - вплотную */
  get zoom() { const { minDistance: a, maxDistance: b } = this.controls; return Math.min(1, Math.max(0, (b - this.dist) / (b - a))); }
  /** угол наклона камеры в градусах */
  get tilt() { const T = this.controls.target, P = this.camera.position; return Math.atan2(P.y - T.y, Math.hypot(P.x - T.x, P.z - T.z)) / D; }
  /** плавно наклонить до deg; grip - человек держит рычаг шкалы */
  tiltTo(deg, grip = false) { this.goal = Math.min(TILT[1], Math.max(TILT[0], deg)); this.grip = grip; this.on.use('turn'); }
  /** carry - на сколько сместился объект, за которым следим; fly - идёт перелёт, камерой управляет он */
  update(dt, carry, fly) {
    const T = this.controls.target, P = this.camera.position, off = this.off, S = this.solid, s0 = this.s0, s1 = this.s1;
    if (fly) { this.controls.update(dt); this.pos.copy(P); this.stop = ''; return; }
    // мышь поворачивает камеру между кадрами: запоминаем, на сколько, и возвращаемся туда, где камера стояла
    s1.setFromVector3(off.subVectors(P, T)); s0.setFromVector3(off.subVectors(this.pos, T)); let dth = s1.theta - s0.theta, dph = s1.phi - s0.phi, zoom = s1.radius / s0.radius; P.copy(this.pos);
    if (carry) { S.slide(P, T, carry.x, carry.z, false); P.y += carry.y; T.add(carry); }
    off.subVectors(P, T); const flat = Math.hypot(off.x, off.z) || 1, fx = -off.x / flat, fz = -off.z / flat;
    const ax = this.is('KeyD') - this.is('KeyA'), ay = this.is('KeyW') - this.is('KeyS'), turn = this.is('KeyQ') - this.is('KeyE'), tip = this.is('KeyR') - this.is('KeyF'), n = Math.hypot(ax, ay) || 1, sp = Math.min(70, 7 + off.length() * .5) * (this.fast ? 2 : 1) / n;
    if (ax || ay) this.on.use('move'); if (turn || tip) this.on.use('turn');
    // клавиши разгоняются плавно, а после броска мышью карта чуть проезжает по инерции
    const held = [...this.ptr.values()].some((p) => p.live && p.pan), keys = ax || ay, k = 1 - Math.exp(-dt * (held ? 22 : keys ? 9 : 7));
    if (held) { this.vel.x += (this.drag.x / dt - this.vel.x) * k; this.vel.y += (this.drag.y / dt - this.vel.y) * k; } else { this.vel.x += ((fx * ay - fz * ax) * sp - this.vel.x) * k; this.vel.y += ((fz * ay + fx * ax) * sp - this.vel.y) * k; if (this.calm && !keys) this.vel.set(0, 0); }
    let dx = held ? this.drag.x : this.drag.x + this.vel.x * dt, dz = held ? this.drag.y : this.drag.y + this.vel.y * dt; this.drag.set(0, 0);
    if (Math.abs(dx) + Math.abs(dz) > 1e-4) {
      // после осмотра высоких мест возвращаем точку взгляда вниз по лучу зрения: картинка не меняется, а ход остаётся в одной плоскости
      if (T.y > 13) { off.subVectors(T, P).normalize(); if (off.y < -.1) T.copy(P).addScaledVector(off, Math.min(this.controls.maxDistance - 1, (P.y - PLANE) / -off.y)); }
      let x = T.x + dx, z = T.z + dz; const r = Math.hypot(x, z), R = Math.max(LIMIT, Math.min(r, Math.hypot(T.x, T.z))); if (r > R) { x *= R / r; z *= R / r; }
      if (S.slide(P, T, x - T.x, z - T.z) && !held && !keys) this.vel.set(0, 0);
    }
    S.yield(P, T, !carry);
    // повороты складываем в одно желаемое положение и идём к нему до первого касания
    this.spin += (turn * 1.6 - this.spin) * (1 - Math.exp(-dt * 9)); if (!turn && Math.abs(this.spin) < 1e-3) this.spin = 0;
    this.lean += (tip * .85 - this.lean) * (1 - Math.exp(-dt * 9)); if (!tip && Math.abs(this.lean) < 1e-3) this.lean = 0;
    s0.setFromVector3(off.subVectors(P, T)); s1.copy(s0); s1.theta += dth + this.spin * dt; s1.radius *= zoom; s1.phi += dph - this.lean * dt;
    if (tip || Math.abs(dph) > 1e-5) this.goal = null;
    if (this.goal !== null) { const g = (90 - this.goal) * D - s0.phi; s1.phi = s0.phi + g * (this.calm ? 1 : 1 - Math.exp(-dt * 14)); if (Math.abs(g) < 5e-4 && !this.grip) this.goal = null; }
    s1.phi = Math.min(this.controls.maxPolarAngle, Math.max(this.controls.minPolarAngle, s1.phi)); const base = this.pos.copy(P);
    P.setFromSpherical(s1).add(T); this.controls.update(dt); s1.setFromVector3(off.subVectors(P, T)); P.copy(base);
    this.stop = S.turn(P, T, s1); if (this.stop.includes('phi') && !this.grip) this.goal = null;
    // облёт упёрся: поднимаемся над препятствием и летим дальше, а если выше некуда, разворачиваемся. Зажаты с двух сторон - облёт выключается
    this.free += dt;
    if (this.controls.autoRotate && this.stop.includes('theta')) { if (this.tilt < TILT[1] - 5 && !this.stop.includes('phi')) this.goal = this.tilt + 3; else if (this.free < 1) this.on.use('turn'); else { this.controls.autoRotateSpeed *= -1; this.free = 0; } }
    this.pos.copy(P); this.camera.lookAt(T);
  }
  /** какой край ледника опустить: тот, что между камерой и городом */
  cut() { cutOf(this.camera.position, this.controls.target, U.uCut.value); }
}
