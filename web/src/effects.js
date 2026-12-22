// Дым, огонь, искры, снег, ореолы и лучи, расставленные по городу и привязанные к движущимся машинам
import * as THREE from 'three';
import { marks, polar } from './city.js';
import { M as MEM } from './sim.js';
import { makeSmoke, makeFire, makeSparks, makeSnow, makeDrift, makeHalos, makeBeam } from './fx.js';

const UP = new THREE.Vector3(0, 1, 0), PLUMES = 44, VENTS = 42;   // PLUMES - снежные шлейфы по кромке ледника, VENTS - пар от талой земли
const at0 = () => new THREE.Vector3(), halo = (s) => ({ x: 0, y: 0, z: 0, s });

export class Effects {
  constructor(A, scene, { city, ter, robots, walker, ship }) {
    Object.assign(this, { city, robots, walker, ship, v: new THREE.Vector3(), head: new THREE.Matrix4(), dir: new THREE.Vector3() }); const n = robots.list.length, v = this.v;
    // неподвижный дым и снег с кромки
    for (let i = 0; i < PLUMES; i++) { ter.wallPoint(i / PLUMES * Math.PI * 2, 1, v); city.smoke.push({ p: v.clone().multiplyScalar(1.02).setY(v.y + .6), kind: 'plume' }); }
    scene.add(makeSmoke(city.smoke));
    // на форсаже земля парит: места по спирали, чтобы закрыть впадину ровно
    this.vapor = { value: 0 }; this.steam = makeSmoke([...Array(VENTS)].map((_, i) => { const r = 14 + 42 * Math.sqrt((i + .5) / VENTS), a = i * 2.39996; return { p: new THREE.Vector3(Math.cos(a) * r, .2, Math.sin(a) * r), kind: 'steam', n: 5, size: [1.1, 5.2], rise: 5.5, life: 5, op: .34 }; }), { gain: this.vapor }); scene.add(this.steam);
    // котёл на форсаже: пар бьёт из клапанов, трубы валят гуще
    this.push = { value: 0 }; const jets = [...Array(10)].map((_, i) => { const a = i * Math.PI / 5 + .3, r = i % 2 ? 6.6 : 5.6; return { p: new THREE.Vector3(Math.cos(a) * r, i % 2 ? 9.5 : 15.6, Math.sin(a) * r), kind: 'steam', n: 9, size: [.18, 2], rise: 7.5, life: .95, op: .55 }; });
    const stacks = marks(A.generator, 'generator', /^smoke/).map(({ p }) => ({ p, kind: 'coal', n: 14, size: [.8, 5], rise: 19, life: 3.4, op: .6 }));
    this.exhaust = makeSmoke([...jets, ...stacks], { gain: this.push }); scene.add(this.exhaust);
    // дым машин: по две трубы у робота, затем дирижабль и три точки «Мамонта»
    const coal = () => ({ p: at0(), kind: 'coal', n: 16, size: [.4, 2.6] });
    this.smoke = makeSmoke([...robots.list.flatMap(() => [{ p: at0(), kind: 'puff', n: 7 }, { p: at0(), kind: 'puff', n: 7 }]), { p: at0(), kind: 'puff', n: 12, size: [.25, 1.7], life: 3 }, coal(), coal(), { p: at0(), kind: 'steam' }], { dynamic: true });
    // огонь: топка и полевые кухни
    scene.add(this.smoke, makeFire({ p: marks(A.generator, 'generator', /^fire/)[0].p, r: 3.7, flames: 150, embers: 340, h: 14, scale: 2.9, gain: .15, boost: true }));
    for (const o of city.by.canteen) scene.add(makeFire({ p: polar(0, 0).set(-3.6, .1, 4.1).applyAxisAngle(UP, o.ry).add(o.p), r: .4, flames: 26, embers: 14, h: 1.3, scale: .42 }));
    this.sparks = makeSparks(n + city.sparks.length); city.sparks.forEach((p, i) => this.sparks.pts[n + i].set(p.x, p.y, p.z, 1));
    this.snow = makeSnow(); this.drift = makeDrift(); scene.add(this.sparks, this.snow, this.drift);
    // ореолы: у робота фонарь и два глаза, последний - фара «Мамонта»
    this.halos = makeHalos([...robots.list.flatMap(() => [halo(.8), halo(.6), halo(.6)]), halo(1.3)]); this.halos.at.setUsage(THREE.DynamicDrawUsage); scene.add(makeHalos(city.lights.filter((l) => l.s > 0)), this.halos);
    // лучи маяков, свет под ноги «Мамонту» и прожектор по земле от первого маяка
    const beam = (...a) => { const b = makeBeam(...a); b.matrixAutoUpdate = false; scene.add(b); return b; };
    this.beams = city.beams.map((i) => ({ i, b: beam(58, .7, 6.5) })); this.beamL = new THREE.Matrix4().makeRotationX(.2).setPosition(0, 1.4, .5);
    this.trunk = beam(6.5, .4, 2.3); this.trunkL = new THREE.Matrix4().makeRotationX(1.35).setPosition(0, 3.4, 6.2);
    this.spot = new THREE.SpotLight('#ffe0ae', 0, 120, .17, .6, 1.2); scene.add(this.spot, this.spot.target);
  }
  /** привязать дым и огни к машинам после того, как ядро посчитало их позы */
  update({ night, melt, force }) {
    this.vapor.value = Math.sin(Math.PI * Math.min(melt, .85)) * (.35 + .65 * force); this.steam.visible = this.vapor.value > .01; this.push.value = force; this.exhaust.visible = force > .01;   // гуще всего, пока снег тает
    const { v, smoke, halos: { at }, walker } = this, n = this.robots.list.length, O = MEM.rOut;
    for (let k = 0; k < n; k++) for (let j = 0; j < 5; j++) { const o = (k * 5 + j) * 4; if (j < 2) smoke.setOrigin(k * 2 + j, O[o], O[o + 1], O[o + 2]); else at.setXYZ(k * 3 + j - 2, O[o], O[o + 1], O[o + 2]); }
    v.copy(this.ship.funnel).applyMatrix4(this.ship.group.matrixWorld); smoke.setOrigin(n * 2, v.x, v.y, v.z);
    ['smoke_0', 'smoke_1', 'steam_0'].forEach((name, i) => { v.copy(walker.mk[name]).applyMatrix4(walker.m); smoke.setOrigin(n * 2 + 1 + i, v.x, v.y, v.z); });
    v.copy(walker.mk.light_0).applyMatrix4(walker.m); at.setXYZ(n * 3, v.x, v.y, v.z); at.needsUpdate = true;
    this.trunk.matrix.multiplyMatrices(walker.m, this.trunkL); this.trunk.matrixWorldNeedsUpdate = true;
    this.beams.forEach(({ i, b }, k) => { this.head.fromArray(MEM.mechM, i * 16); b.matrix.multiplyMatrices(this.head, this.beamL); b.matrixWorldNeedsUpdate = true; if (!k) this.aim(night); });
  }
  aim(night) {
    const { spot, head } = this; spot.position.setFromMatrixPosition(head).y += 1.4; this.dir.set(0, -.2, 1).transformDirection(head);
    spot.target.position.copy(spot.position).addScaledVector(this.dir, 40); spot.intensity = night * 520;
  }
}
