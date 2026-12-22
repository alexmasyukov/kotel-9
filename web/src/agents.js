// Люди и «Спруты»: решения принимает JS раз в несколько секунд, движение, позы и отсечение каждый кадр считает WASM
import * as THREE from 'three';
import { U, patch, mulberry } from './env.js';
import { RINGS, PLACES, polar, prims, marks, instanced, lightShadow, slice, mirrorX, staticPart, glowMat, buildMech, mechSolids, setMechBase, shared, at16 } from './city.js';
import { W, M as MEM, N as DIM, F } from './sim.js';

export const ACT = { idle: 0, walk: 1, chop: 2, carry: 4, warm: 5, pull: 6 };
export const TOOL = { none: 0, pick: 30, lantern: 31, crate: 32 };
const COATS = { value: ['#3d4a5c', '#5c4636', '#6b3a30', '#4a5240', '#2f3640', '#7a6a50', '#44505a', '#583f4a'].map((c) => new THREE.Color(c).multiplyScalar(1.5)) };

// ============ шейдер рабочего ============
const HEAD = `attribute vec2 aLimb; attribute vec4 iA; attribute vec4 iB; uniform vec3 uCoats[8]; varying vec3 vTint;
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
let PM;
function peopleMats(A) {
  return PM ||= prims(A.worker).map((m) => {
    const glow = !m.material.map, mt = new THREE.MeshStandardMaterial().copy(m.material); mt.onBeforeCompile = () => { };
    patch(mt, {
      detail: false, snow: false, vert: glow ? 'pg' : 'p', head: HEAD, normalCode: 'vec3 pp=position, pn=objectNormal; person(pp,pn); objectNormal=pn; vTint=mix(vec3(1.),uCoats[int(iB.w+.5)],aLimb.y);', beginCode: 'transformed=pp;',
      fragHead: 'varying vec3 vTint;', frag: glow ? 'totalEmissiveRadiance*=.8+3.*uNight;' : 'diffuseColor.rgb*=vTint;', after: (s) => { s.uniforms.uCoats = COATS; },
    });
    const dm = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    dm.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; s.uniforms.uCoats = COATS; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime;\n${HEAD}`).replace('#include <begin_vertex>', 'vec3 transformed=position, pn=vec3(0.); person(transformed,pn); vTint=uCoats[0];'); };
    return { geo: m.geometry, glow, mt, dm };
  });
}
/** толпа поверх массивов матриц и двух vec4 на человека */
export function makePeopleMesh(A, mats, a, b, n, far) {
  const g = new THREE.Group(), dyn = (arr, k) => new THREE.InstancedBufferAttribute(arr, k).setUsage(THREE.DynamicDrawUsage), iM = dyn(mats, 16), iA = dyn(a, 4), iB = dyn(b, 4);
  for (const { geo: src, glow, mt, dm } of peopleMats(A)) {
    const geo = slice(src, far ? src.userData.far : Infinity); geo.setAttribute('aLimb', src.attributes.uv1); geo.deleteAttribute('uv1'); geo.setAttribute('iA', iA); geo.setAttribute('iB', iB);
    const im = instanced(geo, mt, null, 0, n, { attr: iM, shadow: !glow }); im.receiveShadow = !glow; im.customDepthMaterial = dm; g.add(lightShadow(im));
  }
  g.userData.touch = (k) => { g.visible = k > 0; if (!k) return; for (const m of g.children) m.count = k; iM.needsUpdate = iA.needsUpdate = iB.needsUpdate = true; }; return g;
}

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
  spur('cliffA', 140.5, 46.6, 2, 6); spur('cliffB', 129.5, 46.6, 2, 6); spur('drill', 197, 47, 2, 9); spur('foundry', 40, 41, 2, 2); spur('thump', 265.5, 43.5, 2, 12); spur('lift', 248, 48.6, 2, 11); spur('depot', 76, 26.6, 1, 3);
  [8, 40, 52, 128, 143, 172, 188, 218, 233, 262, 277, 308, 322, 352].forEach((d, i) => { G.add(`warm${i}`, polar(d, 11.15)); G.link(`warm${i}`, id(0, Math.round(d / 22.5))); });
  G.warm = 14; G.homes = [];
  PLACES.forEach(([key, deg, r, s = 1], i) => { if (!['bunkhouse', 'tent'].includes(key)) return; const n = `home${i}`; const ring = r < 25 ? 0 : r < 37 ? 1 : 2; G.add(n, polar(deg, r - (key === 'tent' ? 3.3 * s : 5.1))); G.link(n, id(ring, Math.round(deg / 22.5))); G.homes.push(n); });
  return G;
}

// ============ запись жителя в памяти ядра ============
const D = MEM.agents;
class Agent {
  constructor(i, rnd, lane) { this.i = i; this.o = i * DIM.AF; this.lane = lane; this.v = new THREE.Vector3(); this.set({ h: rnd() * 6.28, phase: rnd() * 6.28, seed: rnd(), face: -99, vis: 1, sled: -1, scale: 1 }); }
  get(k) { return D[this.o + F[k]]; }
  set(o) { for (const k in o) D[this.o + F[k]] = o[k]; }
  get p() { return this.v.set(this.get('x'), this.get('y'), this.get('z')); }
  get busy() { return this.get('pn') > 0; }
  go(path) {
    const n = Math.min(DIM.PATH, path.length - 1), b = this.i * DIM.PATH * 2, P = MEM.paths;
    for (let i = 1; i <= n; i++) { let { x, z } = path[i]; if (i < path.length - 1) { const a = path[i - 1], c = path[i + 1], dx = c.x - a.x, dz = c.z - a.z, l = Math.hypot(dx, dz) || 1; x -= dz / l * this.lane; z += dx / l * this.lane; } P[b + i * 2 - 2] = x; P[b + i * 2 - 1] = z; }
    this.set({ pi: 0, pn: n, face: -99 });
  }
  stay(t, face) { this.set({ wait: t, face: face ?? -99, pn: 0 }); }
}

// ============ люди ============
const JIT = [[/^(forest|ice|mine|cliff|drill|thump)/, 3.6], [/^(foundry|lift|depot)/, 2.2], [/^(home|smithy)/, 0]];
export class People {
  constructor(A, G) {
    this.G = G; this.list = []; const rnd = this.rnd = mulberry(314), pick = (a) => a[Math.floor(rnd() * a.length)];
    this.near = makePeopleMesh(A, MEM.pM, MEM.pA, MEM.pB, DIM.PEOPLE); this.far = makePeopleMesh(A, MEM.fM, MEM.fA, MEM.fB, DIM.PEOPLE, true); this.group = new THREE.Group(); this.group.add(this.near, this.far);
    this.sledN = 7; this.sleds = prims(A.sled).map((m) => lightShadow(instanced(m.geometry, m.material, MEM.sledM, 0, this.sledN, { shadow: true }))); this.group.add(...this.sleds);
    const roles = [['coal', 14], ['cliff', 12], ['wood', 15], ['ice', 7], ['drill', 6], ['foundry', 6], ['thump', 4], ['smith', 3], ['patrol', 8], ['folk', 13], ['cook', 5], ['lift', 3]]; let sled = 0;
    for (const [role, n] of roles) for (let i = 0; i < n; i++) {
      const w = new Agent(this.list.length, rnd, .5 + rnd() * .9), seed = w.seed = w.get('seed'); w.role = role; w.stage = Math.floor(rnd() * 4); w.home = pick(G.homes);
      w.set({ variant: role === 'smith' ? 2 : Math.floor(rnd() * 3), scale: .93 + rnd() * .13, speed: 1.25 + rnd() * .5, coat: Math.floor(rnd() * 8) }); if (role === 'wood' && i % 2 === 0 && sled < this.sledN) w.set({ sled: w.sled = sled++ });
      w.node = role === 'smith' ? 'smithy' : pick([w.home, w.home, `warm${Math.floor(rnd() * G.warm)}`, `${Math.floor(rnd() * 3)}:${Math.floor(rnd() * 16)}`]); if (/:4$/.test(w.node)) w.node = w.home;
      const p = G.n.get(w.node).p; w.set({ x: p.x, z: p.z }); this.list.push(w); this.next(w);
      if (w.busy && role !== 'smith') { const k = Math.floor(rnd() * w.get('pn')), b = (w.i * DIM.PATH + k) * 2, a = k ? [MEM.paths[b - 2], MEM.paths[b - 1]] : [p.x, p.z], t = rnd(); w.set({ x: a[0] + (MEM.paths[b] - a[0]) * t, z: a[1] + (MEM.paths[b + 1] - a[1]) * t, pi: k }); }
    }
  }
  to(w, node, act, tool) {
    const p = this.G.path(w.node, node); w.node = node; w.set({ act, tool });
    if (p && p.length > 1) { const e = p[p.length - 1].clone(), j = JIT.find(([re]) => re.test(node))?.[1] ?? 1.2; e.x += (w.seed - .5) * j * 1.6; e.z += (((w.seed * 7.3) % 1) - .5) * j; p[p.length - 1] = e; w.go(p); } else w.stay(.5);
  }
  stay(w, t, act, tool, face) { w.set({ act, tool }); w.stay(t, face); }
  next(w) {
    const r = this.rnd, warm = () => `warm${Math.floor(r() * this.G.warm)}`, K = ACT.walk, st = w.stage++ % 8, p = w.p, center = Math.atan2(-p.x, -p.z), out = center + Math.PI, half = r() < .5; w.set({ vis: 1 });
    const dig = (node, a, b) => [() => this.to(w, node, K, TOOL.pick), () => this.stay(w, a + r() * b, ACT.chop, TOOL.pick, r() * .9 - .4 + out), () => this.to(w, half ? 'depot' : warm(), ACT.carry, TOOL.crate), () => this.stay(w, 5 + r() * 6, ACT.warm, 0, center)];
    const seq = {
      coal: dig(half ? 'mineL' : 'mineR', 9, 9), cliff: dig(half ? 'cliffA' : 'cliffB', 10, 9), drill: dig('drill', 12, 9), thump: dig('thump', 9, 8),
      foundry: [() => this.to(w, 'foundry', ACT.carry, TOOL.crate), () => this.stay(w, 8 + r() * 8, half ? ACT.chop : ACT.idle, half ? TOOL.pick : 0, out), () => this.to(w, 'depot', K, 0), () => this.stay(w, 3 + r() * 3, ACT.idle, 0, out)],
      wood: [() => this.to(w, half ? 'forestA' : 'forestB', w.sled != null ? ACT.pull : K, w.sled != null ? 0 : TOOL.pick), () => this.stay(w, 12 + r() * 12, ACT.chop, TOOL.pick, out + r() * 2 - 1), () => this.to(w, 'saw', w.sled != null ? ACT.pull : ACT.carry, w.sled != null ? 0 : TOOL.crate), () => this.stay(w, 3 + r() * 4, ACT.idle, 0, out)],
      ice: [() => this.to(w, half ? 'iceA' : 'iceB', K, TOOL.pick), () => this.stay(w, 12 + r() * 14, ACT.chop, TOOL.pick, out + r() - .5), () => this.to(w, 'canteen', ACT.carry, TOOL.crate), () => this.stay(w, 4 + r() * 5, ACT.idle, 0, out)],
      smith: [() => this.stay(w, 14 + r() * 10, ACT.chop, TOOL.pick, out + (w.seed - .5)), () => this.stay(w, 3 + r() * 3, ACT.idle, 0, out)],
      patrol: [() => { let k; do k = Math.floor(r() * 16); while (k === 4); this.to(w, `${1 + Math.floor(r() * 2)}:${k}`, K, TOOL.lantern); }, () => this.stay(w, 2 + r() * 4, ACT.idle, TOOL.lantern, r() * 6.28)],
      folk: [() => this.to(w, warm(), K, 0), () => this.stay(w, 9 + r() * 14, ACT.warm, 0, center), () => this.to(w, r() < .4 ? 'canteen' : w.home, K, r() < .3 ? TOOL.lantern : 0), () => { this.stay(w, 4 + r() * 8, ACT.idle, 0, out); if (w.node === w.home) w.set({ vis: 0 }); }],
      cook: [() => this.to(w, 'canteen', ACT.carry, TOOL.crate), () => this.stay(w, 6 + r() * 6, ACT.idle, 0, out), () => this.to(w, w.home, K, 0), () => { this.stay(w, 5 + r() * 9, ACT.idle, 0, out); w.set({ vis: 0 }); }],
      lift: [() => this.to(w, 'lift', K, TOOL.lantern), () => { this.stay(w, 12 + r() * 14, ACT.idle, 0, out); w.set({ vis: 0 }); }, () => this.to(w, w.home, K, 0), () => this.stay(w, 4 + r() * 6, ACT.idle, 0, center)],
    }[w.role];
    seq[st % seq.length]();
  }
  update(dt) { const k = W.people(this.list.length, dt, U.uWind.value.x, U.uWind.value.y, U.uWindN.value); for (let i = 0; i < k; i++) this.next(this.list[MEM.events[i]]); }
  // после city.cull: плоскости пирамиды уже в памяти ядра
  draw(cam) { const c = cam.position, k = W.people_pack(this.list.length, c.x, c.y, c.z, 34); this.near.userData.touch(k & 65535); this.far.userData.touch(k >>> 16); for (const s of this.sleds) s.instanceMatrix.needsUpdate = true; }
}

// ============ «Спруты» ============
const ORDER = ['hips', 'torso', 'head', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R', 'arm_L', 'fore_L', 'arm_R', 'fore_R', ...Array.from({ length: 48 }, (_, i) => `tent${i >> 3}_${i & 7}`)];
const BONE = `attribute vec4 skinIndex,skinWeight; attribute float aRow; uniform highp sampler2D uBones;
  void bones(inout vec3 p, inout vec3 n){ vec4 a=vec4(0.),b=a,c=a; int y=int(aRow+.5); for(int i=0;i<4;i++){ float w=skinWeight[i]; if(w<.004) continue; int x=int(skinIndex[i]+.5)*3; a+=w*texelFetch(uBones,ivec2(x,y),0); b+=w*texelFetch(uBones,ivec2(x+1,y),0); c+=w*texelFetch(uBones,ivec2(x+2,y),0); }
    vec4 q=vec4(p,1.); p=vec3(dot(a,q),dot(b,q),dot(c,q)); n=normalize(vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n))); }`;
let RIG;
export function rig(A) {
  if (RIG) return RIG; const S = A.robot, bone = {}, parts = []; S.updateMatrixWorld(true); S.traverse((o) => { if (o.isBone) bone[o.name] = o; });
  const v = new THREE.Vector3(), at = (n) => bone[n].getWorldPosition(new THREE.Vector3()); ORDER.forEach((n, i) => { at(n).toArray(MEM.rest, i * 4); MEM.rest[i * 4 + 3] = ORDER.indexOf(bone[n].parent.name); });
  const mk = Object.fromEntries(marks(S, 'robot', /^(smoke|light|eye)/).map((m) => [m.n, m.p])); mk.smoke_0.toArray(MEM.rMark, 0); mk.smoke_1.toArray(MEM.rMark, 3); mk.eye.toArray(MEM.rMark, 6);
  for (const j of [0, 1]) { const b = bone[`tent${j}_7`]; b.localToWorld(v.set(0, .34, 0)).sub(at(`tent${j}_7`)).toArray(MEM.rMark, 9 + j * 3); }
  const tex = new THREE.DataTexture(MEM.bones, DIM.BONES * 3, DIM.ROBOTS, THREE.RGBAFormat, THREE.FloatType), uB = { value: tex }; tex.needsUpdate = true;
  const opt = { detail: false, snow: false, vert: 'rb', head: BONE, normalCode: 'vec3 pp=position, pn=objectNormal; bones(pp,pn); objectNormal=pn;', beginCode: 'transformed=pp;', after: (s) => { s.uniforms.uBones = uB; } };
  const dm = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); dm.onBeforeCompile = (s) => { s.uniforms.uBones = uB; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BONE}`).replace('#include <begin_vertex>', 'vec3 transformed=position, pn=vec3(0.,1.,0.); bones(transformed,pn);'); };
  for (const m of prims(S)) {
    const g = m.geometry, si = g.attributes.skinIndex, old = m.skeleton.bones.map((b) => ORDER.indexOf(b.name)), re = new Uint8Array(si.count * 4); for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) re[i * 4 + k] = old[si.getComponent(i, k)];
    g.setAttribute('skinIndex', new THREE.BufferAttribute(re, 4)); const glow = m.material.name.startsWith('glow_'); let mt; if (glow) mt = glowMat(m.material.name, opt); else { mt = new THREE.MeshStandardMaterial().copy(m.material); mt.onBeforeCompile = () => { }; patch(mt, { ...opt, clamp: true }); } parts.push({ g, mt, glow });
  }
  const make = (rows, far) => {   // rows - какие строки текстуры костей рисовать
    const grp = new THREE.Group(), aRow = new THREE.InstancedBufferAttribute(rows, 1).setUsage(THREE.DynamicDrawUsage);
    for (const { g, mt, glow } of parts) { const q = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(g.index); q.setAttribute('aRow', aRow); q.instanceCount = rows.length; q.userData = g.userData; q.setDrawRange(0, far && !glow ? g.userData.far : Infinity); const m = new THREE.Mesh(q, mt); m.frustumCulled = false; m.castShadow = m.receiveShadow = !glow; m.customDepthMaterial = dm; m.matrixAutoUpdate = false; grp.add(lightShadow(m)); }
    grp.userData.touch = (n) => { grp.visible = n > 0; for (const m of grp.children) m.geometry.instanceCount = n; aRow.needsUpdate = true; }; return grp;
  };
  return RIG = { tex, make };
}
export class Robots {
  constructor(A, G) {
    this.G = G; this.rig = rig(A); const rnd = this.rnd = mulberry(77), roles = ['haul', 'haul', 'forest', 'guard', 'weld', 'pound', 'ice', 'cliff'], start = { haul: 'mineL', forest: '2:0', guard: '1:12', weld: 'warm10', pound: 'mineR', ice: '2:9', cliff: '2:7' }; this.n = roles.length;
    this.rN = new Float32Array(this.n); this.rF = new Float32Array(this.n); this.near = this.rig.make(this.rN); this.far = this.rig.make(this.rF, true); this.group = new THREE.Group(); this.group.add(this.near, this.far);
    this.list = roles.map((role, i) => { const w = new Agent(DIM.PEOPLE + i, rnd, -.9 - rnd() * .4), seed = (i * .381 + .1) % 1; w.role = role; w.stage = i; w.node = i === 1 ? '0:14' : start[role]; const p = G.n.get(w.node).p; w.set({ x: p.x, z: p.z, seed, time: seed * 50, phase: seed * 6 }); return w; });
    this.list.forEach((w) => this.next(w));
  }
  to(w, n) { const p = this.G.path(w.node, n); w.node = n; w.set({ working: 0 }); if (p && p.length > 1) w.go(p); else w.stay(.5); }
  next(w) {
    const r = this.rnd, st = w.stage++, p = w.p, c = Math.atan2(-p.x, -p.z), stay = (t, work, f) => { w.set({ working: +work }); w.stay(t, f); };
    const seq = {
      haul: [() => this.to(w, st % 8 < 4 ? 'mineL' : 'mineR'), () => stay(8 + r() * 6, true, c + Math.PI), () => this.to(w, ['0:2', '0:14', '0:6'][Math.floor(r() * 3)]), () => stay(6, true, c)],
      forest: [() => this.to(w, 'forestA'), () => stay(14 + r() * 8, true, c + Math.PI - .5), () => this.to(w, 'saw'), () => stay(6, true, c + Math.PI)],
      guard: [() => { let k; do k = Math.floor(r() * 16); while (k === 4); this.to(w, `1:${k}`); }, () => stay(3 + r() * 3, false, c + Math.PI)],
      weld: [() => stay(18 + r() * 9, true, c), () => stay(4, false, c + 1)], pound: [() => stay(16, true, c + Math.PI + .5), () => stay(5, false, c)],
      ice: [() => this.to(w, 'iceB'), () => stay(15 + r() * 6, true, c + Math.PI), () => this.to(w, '1:10'), () => stay(5, false, c)],
      cliff: [() => this.to(w, 'cliffA'), () => stay(16 + r() * 8, true, c + Math.PI + .4), () => this.to(w, 'foundry'), () => stay(7, true, c + Math.PI)],
    }[w.role];
    seq[st % seq.length]();
  }
  update(dt, sparks) {
    const k = W.robots(this.n, dt, U.uWindN.value); for (let i = 0; i < k; i++) this.next(this.list[MEM.events[i] - DIM.PEOPLE]); this.rig.tex.needsUpdate = true;
    this.list.forEach((w, i) => { const h = w.get('h'), s = Math.sin(h), c = Math.cos(h), p = w.p; sparks[i].set(p.x + s * 2.3 - c * 1.3, p.y + .7, p.z + c * 2.3 + s * 1.3, w.get('workW') > .7 ? 1 : 0); });
  }
  draw(cam, frustum) { let a = 0, b = 0; this.list.forEach((w, i) => { const p = w.p; p.y += 2.5; S0.center.copy(p); if (!frustum.intersectsSphere(S0)) return; if (p.distanceTo(cam.position) < 40) this.rN[a++] = i; else this.rF[b++] = i; }); this.near.userData.touch(a); this.far.userData.touch(b); }
}
const S0 = new THREE.Sphere(new THREE.Vector3(), 6);
export const STAGE_ROBOT = DIM.ROBOTS - 1;

// ============ «Мамонт» ============
/** сетки шагохода поверх матриц ядра: корпус и четыре ноги (две обычные, две зеркальные) */
export function mammothMesh(A, slot) {
  const S = A.walker, g = new THREE.Group(), base = slot * 13, buf = shared(MEM.mam.subarray(base * 16, (base + 13) * 16)), add = (geo, mat, from, n, sh) => g.add(lightShadow(instanced(geo, mat, null, 0, n, { attr: at16(buf, from), shadow: sh })));
  for (const p of prims(staticPart(S, 'walker'))) add(p.geometry, p.material, 0, 1, p.castShadow);
  for (const [n, o] of [['leg_t', 1], ['leg_s', 5], ['leg_f', 9]]) for (const p of prims(S.getObjectByName(`walker__${n}`))) { add(p.geometry, p.material, o, 2, p.castShadow); add(mirrorX(p.geometry), p.material, o + 2, 2, p.castShadow); }
  g.userData.touch = () => { buf.needsUpdate = true; }; g.userData.body = MEM.mam.subarray(base * 16, base * 16 + 16); return g;
}
export class Mammoth {
  constructor(A, railFree) {
    this.R = 37.5; this.s = 4.25 * this.R; this.v = 1.2; this.railFree = railFree; this.group = mammothMesh(A, 0); this.m = new THREE.Matrix4(); this.p = new THREE.Vector3(); this.mech = buildMech(this.group, A.walker, 'walker', [this.m]);
    const leg = (n) => prims(A.walker.getObjectByName(`walker__${n}`)).map((p) => p.geometry), at = (from, n, geos) => ({ src: 3, from, n, geos, rule: 0 });
    this.solids = [at(0, 1, prims(staticPart(A.walker, 'walker')).map((p) => p.geometry)), ...[['leg_t', 1], ['leg_s', 5], ['leg_f', 9]].flatMap(([n, o]) => [at(o, 2, leg(n)), at(o + 2, 2, leg(n).map(mirrorX))]), ...mechSolids(A.walker, 'walker', this.mech, 1)];
    this.mk = Object.fromEntries(marks(A.walker, 'walker', /^(smoke|steam|light)/).map((m) => [m.n, m.p]));
  }
  update(dt, t) {
    const T = Math.PI * 2, ahead = ((Math.PI / 2 - this.s / this.R) % T + T) % T * this.R, go = ahead < 10.4 || ahead > 12.6 || this.railFree(t) ? 1.2 : 0;   // перед рельсами пропускает состав
    this.v += (go - this.v) * Math.min(1, dt * 1.6); this.s += this.v * dt; W.mammoth(0, this.s, t, this.R); this.group.userData.touch(); this.m.fromArray(this.group.userData.body); this.p.setFromMatrixPosition(this.m);
    for (const [n, m] of Object.entries(this.mech)) { setMechBase(m.from, this.m.elements); MEM.mech[m.from * DIM.MF + 25] = (n === 'spin_g0' ? .8 : -1.55) * (.25 + this.v); }
  }
}
