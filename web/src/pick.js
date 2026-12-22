// Щелчок по городу: какой объект под курсором
import * as THREE from 'three';
import { isSunk } from './env.js';

const SLIP = 5;   // сдвиг мыши до 5 px считаем щелчком

/** active() - слушать ли щелчки, show(key | null) - что нашли */
export function makePicker(canvas, camera, { city, robots, people, ship, walker }, active, show) {
  const ray = new THREE.Raycaster(), m = new THREE.Vector2(), v = new THREE.Vector3(); let down = null;
  const find = () => {
    let key = null, best = Infinity; const near = (k, p, r, y) => { v.copy(p).y += y; const d = v.distanceTo(ray.ray.origin); if (d < best && ray.ray.distanceToPoint(v) < r) { best = d; key = k; } };
    const hit = ray.intersectObjects(city.pick, false).find((q) => { const a = q.object.instanceMatrix.array, i = q.instanceId * 16; return !isSunk(a[i + 12], a[i + 14]); });
    if (hit) { key = hit.object.userData.key; best = hit.distance; }
    robots.list.forEach((o) => near('robot', o.p, 2, 2.6)); people.list.forEach((o) => o.get('vis') && near('worker', o.p, .8, 1)); near('airship', ship.group.position, 5, 5);
    city.by.gasholder.forEach((o) => near('gasholder', o.p, 4.6, 4.5)); city.by.windmill.forEach((o) => isSunk(o.p.x, o.p.z) || near('windmill', o.p, 3.4 * o.s, 9.5 * o.s));
    near('walker', walker.p, 4.6, 8); city.carts.forEach((c) => near('cart', c.p, 1.5, 1));
    return key;
  };
  canvas.addEventListener('pointerdown', (e) => { down = e.button ? null : [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!active() || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > SLIP) return;
    ray.setFromCamera(m.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera); show(find());
  });
}
