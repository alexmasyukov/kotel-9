// Камера как в стратегиях: WASD и левая кнопка двигают карту, Q/E и правая поворачивают, колесо приближает
import * as THREE from 'three';
import { surfaceY } from './terrain.js';

const KEYS = { KeyW: 'KeyW', KeyA: 'KeyA', KeyS: 'KeyS', KeyD: 'KeyD', KeyQ: 'KeyQ', KeyE: 'KeyE', ArrowUp: 'KeyW', ArrowLeft: 'KeyA', ArrowDown: 'KeyS', ArrowRight: 'KeyD' };
const LIMIT = 90, SLIP = 4;   // дальше ледохода не уезжаем; сдвиг до 4 px считаем щелчком
// высота, за которой следует точка взгляда: на дне впадины 0, за кромкой плавно поднимается на плато
const level = (x, z) => { const r = Math.hypot(x, z) || 1, k = THREE.MathUtils.smoothstep(r, 48, 84); return k ? k * surfaceY(x / r * 84, z / r * 84) : 0; };

export class Rts {
  /** on.active() - можно ли управлять, on.use('move' | 'turn') - человек взял камеру в руки, on.key(code, down) - для подсветки подсказки */
  constructor(camera, controls, canvas, on) {
    Object.assign(this, { camera, controls, canvas, on, held: new Set(), fast: false, vel: new THREE.Vector2(), drag: new THREE.Vector2(), spin: 0, ptr: new Map(), calm: matchMedia('(prefers-reduced-motion:reduce)').matches });
    controls.enablePan = false; controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }; controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
    addEventListener('keydown', (e) => {
      this.fast = e.shiftKey; const k = KEYS[e.code]; if (!k || e.metaKey || e.ctrlKey || e.altKey || !on.active() || e.target.closest?.('input,textarea') || (e.code[0] === 'A' && e.code[1] === 'r' && e.target.closest?.('[role=radio]'))) return;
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
    this.a = new THREE.Vector3(); this.off = new THREE.Vector3();
  }
  is(k) { for (const c of this.held) if (KEYS[c] === k) return true; return false; }
  release() { for (const c of this.held) this.on.key(KEYS[c], false); this.held.clear(); this.fast = false; this.ptr.clear(); }
  /** точка земли под курсором относительно камеры: за неё и тащим карту */
  ground(x, y) { const c = this.camera, d = this.a.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, .5).unproject(c).sub(c.position).normalize(), dy = Math.max(.22, -d.y), T = this.controls.target; return d.multiplyScalar(Math.max(4, c.position.y - level(T.x, T.z)) / dy); }
  update(dt) {
    const T = this.controls.target, P = this.camera.position, off = this.off.subVectors(P, T), flat = Math.hypot(off.x, off.z) || 1, fx = -off.x / flat, fz = -off.z / flat;
    const ax = this.is('KeyD') - this.is('KeyA'), ay = this.is('KeyW') - this.is('KeyS'), turn = this.is('KeyQ') - this.is('KeyE'), n = Math.hypot(ax, ay) || 1, sp = Math.min(70, 7 + off.length() * .5) * (this.fast ? 2 : 1) / n;
    if (ax || ay) this.on.use('move'); if (turn) this.on.use('turn');
    // клавиши разгоняются плавно, а после броска мышью карта чуть проезжает по инерции
    const held = [...this.ptr.values()].some((p) => p.live && p.pan), keys = ax || ay, k = 1 - Math.exp(-dt * (held ? 22 : keys ? 9 : 7));
    if (held) { this.vel.x += (this.drag.x / dt - this.vel.x) * k; this.vel.y += (this.drag.y / dt - this.vel.y) * k; } else { this.vel.x += ((fx * ay - fz * ax) * sp - this.vel.x) * k; this.vel.y += ((fz * ay + fx * ax) * sp - this.vel.y) * k; if (this.calm && !keys) this.vel.set(0, 0); }
    let dx = held ? this.drag.x : this.drag.x + this.vel.x * dt, dz = held ? this.drag.y : this.drag.y + this.vel.y * dt; this.drag.set(0, 0);
    if (Math.abs(dx) + Math.abs(dz) > 1e-4) {
      let x = T.x + dx, z = T.z + dz; const r = Math.hypot(x, z), R = Math.max(LIMIT, Math.min(r, Math.hypot(T.x, T.z))); if (r > R) { x *= R / r; z *= R / r; }
      dx = x - T.x; dz = z - T.z; const dy = level(x, z) - level(T.x, T.z); T.x = x; T.z = z; T.y += dy; P.x += dx; P.y += dy; P.z += dz;
    }
    this.spin += (turn * 1.6 - this.spin) * (1 - Math.exp(-dt * 9)); if (Math.abs(this.spin) > 1e-3) { off.subVectors(P, T).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.spin * dt); P.addVectors(T, off); }
  }
}
