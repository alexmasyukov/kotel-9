// Тени от солнца в двух картах: здания и ледяные стены рисуем один раз, движущееся - в свою, поменьше. Складывает их шейдер (light.js)
import * as THREE from 'three';

const FIXED = 1, MOVING = 2;   // слои: что не движется и что движется
const TURN = 3e-4;   // солнце сдвинулось на столько радиан - карту зданий пора перерисовать (это меньше одной её точки)

export class SunShadow {
  /** first - пустышка, которая перед проходом теней включает упрощённые копии зданий; fixed(mesh) - неподвижен ли предмет */
  constructor(scene, sun, first, fixed) {
    this.sun = sun; this.dir = new THREE.Vector3(); this.now = new THREE.Vector3();
    // второе солнце не светит: оно только держит карту движущихся. В сцене должно стоять после настоящего
    const a = sun.shadow, m = this.moving = new THREE.DirectionalLight(0, 0), b = m.shadow; m.castShadow = true; m.target = sun.target; scene.add(m);
    b.camera.copy(a.camera); b.autoUpdate = false; b.bias = a.bias; b.normalBias = a.normalBias; b.mapSize.set(2048, 2048); b.radius = a.radius * 2048 / a.mapSize.x;
    a.camera.layers.set(FIXED); b.camera.layers.set(MOVING);
    scene.traverse((o) => { if (o.isMesh && o.castShadow) o.layers.enable(o === first || fixed(o) ? FIXED : MOVING); });
  }
  /** вызывать, когда пора обновить тени */
  update() {
    const { sun, moving, now, dir } = this; moving.position.copy(sun.position); moving.shadow.needsUpdate = true;
    if (now.copy(sun.position).normalize().angleTo(dir) > TURN) { dir.copy(now); sun.shadow.needsUpdate = true; }
  }
}
