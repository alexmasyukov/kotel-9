// «Показать в городе»: перелёт камеры к объекту и слежение за движущимся
import * as THREE from 'three';
import { M as MEM } from './sim.js';

const TIME = 1.9, UP = new THREE.Vector3(0, 1, 0);
// с какого расстояния смотреть и на сколько поднять точку взгляда над основанием
const FAR = { generator: 52, lamp: 9, crates: 10, heathub: 15, tent: 17, ice: 16, beacon: 30, mine: 34, cliffmine: 30, walldrill: 26, thumper: 28, foundry: 30, landship: 52, lift: 36, clock: 30, depot: 24, windmill: 26, pipe: 11, pipeloop: 17, pipevalve: 10, road: 8, grate: 7, crane: 24, robot: 13, worker: 8, airship: 34, cart: 11, walker: 30, sled: 9 };
const LIFT = { mine: 7, beacon: 6, airship: 4, generator: 0, walker: 6.5, cliffmine: 5, thumper: 6, foundry: 6, landship: 9, clock: 8, lift: 12, depot: 5, crane: 5, gasholder: 4, windmill: 6 };
const ease = (t) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

export class Flight {
  /** start() - перелёт начался */
  constructor(camera, controls, solid, { city, robots, people, ship, walker }, start) {
    Object.assign(this, { camera, controls, solid, city, start, cur: null, shift: new THREE.Vector3() }); const sled = new THREE.Vector3();
    // для движущихся: какую именно машину или жителя показать, решаем в момент вылета
    this.live = {
      robot: () => () => robots.list[0].p, airship: () => () => ship.group.position, cart: () => () => city.carts[0].p, walker: () => () => walker.p,
      worker: () => { const w = people.list.find((q) => q.get('vis') && q.busy) || people.list[0]; return () => w.p; },
      sled: () => () => sled.set(MEM.sledM[12], MEM.sledM[13], MEM.sledM[14]),
    };
  }
  get flying() { return !!this.cur && this.cur.t < 1; }
  /** человек взял камеру: движение отпускает слежение, поворот прерывает только сам перелёт */
  release(how) { if (this.cur && (how === 'move' || this.cur.t < 1)) this.cur = null; }
  place(k) {
    if (k === 'generator') return new THREE.Vector3(0, 11, 0);
    return (k === 'grate' ? this.city.by.grate.find((o) => Math.hypot(o.p.x, o.p.z) > 20) : this.city.by[k][0]).p.clone();
  }
  /** с какой стороны смотреть: на здания - от центра города, чтобы за спиной была стена ледника */
  side(k, t, live) {
    const inward = (len, turn, y) => t.clone().setY(0).normalize().multiplyScalar(-len).applyAxisAngle(UP, turn).setY(y);
    if (k === 'generator') return new THREE.Vector3(.5, .45, .85); if (k === 'walker') return inward(.72, -.75, .3);
    return live ? new THREE.Vector3(.6, .5, .8) : inward(1, .5, .5);
  }
  to(k) {
    const { camera, controls, solid } = this, get = this.live[k]?.(), p = get ? get().clone() : this.place(k), tb = p.clone(); tb.y += LIFT[k] ?? (get ? 2 : 1.6);
    const a = camera.position.clone(), ta = controls.target.clone(), b = solid.perch(tb.clone().addScaledVector(this.side(k, tb, get).normalize(), FAR[k] ?? 25), tb);
    this.cur = { t: 0, a, b, ta, tb, h: solid.arch(a, b, ta, tb), get, last: p }; this.start();
  }
  /** возвращает сдвиг объекта, за которым следим, или null */
  step(dt) {
    const f = this.cur; if (!f) return null; const { shift } = this, p = f.get?.(); if (p) { shift.subVectors(p, f.last); f.last.copy(p); }
    if (!this.flying) { if (p) return shift; this.cur = null; return null; }
    if (p) { f.b.add(shift); f.tb.add(shift); } f.t = Math.min(1, f.t + dt / TIME); const e = ease(f.t);
    this.camera.position.lerpVectors(f.a, f.b, e).y += Math.sin(Math.PI * e) * f.h; this.controls.target.lerpVectors(f.ta, f.tb, e);
    return null;
  }
}
