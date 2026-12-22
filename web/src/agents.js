// Люди (инстансинг + анимация в шейдере) и роботы «Спрут» (скелет, процедурная анимация)
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { U, patch, mulberry } from './env.js';
import { groundY } from './terrain.js';
import { RINGS, PLACES, polar, prims, marks } from './city.js';

export const ACT = { idle: 0, walk: 1, chop: 2, carry: 4, warm: 5, pull: 6 };
export const TOOL = { none: 0, pick: 30, lantern: 31, crate: 32 };

// ============ шейдер рабочего ============
const HEAD = `attribute vec2 aLimb; attribute vec4 iA; attribute vec4 iB; attribute vec3 iC; varying vec3 vTint;
  mat2 Rm(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
  void rx(inout vec3 p, inout vec3 n, vec3 o, float a){ mat2 m=Rm(a); p.yz=m*(p.yz-o.yz)+o.yz; n.yz=m*n.yz; }
  void person(inout vec3 p, inout vec3 n){
    float L=floor(aLimb.x+.5), ph=iA.x, act=floor(iA.y+.5), lean=iA.z;
    float vr=iB.x, tool=iB.y;
    bool hide = iA.w<.5;
    if(L>19.5&&L<22.5) hide = hide || abs(L-20.-vr)>.5;
    if(L>29.5&&L<32.5) hide = hide || abs(L-tool)>.5;
    if(L>32.5) hide = hide || vr<.5 || vr>1.5;
    if(hide){ p=vec3(0.); return; }
    bool head = L==1.||(L>19.5&&L<22.5);
    float wk = (act==1.||act==4.||act==6.)?1.:0., s=sin(ph);
    float f=fract(ph/6.2831), up=smoothstep(0.,.6,f)-smoothstep(.62,.74,f);
    float bob = wk*abs(cos(ph))*.05 + (1.-wk)*.008*sin(uTime*1.7+iB.z*9.);
    if(L==4.||L==5.){ float q=L==4.?ph:ph+3.14159; float a=sin(q)*.62*wk, k=max(0.,cos(q))*.95*wk;
      if(act==2.){ a=L==4.?.28:-.22; }
      if(p.y<.52) rx(p,n,vec3(0.,.5,0.),k); rx(p,n,vec3(0.,.95,0.),-a); p.y+=bob; return; }
    bool lA = L==2.||L==31., rA = L==3.||L==30.;
    if(lA||rA){ float a = lA? -s*.55*wk : s*.55*wk, e=.28;
      if(act==0.) a = .06*sin(uTime*1.1+iB.z*7.+(lA?0.:2.));
      if(act==4.){ a=.98; e=.12; } if(act==5.){ a=1.15+.1*sin(uTime*3.+iB.z*20.); e=.35; } if(act==6.){ a=-.42+.05*s; e=.05; }
      if(act==2.){ a=mix(.5,2.55,up)-(lA?.18:0.); e=.15+.5*up; }
      if(tool==31.&&lA){ a=.35+.05*s; e=.2; }
      if(L==30.) rx(p,n,vec3(0.,.84,0.),act==2.?1.05*(1.-up):.35);
      if(L==31.){ vec3 an=vec3(0.,.84,-.02), q=an, z=vec3(0.); rx(q,z,vec3(0.,1.2,0.),-e); rx(q,z,vec3(0.,1.48,0.),-a); p+=q-an; p.y+=bob; return; }
      if(p.y<1.21) rx(p,n,vec3(0.,1.2,0.),-e); rx(p,n,vec3(0.,1.48,0.),-a); }
    if(L==0.&&p.y<.95){ float k=smoothstep(.95,.5,p.y); p.z*=1.+.3*abs(s)*k*wk; p.z+=s*.05*k*wk; }
    if(head) rx(p,n,vec3(0.,1.58,0.),act==2.?.25:.06*sin(uTime*.7+iB.z*30.));
    float ln = lean + (act==2.?.42*(1.-up):0.) + (act==6.?.32:0.) + wk*.05;
    rx(p,n,vec3(0.,.95,0.),ln); p.y+=bob;
  }`;
export function makePeopleMesh(A, count) {
  const src = prims(A.worker), mats = new Map(), g = new THREE.Group(), meshes = [];
  const iA = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage), iB = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage), iC = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  for (const m of src) {
    const geo = m.geometry.clone(); geo.setAttribute('aLimb', geo.attributes.uv1); geo.deleteAttribute('uv1'); geo.setAttribute('iA', iA); geo.setAttribute('iB', iB); geo.setAttribute('iC', iC);
    const glow = !m.material.map;
    const mt = new THREE.MeshStandardMaterial().copy(m.material); mt.onBeforeCompile = () => { };
    patch(mt, {
      detail: false, snow: false, vert: glow ? 'pg' : 'p', head: HEAD, normalCode: 'vec3 pp=position, pn=objectNormal; person(pp,pn); objectNormal=pn; vTint=mix(vec3(1.),iC,aLimb.y);', beginCode: 'transformed=pp;',
      fragHead: 'varying vec3 vTint;', frag: glow ? 'totalEmissiveRadiance*=.8+3.*uNight;' : 'diffuseColor.rgb*=vTint;',
    });
    const im = new THREE.InstancedMesh(geo, mt, count); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = !glow; im.receiveShadow = !glow;
    const dm = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    dm.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime;\n${HEAD}`).replace('#include <begin_vertex>', 'vec3 transformed=position, pn=vec3(0.); person(transformed,pn); vTint=iC;'); };
    im.customDepthMaterial = dm; meshes.push(im); g.add(im);
  }
  for (let i = 1; i < meshes.length; i++) meshes[i].instanceMatrix = meshes[0].instanceMatrix;
  g.userData = { iA, iB, iC, im: meshes[0], meshes };
  return g;
}
const COATS = ['#3d4a5c', '#5c4636', '#6b3a30', '#4a5240', '#2f3640', '#7a6a50', '#44505a', '#583f4a'].map((c) => new THREE.Color(c).multiplyScalar(1.5));

// ============ граф дорог ============
class Graph {
  constructor() { this.n = new Map(); }
  add(id, p) { this.n.set(id, { p, e: [] }); return id; }
  link(a, b, mid) { const A = this.n.get(a), B = this.n.get(b), d = A.p.distanceTo(B.p); A.e.push([b, d, mid]); B.e.push([a, d, mid]); }
  path(a, b) {
    const D = new Map([[a, 0]]), prev = new Map(), Q = new Set([a]), done = new Set();
    while (Q.size) { let u, m = 1e9; for (const q of Q) if (D.get(q) < m) { m = D.get(q); u = q; } Q.delete(u); done.add(u); if (u === b) break; for (const [v, d, mid] of this.n.get(u).e) { const nd = m + d; if (!done.has(v) && nd < (D.get(v) ?? 1e9)) { D.set(v, nd); prev.set(v, [u, mid]); Q.add(v); } } }
    if (!prev.has(b) && a !== b) return null;
    const out = [this.n.get(b).p]; let c = b; while (c !== a) { const [u, mid] = prev.get(c); if (mid) out.push(mid); out.push(this.n.get(u).p); c = u; }
    return out.reverse();
  }
}
export function buildGraph() {
  const G = new Graph(), id = (i, k) => `${i}:${(k + 16) % 16}`;
  RINGS.forEach((r, i) => { for (let k = 0; k < 16; k++) G.add(id(i, k), polar(k * 22.5, r)); for (let k = 0; k < 16; k++) G.link(id(i, k), id(i, k + 1), polar(k * 22.5 + 11.25, r)); });
  for (let k = 0; k < 16; k += 2) if (k !== 4) { G.link(id(0, k), id(1, k)); G.link(id(1, k), id(2, k)); }
  const spur = (n, deg, r, ring, k) => { G.add(n, polar(deg, r)); G.link(n, id(ring, k)); };
  spur('mineL', 98.5, 42.6, 2, 5); spur('mineR', 81.5, 42.6, 2, 3); spur('forestA', 0.5, 49.5, 2, 0); spur('forestB', 315, 50, 2, 14); spur('iceA', 180, 55, 2, 8); spur('iceB', 226, 54.5, 2, 10); spur('saw', 24, 41, 2, 1); spur('canteen', 67, 14.6, 0, 3); spur('smithy', 18, 14.2, 0, 1);
  [8, 40, 52, 128, 143, 172, 188, 218, 233, 262, 277, 308, 322, 352].forEach((d, i) => { G.add(`warm${i}`, polar(d, 11.15)); G.link(`warm${i}`, id(0, Math.round(d / 22.5))); });
  G.warm = 14; G.homes = [];
  PLACES.forEach(([key, deg, r, s = 1], i) => { if (!['bunkhouse', 'tent'].includes(key)) return; const n = `home${i}`; const ring = r < 25 ? 0 : r < 37 ? 1 : 2; G.add(n, polar(deg, r - (key === 'tent' ? 3.3 * s : 5.1))); G.link(n, id(ring, Math.round(deg / 22.5))); G.homes.push(n); });
  return G;
}

// ============ движение по пути ============
class Walker {
  constructor(rnd) { this.p = new THREE.Vector3(); this.h = rnd() * 6.28; this.path = null; this.i = 0; this.lane = .5 + rnd() * .9; this.v = 0; this.phase = rnd() * 6.28; this.tmp = new THREE.Vector3(); }
  go(path) { this.path = path.map((p) => p.clone()); for (let i = 1; i < this.path.length - 1; i++) { const a = path[i - 1], b = path[i + 1], d = this.tmp.subVectors(b, a).setY(0).normalize(); this.path[i].x -= d.z * this.lane; this.path[i].z += d.x * this.lane; } this.i = 1; this.path[0].copy(this.p); }
  step(dt, speed, turn = 6) {
    if (!this.path) { this.v = 0; return true; }
    const t = this.path[this.i]; if (!t) { this.path = null; return true; }
    const dx = t.x - this.p.x, dz = t.z - this.p.z, d = Math.hypot(dx, dz), th = Math.atan2(dx, dz); let dh = ((th - this.h + Math.PI * 3) % (Math.PI * 2)) - Math.PI; this.h += dh * Math.min(1, dt * turn);
    const st = Math.min(d, speed * dt * (Math.abs(dh) > 1.2 ? .35 : 1)); if (d > 1e-4) { this.p.x += dx / d * st; this.p.z += dz / d * st; } this.v = st / Math.max(dt, 1e-4);
    if (d - st < .12) { this.i++; if (this.i >= this.path.length) { this.path = null; return true; } } return false;
  }
  face(a, dt, k = 4) { const dh = ((a - this.h + Math.PI * 3) % (Math.PI * 2)) - Math.PI; this.h += dh * Math.min(1, dt * k); }
}

// ============ люди ============
export class People {
  constructor(A, G, count = 78) {
    this.G = G; this.mesh = makePeopleMesh(A, count); this.list = []; const rnd = this.rnd = mulberry(314), pick = (a) => a[Math.floor(rnd() * a.length)];
    // сани - отдельный инстанс
    this.sledN = 7; this.sleds = prims(A.sled).map((m) => { const im = new THREE.InstancedMesh(m.geometry, m.material, this.sledN); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return im; });
    const roles = [['coal', 17], ['wood', 15], ['ice', 11], ['smith', 3], ['patrol', 8], ['folk', 14], ['cook', 6]]; let sled = 0;
    const { iB, iC } = this.mesh.userData;
    for (const [role, n] of roles) for (let i = 0; i < n && this.list.length < count; i++) {
      const w = new Walker(rnd), k = this.list.length; Object.assign(w, { role, variant: role === 'smith' ? 2 : Math.floor(rnd() * 3), seed: rnd(), tool: 0, act: 0, wait: 0, stage: Math.floor(rnd() * 4), home: pick(G.homes), node: null, scale: .93 + rnd() * .13, speed: 1.25 + rnd() * .5, vis: 1, idx: k, face0: null });
      if (role === 'wood' && i % 2 === 0 && sled < this.sledN) w.sled = sled++;
      w.node = role === 'smith' ? 'smithy' : pick([w.home, w.home, `warm${Math.floor(rnd() * G.warm)}`, `${Math.floor(rnd() * 3)}:${Math.floor(rnd() * 16)}`]); if (/:4$/.test(w.node)) w.node = w.home;
      w.p.copy(G.n.get(w.node).p); const c = pick(COATS); iC.setXYZ(k, c.r, c.g, c.b); this.list.push(w);
      this.next(w); if (w.path && role !== 'smith') { const s = Math.floor(rnd() * (w.path.length - 1)); w.p.lerpVectors(w.path[s], w.path[s + 1] || w.path[s], rnd()); w.i = s + 1; }
    }
    for (let i = this.list.length; i < count; i++) this.mesh.userData.iA.setW(i, 0);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.sm = Array.from({ length: this.sledN }, () => ({ p: new THREE.Vector3(0, -50, 0), h: 0, init: false }));
  }
  to(w, node, act, tool) { const p = this.G.path(w.node, node); w.node = node; if (p && p.length > 1) { const e = p[p.length - 1].clone(); const j = /^(forest|ice|mine)/.test(node) ? 3.6 : /^warm/.test(node) ? 1.2 : /^(home|smithy)/.test(node) ? 0 : 1.2; e.x += (w.seed - .5) * j * 1.6; e.z += (((w.seed * 7.3) % 1) - .5) * j; p[p.length - 1] = e; w.go(p); } w.act = act; w.tool = tool; w.job = null; }
  stay(w, t, act, tool, face) { w.wait = t; w.act = act; w.tool = tool; w.face0 = face; w.path = null; }
  next(w) {
    const r = this.rnd, G = this.G, warm = () => `warm${Math.floor(r() * G.warm)}`, W = ACT.walk, st = w.stage++ % 8; w.face0 = null; w.vis = 1;
    const center = Math.atan2(-w.p.x, -w.p.z), out = center + Math.PI;
    const seq = {
      coal: [() => this.to(w, r() < .5 ? 'mineL' : 'mineR', W, TOOL.pick), () => this.stay(w, 9 + r() * 9, ACT.chop, TOOL.pick, r() * .9 - .4 + out), () => this.to(w, warm(), ACT.carry, TOOL.crate), () => this.stay(w, 5 + r() * 6, ACT.warm, 0, center)],
      wood: [() => this.to(w, r() < .5 ? 'forestA' : 'forestB', w.sled != null ? ACT.pull : W, w.sled != null ? 0 : TOOL.pick), () => this.stay(w, 12 + r() * 12, ACT.chop, TOOL.pick, out + r() * 2 - 1), () => this.to(w, 'saw', w.sled != null ? ACT.pull : ACT.carry, w.sled != null ? 0 : TOOL.crate), () => this.stay(w, 3 + r() * 4, ACT.idle, 0, out)],
      ice: [() => this.to(w, r() < .5 ? 'iceA' : 'iceB', W, TOOL.pick), () => this.stay(w, 12 + r() * 14, ACT.chop, TOOL.pick, out + r() - .5), () => this.to(w, 'canteen', ACT.carry, TOOL.crate), () => this.stay(w, 4 + r() * 5, ACT.idle, 0, out)],
      smith: [() => this.stay(w, 14 + r() * 10, ACT.chop, TOOL.pick, out + (w.seed - .5)), () => this.stay(w, 3 + r() * 3, ACT.idle, 0, out)],
      patrol: [() => { let k; do k = Math.floor(r() * 16); while (k === 4); this.to(w, `${1 + Math.floor(r() * 2)}:${k}`, W, TOOL.lantern); }, () => this.stay(w, 2 + r() * 4, ACT.idle, TOOL.lantern, r() * 6.28)],
      folk: [() => this.to(w, warm(), W, 0), () => this.stay(w, 9 + r() * 14, ACT.warm, 0, center), () => this.to(w, r() < .4 ? 'canteen' : w.home, W, r() < .3 ? TOOL.lantern : 0), () => { this.stay(w, 4 + r() * 8, ACT.idle, 0, out); if (w.node === w.home) w.vis = 0; }],
      cook: [() => this.to(w, 'canteen', ACT.carry, TOOL.crate), () => this.stay(w, 6 + r() * 6, ACT.idle, 0, out), () => this.to(w, w.home, W, 0), () => { this.stay(w, 5 + r() * 9, ACT.idle, 0, out); w.vis = 0; }],
    }[w.role];
    seq[st % seq.length]();
  }
  update(dt) {
    const { iA, iB, im } = this.mesh.userData, wind = U.uWind.value, wn = U.uWindN.value, slow = 1 - .3 * Math.min(1, wn);
    for (const w of this.list) {
      const tired = w.act === ACT.pull ? .72 : w.act === ACT.carry ? .85 : 1;
      if (w.path) { if (w.step(dt, w.speed * slow * tired)) this.next(w); w.phase += w.v * dt * 3.5; }
      else { w.wait -= dt; if (w.face0 != null) w.face(w.face0, dt); if (w.act === ACT.chop) w.phase += dt * (2.9 + w.seed * 1.1); if (w.wait <= 0) this.next(w); }
      const y = groundY(w.p.x, w.p.z) + (w.p.lengthSq() < 130 ? .02 : 0), into = -(wind.x * Math.sin(w.h) + wind.y * Math.cos(w.h)) / 14;
      const lean = THREE.MathUtils.clamp(into * .5 + wn * .1, -.08, .5);
      this.q.setFromAxisAngle(this.up, w.h); this.s.setScalar(w.scale); this.m.compose(w.p.clone().setY(y), this.q, this.s); im.setMatrixAt(w.idx, this.m);
      iA.setXYZW(w.idx, w.phase % (Math.PI * 200), w.act, lean, w.vis); iB.setXYZW(w.idx, w.variant, w.tool, w.seed, 0);
      if (w.sled != null) {
        const s = this.sm[w.sled]; if (!s.init) { s.p.copy(w.p); s.h = w.h; s.init = true; }
        const hx = w.p.x, hz = w.p.z, dx = hx - s.p.x, dz = hz - s.p.z, d = Math.hypot(dx, dz); if (d > 2.25) { s.p.x += dx / d * (d - 2.25); s.p.z += dz / d * (d - 2.25); s.h = Math.atan2(dx, dz); }
        s.p.y = groundY(s.p.x, s.p.z); this.q.setFromAxisAngle(this.up, s.h); this.m.compose(s.p, this.q, this.s.setScalar(1)); for (const k of this.sleds) k.setMatrixAt(w.sled, this.m);
      }
    }
    im.instanceMatrix.needsUpdate = iA.needsUpdate = iB.needsUpdate = true; for (const k of this.sleds) k.instanceMatrix.needsUpdate = true;
  }
}

// ============ роботы ============
const X = new THREE.Vector3(1, 0, 0), Yv = new THREE.Vector3(0, 1, 0), Zv = new THREE.Vector3(0, 0, 1);
export class Sprut {
  constructor(src, seed = 0) {
    this.obj = SkeletonUtils.clone(src); this.seed = seed; this.b = {}; this.phase = seed * 6; this.work = 0; this.walk = 0; this.t = seed * 50;
    let sk = null; this.obj.traverse((o) => { if (o.isSkinnedMesh) { if (!sk) sk = o.skeleton; else o.skeleton = sk; o.frustumCulled = false; } });
    this.obj.updateMatrixWorld(true);
    const inv = this.obj.getWorldQuaternion(new THREE.Quaternion()).invert();
    for (const b of sk.bones) this.b[b.name] = { b, R: inv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())), PI: inv.clone().multiply(b.parent.getWorldQuaternion(new THREE.Quaternion())).invert(), p0: b.position.clone() };
    this.tent = []; for (let j = 0; j < 6; j++) { this.tent.push([]); for (let i = 0; i < 8; i++) this.tent[j].push(this.b[`tent${j}_${i}`]); }
    this.mk = marks(src, 'robot', /^(smoke|light|eye)/); this.q = new THREE.Quaternion(); this.e = new THREE.Euler();
  }
  set(n, x = 0, y = 0, z = 0) { const k = typeof n === 'string' ? this.b[n] : n; k.b.quaternion.copy(k.PI).multiply(this.q.setFromEuler(this.e.set(x, y, z, 'YXZ'))).multiply(k.R); }
  // walk 0..1, work 0..1
  pose(dt, dist, walking, working) {
    this.t += dt; const t = this.t; this.walk += ((walking ? 1 : 0) - this.walk) * Math.min(1, dt * 4); this.work += ((working ? 1 : 0) - this.work) * Math.min(1, dt * 2.5); this.phase += dist * 1.55;
    const w = this.walk, k = this.work, p = this.phase, s = Math.sin(p), c = Math.cos(p), hy = this.b.hips;
    hy.b.position.copy(hy.p0); this.obj.children[0].position.y = -.06 * w - .02 + w * .07 * Math.abs(c) + .015 * Math.sin(t * 1.4) - .1 * k;
    this.set('hips', .03 * w, .1 * s * w, .045 * c * w);
    for (const [sd, q] of [['L', p], ['R', p + Math.PI]]) { const a = Math.sin(q), kn = Math.max(0, Math.cos(q)); this.set(`thigh_${sd}`, -a * .48 * w - .12 * k - .05); this.set(`shin_${sd}`, kn * .75 * w + .2 * k + .08); this.set(`foot_${sd}`, (a * .2 - kn * .2) * w); }
    this.set('torso', .07 * w + .2 * k + .015 * Math.sin(t * 1.4), -.16 * s * w + .1 * k * Math.sin(t * .8), -.03 * c * w); this.set('head', .05 * Math.sin(t * .9) + .1 * k, .32 * Math.sin(t * .43 + this.seed * 9) * (1 - .5 * w), 0);
    const f = (t * .42 + this.seed) % 1, up = THREE.MathUtils.smoothstep(f, 0, .6) - THREE.MathUtils.smoothstep(f, .62, .73);
    this.set('arm_R', (s * .42) * w * (1 - k) - k * (.35 + up * 1.75), 0, -.08); this.set('fore_R', -.25 - .2 * w - k * (.25 + .5 * up));
    this.set('arm_L', (-s * .42) * w * (1 - k) - k * (.75 + .1 * Math.sin(t * 2)), 0, .08); this.set('fore_L', -.25 - .2 * w - k * .5);
    this.beat = up;
    for (let j = 0; j < 6; j++) { const sg = j % 2 ? 1 : -1, low = j > 1; for (let i = 0; i < 8; i++) { const ph = t * (1.15 + .25 * k) + j * 1.7 - i * .62, am = .045 + .012 * i + .02 * k; this.set(this.tent[j][i], Math.sin(ph) * am - (low ? k * .16 : .02 * k) + .025 * w * Math.sin(p * 2 + j), Math.cos(ph * .83 + j) * am * .9 - sg * w * .035 * (low ? 1 : .4), Math.sin(ph * .7 + 2.) * am * .7 + sg * (.02 * k - .02 * w)); } }
  }
}
export class Robots {
  constructor(A, G) {
    this.G = G; this.group = new THREE.Group(); const rnd = this.rnd = mulberry(77); this.list = [];
    const roles = ['haul', 'haul', 'forest', 'guard', 'weld', 'pound', 'ice'];
    const start = { haul: 'mineL', forest: '2:0', guard: '1:12', weld: 'warm10', pound: 'mineR', ice: '2:9' };
    roles.forEach((role, i) => { const r = new Sprut(A.robot, (i * .381 + .1) % 1), w = new Walker(rnd); w.lane = -.9 - rnd() * .4; Object.assign(w, { role, stage: i, wait: 0, node: i === 1 ? '0:14' : start[role] }); w.p.copy(G.n.get(w.node).p); this.group.add(r.obj); this.list.push({ r, w, working: false, act: 0 }); this.next(this.list[i]); });
    this.sparkIdx = 0;
  }
  to(o, n) { const p = this.G.path(o.w.node, n); o.w.node = n; if (p && p.length > 1) o.w.go(p); o.working = false; }
  next(o) {
    const { w } = o, r = this.rnd, st = w.stage++, c = Math.atan2(-w.p.x, -w.p.z); w.face0 = null;
    const stay = (t, work, f) => { w.wait = t; o.working = work; w.face0 = f; w.path = null; };
    const seq = {
      haul: [() => this.to(o, st % 8 < 4 ? 'mineL' : 'mineR'), () => stay(8 + r() * 6, true, c + Math.PI), () => this.to(o, ['0:2', '0:14', '0:6'][Math.floor(r() * 3)]), () => stay(6, true, c)],
      forest: [() => this.to(o, 'forestA'), () => stay(14 + r() * 8, true, c + Math.PI - .5), () => this.to(o, 'saw'), () => stay(6, true, c + Math.PI)],
      guard: [() => { let k; do k = Math.floor(r() * 16); while (k === 4); this.to(o, `1:${k}`); }, () => stay(3 + r() * 3, false, c + Math.PI)],
      weld: [() => stay(18 + r() * 9, true, c), () => stay(4, false, c + 1)], pound: [() => stay(16, true, c + Math.PI + .5), () => stay(5, false, c)],
      ice: [() => this.to(o, 'iceB'), () => stay(15 + r() * 6, true, c + Math.PI), () => this.to(o, '1:10'), () => stay(5, false, c)],
    }[w.role];
    seq[st % seq.length]();
  }
  update(dt, sparks) {
    let e = 0;
    for (const o of this.list) {
      const { w, r } = o; let d = 0;
      if (w.path) { const x = w.p.x, z = w.p.z; if (w.step(dt, 1.95 * (1 - .15 * U.uWindN.value), 2.2)) this.next(o); d = Math.hypot(w.p.x - x, w.p.z - z); } else { w.wait -= dt; if (w.face0 != null) w.face(w.face0, dt, 1.4); if (w.wait <= 0) this.next(o); }
      r.pose(dt, d, !!w.path, o.working); r.obj.position.set(w.p.x, groundY(w.p.x, w.p.z), w.p.z); r.obj.rotation.y = w.h;
      if (sparks && e < sparks.length) { const s = sparks[e++], f = r.work; s.set(w.p.x + Math.sin(w.h) * 2.3 - Math.cos(w.h) * 1.3, r.obj.position.y + .7, w.p.z + Math.cos(w.h) * 2.3 + Math.sin(w.h) * 1.3, f > .7 ? 1 : 0); }
    }
  }
}
