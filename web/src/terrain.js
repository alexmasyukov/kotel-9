// Впадина ледника: дно, ледяные стены, снежное плато
import * as THREE from 'three';
import { U, patch, noise2, fbm, mulberry } from './env.js';

const TAU = Math.PI * 2;
export const FLOOR = 61;
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const cn = (a, f, s = 0) => fbm(Math.cos(a) * f + 50 + s, Math.sin(a) * f + 50 + s * 1.7, 4);   // бесшовный шум по кругу

// ровные площадки под постройки у стены: [x, z, радиус]; те же числа уходят в ядро WASM
const at = (deg, r, w) => [Math.cos(deg * Math.PI / 180) * r, -Math.sin(deg * Math.PI / 180) * r, w];
export const PADS = [at(135, 60, 13), at(203, 58, 8), at(248, 55, 6), at(43, 48, 5)];
// ниши в ледяной стене: [угол, полуширина, глубина, высота]
const NOTCH = [[135, .15, 11, 15], [203, .09, 1.5, 9], [248, .06, 2.2, 40]].map(([d, ...q]) => [d * Math.PI / 180, ...q]);
export function groundY(x, z) {
  const r = Math.hypot(x, z); if (r < 39) return 0;
  let y = (fbm(x * .09 + 9, z * .09 + 4, 3) - .5) * 1.3 * sm(39, 50, r) + sm(51, 64, r) * 3.4 + sm(40, 52, r) * .25;
  for (const [px, pz, w] of PADS) y *= sm(w, w + 5, Math.hypot(x - px, z - pz));
  return y;
}
const topH = (a) => 21 + 15 * cn(a, 1.7) + 5 * cn(a, 7, 9);
function wallPoint(a, t, out) {
  const base = 60.5 + 5 * (cn(a, 2.2, 3) - .5), H = topH(a);
  let y = -1.5 + (H + 1.5) * t;
  const col = Math.abs(noise2(a * 13.5 + 400, y * .05 + 3) - .5) * 2, col2 = Math.abs(noise2((a + 7) * 31, y * .11) - .5) * 2;
  const led = Math.floor(t * 4 + noise2(a * 7 + 90, 2) * 1.4) * 1.55;
  let r = base + t * t * 3.2 + led * sm(0, .1, t) - col * 3.6 * sm(0, .15, t) * (1 - t * .45) - col2 * 1.4 + (noise2(a * 60 + 20, y * .5) - .5) * 1.2;
  for (const [na, w, d, h] of NOTCH) { const q = Math.abs((a % TAU + TAU) % TAU - na); if (q < w * 1.7) r += d * (1 - sm(w, w * 1.7, q)) * (1 - sm(h * .7, h, y)); }
  if (t === 1) { r += 1.5; y += (noise2(a * 40 + 9, 1) - .5) * 1.6; }
  return out.set(Math.cos(a) * r, y, -Math.sin(a) * r);
}
export function surfaceY(x, z) {   // для камеры и деревьев наверху
  const r = Math.hypot(x, z), a = (Math.atan2(-z, x) + TAU) % TAU;
  if (r < FLOOR) return groundY(x, z);
  return THREE.MathUtils.lerp(groundY(x, z), plateau(a, r), sm(61, 71, r));
}
export function plateau(a, r) {
  const x = Math.cos(a) * r, z = -Math.sin(a) * r;
  return topH(a) * (1 - sm(80, 150, r) * .35) + (fbm(x * .03 + 7, z * .03, 4) - .5) * 9 * sm(70, 95, r) + sm(140, 300, r) * Math.pow(fbm(x * .012 + 3, z * .012 + 8, 5), 2.2) * 150;
}

export function buildTerrain(mask) {
  const g = new THREE.Group();
  // --- дно ---
  const nr = 56, na = 180, pos = [], idx = [];
  for (let i = 0; i <= nr; i++) { const r = Math.pow(i / nr, .85) * 66; for (let j = 0; j < na; j++) { const a = TAU * j / na, x = Math.cos(a) * r, z = -Math.sin(a) * r; pos.push(x, groundY(x, z), z); } }
  for (let i = 0; i < nr; i++) for (let j = 0; j < na; j++) { const k = (j + 1) % na, a = i * na + j, b = i * na + k, c = a + na, d = b + na; idx.push(a, c, b, b, c, d); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setIndex(idx); fg.computeVertexNormals();
  const fm = patch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .9 }), {
    sink: false, detail: false, snow: false, fragHead: 'uniform sampler2D uMask; uniform float uStorm;',
    after: (s) => { s.uniforms.uMask = { value: mask }; },
    frag: `
      vec2 q = vWP.xz; float r = length(q);
      vec3 mk = texture2D(uMask, q/128.+.5).rgb;
      float n1 = texture2D(uNoise,q*.021).r, n2 = texture2D(uNoise,q*.11+.3).g, n3 = texture2D(uNoise,q*.47).b, n4 = texture2D(uNoise,q*1.7).a;
      float hot = smoothstep(25.,8.5, r + (n1-.5)*13. + (n2-.5)*5.);
      vec3 snow = mix(vec3(.70,.78,.88),vec3(.90,.94,.98), n2*.6+n3*.4);
      vec3 mud = mix(vec3(.070,.055,.047),vec3(.19,.155,.13), n3*.6+n4*.4);
      vec3 slush = mix(vec3(.34,.36,.40),vec3(.56,.60,.66), n3);
      float path = smoothstep(.12,.72, mk.r + (n2-.5)*.5 + (n4-.5)*.25);
      path *= 1.-.55*smoothstep(.5,1.05,uCover)*smoothstep(8.,30.,r);
      vec3 c = mix(snow, slush, path);
      c = mix(c, mud, clamp(path*smoothstep(.45,.75,n3*.5+n2*.5+hot*.4)*.9,0.,1.));
      float bare = clamp(hot*(1.25-uCover*.45) + path*hot*.4,0.,1.);
      // форсаж: снег держится только пятнами, примерно на десятой части земли
      float melt = meltAt(r+(n1-.5)*16.+(n2-.5)*6.), left = smoothstep(.60,.70,n1*.35+n2*.45+n3*.2);
      float thaw = melt*(1.-left*.9); bare = max(bare, thaw);
      // земля берёт шум под другими углами и с изгибом, иначе на большой площади видна сетка повторов
      vec2 bend = vec2(n1,n2)*5.; float e1 = texture2D(uNoise,mat2(.8,.6,-.6,.8)*q*.071+.2).g, e2 = texture2D(uNoise,mat2(.5,.866,-.866,.5)*(q+bend)*.23).b, e3 = texture2D(uNoise,mat2(.94,-.34,.34,.94)*(q-bend)*.9).b;
      float grit = e1*.45+e2*.35+e3*.2;
      vec3 earth = mix(vec3(.075,.060,.050),vec3(.23,.195,.155),smoothstep(.28,.72,grit)); earth = mix(earth, vec3(.17,.175,.175)*(.7+.6*e2), smoothstep(.55,.72,e1)*.7);
      vec3 soil = mix(mud*(1.05-.25*n2), earth, thaw);
      c = mix(c, soil, smoothstep(.25,.75,bare + (n3-.5)*.5*(1.-thaw)));
      c *= 1.-.62*mk.g;
      diffuseColor.rgb = c;
      float wet = smoothstep(.45,.95,bare)*smoothstep(.42,.6,n2);
      roughnessFactor = mix(.92,.24,wet);
      // свет фонарей и окон, запечённый в маску
      totalEmissiveRadiance += c*vec3(1.,.47,.16)*mk.b*mix(.10,1.05,uNight);
      // угли под решётками у топки
      totalEmissiveRadiance += vec3(1.,.22,.03)*smoothstep(12.5,8.6,r)*smoothstep(.52,.7,n2)*n3*.55*uFire;
      normal = normalize(normal + (viewMatrix*vec4((n3-.5)*.5+(n2-.5)*.6,0.,(n4-.5)*.45+(n1-.5)*.5,0.)).xyz*(1.-wet)*.55*(1.-.8*thaw));
      // искры наста
      float sp = pow(texture2D(uNoise,q*5.3).a,22.)*(1.-path)*(1.-bare); totalEmissiveRadiance += vec3(.8,.9,1.)*sp*(1.-uNight)*.5;`,
  });
  const floor = new THREE.Mesh(fg, fm); floor.receiveShadow = true; g.add(floor);

  // --- стены ---
  const wa = 440, wv = 20, P0 = []; const v = new THREE.Vector3();
  for (let i = 0; i <= wa; i++) { const row = []; for (let j = 0; j <= wv; j++) { const jit = j && j < wv ? (noise2(i * 1.7, j * 3.1) - .5) * .5 : 0; row.push(wallPoint(TAU * ((i % wa) + (j && j < wv ? (noise2((i % wa) * 2.3, j * 1.9) - .5) * .6 : 0)) / wa, (j + jit) / wv, v).toArray()); } P0.push(row); }
  const wp = [];
  for (let i = 0; i < wa; i++) for (let j = 0; j < wv; j++) { const a = P0[i][j], b = P0[i + 1][j], c = P0[i][j + 1], d = P0[i + 1][j + 1]; if ((i + j) % 2) wp.push(...a, ...c, ...b, ...b, ...c, ...d); else wp.push(...a, ...c, ...d, ...a, ...d, ...b); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.computeVertexNormals(); smoothNormals(wg);
  const wm = patch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .3, side: THREE.DoubleSide }), {
    land: true, detail: false, snow: false,
    frag: ICE, 
  });
  const wall = new THREE.Mesh(wg, wm); wall.castShadow = wall.receiveShadow = true; g.add(wall);

  // --- плато ---
  const pr = 44, pp = [], pi = [];
  for (let i = 0; i <= pr; i++) for (let j = 0; j < wa; j++) {
    const a = TAU * j / wa; const w = wallPoint(a, 1, v), r0 = Math.hypot(w.x, w.z), f = i / pr, r = r0 + (380 - r0) * Math.pow(f, 2.3);
    if (i === 0) pp.push(w.x, w.y, w.z); else pp.push(Math.cos(a) * r, THREE.MathUtils.lerp(w.y, plateau(a, r), sm(0, 9, r - r0)) + .35 * sm(0, 2, r - r0), -Math.sin(a) * r);
  }
  for (let i = 0; i < pr; i++) for (let j = 0; j < wa; j++) { const k = (j + 1) % wa, a = i * wa + j, b = i * wa + k, c = a + wa, d = b + wa; pi.push(a, c, b, b, c, d); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setIndex(pi); pg.computeVertexNormals();
  const pm = patch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .9 }), {
    land: true, detail: false, snow: false,
    frag: `vec2 q = vWP.xz; float n1 = texture2D(uNoise,q*.013).r, n2 = texture2D(uNoise,vec2(q.x*.05+q.y*.03,q.y*.16-q.x*.06)).g, n3 = texture2D(uNoise,q*.3).b;
      vec3 c = mix(vec3(.66,.75,.86),vec3(.91,.95,.99), n2*.55+n3*.45); c = mix(c, vec3(.38,.55,.68), smoothstep(.75,.45,wn.y)*.8);
      diffuseColor.rgb = c*(.86+.2*n1); normal = normalize(normal + (viewMatrix*vec4((n2-.5)*.7,0.,(n3-.5)*.5,0.)).xyz*.5);`,
  });
  const plat = new THREE.Mesh(pg, pm); plat.receiveShadow = true; g.add(plat);
  return { group: g, wall, wallPoint, topH, wallGeo: wg };
}

// сглаживаем нормали граней наполовину, чтобы лёд читался пластами, а не осколками
function smoothNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal, m = new Map(), k = (i) => `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
  for (let i = 0; i < p.count; i++) { const q = k(i), a = m.get(q) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); m.set(q, a); }
  const v = new THREE.Vector3(), f = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromArray(m.get(k(i))).normalize(); f.fromBufferAttribute(n, i).multiplyScalar(.45).addScaledVector(v, .8).normalize(); n.setXYZ(i, f.x, f.y, f.z); }
}

export const ICE = `
  float u = atan(vWP.z,vWP.x)*10.1859; float n1 = texture2D(uNoise, vec2(floor(0.)+u*.0625, vWP.y*.006)).r, n2 = texture2D(uNoise, vec2(u*.1875+.3, vWP.y*.021)).g, n3 = texture2D(uNoise, vec2(u*.5, vWP.y*.07)).b;
  float st = .5+.5*sin(vWP.y*.95+n1*5.+n2*2.);
  float fr = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.);
  vec3 deep = vec3(.065,.17,.25), mid = vec3(.26,.41,.51), pale = vec3(.70,.80,.87);
  vec3 c = mix(deep, mid, smoothstep(.2,.75,n1*.6+n2*.4+st*.18)); c = mix(c, pale, smoothstep(.50,1.0,n3*.5+st*.16+vWP.y*.013+fr*.3));
  float cr = 1.-smoothstep(.0,.03,abs(n1-.5)); c = mix(c, deep*.8, cr*.35);
  float sn = smoothstep(.42,.72, wn.y + (n3-.5)*.55 + uCover*.18); c = mix(c, vec3(.82,.88,.95), sn);
  float bs = smoothstep(7.,.5,vWP.y+n2*4.)*(1.-.75*smoothstep(.75,1.,uMelt)); c = mix(c, vec3(.78,.85,.93), bs*.75);
  diffuseColor.rgb = c; roughnessFactor = mix(.16+.3*n3,.9,max(sn,bs));
  totalEmissiveRadiance += mix(vec3(.035,.10,.145),vec3(.008,.022,.04),uNight)*(1.-sn)*(.5+n1)*(1.-bs);`;
