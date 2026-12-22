// Дирижабль: ходит кругом над городом и рыскает на ветру
import * as THREE from 'three';
import { buildMech, lightShadow, marks, mechSolids, prims, setMechBase, staticPart } from './city.js';
import { makeBeam } from './fx.js';

export class Airship {
  constructor(A, scene) {
    const parts = prims(staticPart(A.airship, 'airship')), g = this.group = new THREE.Group(); this.mech = new THREE.Group();
    this.nodes = buildMech(this.mech, A.airship, 'airship', [new THREE.Matrix4()]);
    for (const m of parts) { const q = lightShadow(new THREE.Mesh(m.geometry, m.material)); q.castShadow = m.castShadow; q.receiveShadow = m.receiveShadow; g.add(q); }
    const beam = makeBeam(52, .35, 7.5); beam.position.set(0, .1, 3.2); beam.rotation.x = 1.12; g.add(beam); scene.add(g, this.mech);
    this.solids = [{ src: 2, from: 1, n: 1, geos: parts.map((m) => m.geometry), rule: 2 }, ...mechSolids(A.airship, 'airship', this.nodes, 1)];
    this.funnel = marks(A.airship, 'airship', /^smoke/)[0].p;
  }
  /** wn - сила ветра от 0 до 1 */
  update(t, wn) {
    const g = this.group, a = t * .034 + 1.2, R = 45 + 5 * Math.sin(t * .05);
    g.position.set(Math.cos(a) * R, 40 + Math.sin(t * .4) * (1 + wn * 1.6), -Math.sin(a) * R);
    g.rotation.set(Math.sin(t * .7) * (.02 + .06 * wn), Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.sin(t * .31) * .16 * wn, Math.sin(t * .9) * (.03 + .12 * wn), 'YXZ');
    g.updateMatrixWorld(true); for (const m of Object.values(this.nodes)) setMechBase(m.from, g.matrixWorld.elements);
  }
}
