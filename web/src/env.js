// Общие uniform-ы, шум, небо, свет, погода
import * as THREE from 'three';

// ---------- тайловый шум ----------
function makeNoise(size = 256) {
  const rnd = mulberry(7), data = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const acc = new Float32Array(size * size);
    let amp = 1, tot = 0;
    for (let o = 0; o < 6; o++) {
      const n = (ch === 3 ? 16 : 4) << o; if (n > size) break;
      const g = new Float32Array(n * n).map(() => rnd());
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const fx = x / size * n, fy = y / size * n, x0 = fx | 0, y0 = fy | 0;
        let u = fx - x0, v = fy - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
        acc[y * size + x] += amp * ((g[y0 * n + x0] * (1 - u) + g[y0 * n + x1] * u) * (1 - v) + (g[y1 * n + x0] * (1 - u) + g[y1 * n + x1] * u) * v);
      }
      tot += amp; amp *= .55;
    }
    let lo = 1e9, hi = -1e9;
    for (const a of acc) { lo = Math.min(lo, a); hi = Math.max(hi, a); }
    for (let i = 0; i < acc.length; i++) data[i * 4 + ch] = 255 * (acc[i] - lo) / (hi - lo);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
export function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// шум на CPU для рельефа
export const PERM = (() => { const r = mulberry(42), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0;[p[i], p[j]] = [p[j], p[i]]; } return [...p, ...p]; })();
const P = PERM;
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const h = (a, b) => P[P[a & 255] + (b & 255)] / 255;
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}
export function fbm(x, y, o = 4) { let s = 0, a = .5, t = 0; for (let i = 0; i < o; i++) { s += a * noise2(x, y); t += a; x = x * 2.03 + 17; y = y * 2.03 + 5; a *= .5; } return s / t; }

export const U = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) }, uWindN: { value: .1 }, uSnowOff: { value: new THREE.Vector3() },
  uDrift: { value: new THREE.Vector2() }, uDriftA: { value: 0 }, uCover: { value: .3 }, uNight: { value: 0 }, uFire: { value: 1 }, uNoise: { value: makeNoise() },
  uCut: { value: new THREE.Vector3(0, 1, 0) }, uPlume: { value: 0 }, uSmokeLit: { value: new THREE.Color(1, 1, 1) }, uOver: { value: 0 }, uStorm: { value: 0 },
  uForce: { value: 0 }, uJet: { value: 0 }, uMelt: { value: 0 },   // форсаж: жар топки, набежавшее ускоренное время пламени и докуда дошло тепло
};

// Форсаж: волна тепла стартует от кромки снега у котла (ближе снега и так нет) и доходит до стен впадины, плато над ней остаётся в снегу
export const MELT = `uniform float uMelt;
  float meltAt(float r){ float f = 22.+uMelt*56.; return uMelt<.001 ? 0. : smoothstep(0.,.05,uMelt)*(1.-smoothstep(f-15.,f,r))*(1.-smoothstep(62.,66.,r)); }`;

// Ближний к зрителю край ледника опускается, чтобы камера шла в одной плоскости и стена не закрывала город.
// uCut: xy - направление на камеру, z - сила. Рельеф приседает почти до уровня дна, а то, что стоит на плато, уходит под снег
export const SINK = `uniform vec3 uCut;
  float cutK(vec2 p, float a, float b){ return uCut.z<.001 ? 0. : smoothstep(2.,24.,dot(p,uCut.xy))*smoothstep(a,b,length(p))*uCut.z; }
  float sinkLand(vec3 p){ return -max(p.y-3.2,0.)*.94*cutK(p.xz,56.,61.); }
  float sinkLean(vec3 p){ return -max(p.y-3.2,0.)*.94*cutK(p.xz,49.,55.); }
  float sinkThing(vec2 p){ return -70.*smoothstep(0.,.3,cutK(p,66.,70.)); }`;
const sms = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/** какой край опустить при камере P и точке взгляда T: тот, что за спиной у зрителя; пока смотрим на плато, ничего не опускаем */
export const cutOf = (P, T, out) => { const x = P.x - T.x, z = P.z - T.z, l = Math.hypot(x, z); return l > .3 ? out.set(x / l, z / l, 1 - sms(60, 70, Math.hypot(T.x, T.z))) : out; };
export const cutK = (c, x, z, a, b) => c.z < .001 ? 0 : sms(2, 24, x * c.x + z * c.y) * sms(a, b, Math.hypot(x, z)) * c.z;
/** то же правило на процессоре: виден ли сейчас предмет на плато */
export const isSunk = (x, z) => { const c = U.uCut.value, r = Math.hypot(x, z); return r > 66 && c.z > .1 && x * c.x + z * c.y > 6; };

// ---------- патч стандартного материала: снег сверху, детализация, качание ----------
export function patch(mat, o = {}) {
  const key = JSON.stringify(o) + (o.vert || '');
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; uniform float uTime,uWindN; uniform vec2 uWind; ${o.sink === false ? '' : SINK} ${o.head || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.normalCode || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.beginCode || ''}\n${o.sway ? SWAY[o.sway] : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wpp = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wpp = instanceMatrix*wpp;
        #endif
        vWP = (modelMatrix*wpp).xyz;
        ${o.sink === false ? '' : `{ ${o.land ? 'float sk = sinkLand(vWP);' : o.lean ? 'float sk = sinkLean(vWP);' : `vec2 so = vWP.xz;
        #ifdef USE_INSTANCING
          so = (modelMatrix*instanceMatrix[3]).xz;
        #endif
        float sk = sinkThing(so);`} mvPosition.xyz += (viewMatrix*vec4(0.,sk,0.,0.)).xyz; gl_Position = projectionMatrix*mvPosition; }`}`)
      // на опущенном снегу нет теней от того, что ушло под него
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        ${o.land ? `#ifdef USE_SHADOWMAP
          worldPosition.y += 60.*cutK(vWP.xz,56.,61.);
        #endif` : ''}`);
    if (o.clamp) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.7)); reflectedLight.directDiffuse = min(reflectedLight.directDiffuse, vec3(.6));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; uniform float uCover,uTime,uNight,uFire; uniform sampler2D uNoise; ${MELT} ${o.fragHead || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 wn = inverseTransformDirection(normal, viewMatrix);
        ${o.detail === false ? '' : `float dt = texture2D(uNoise, vWP.xz*.31+vWP.y*vec2(.27,.33)).g*.5 + texture2D(uNoise, vWP.zy*.9+vWP.x*.41).b*.5;
          diffuseColor.rgb *= .78+.44*dt; roughnessFactor = clamp(roughnessFactor*(.8+.4*dt),.05,1.);`}
        ${o.frag || ''}
        ${o.snow === false ? '' : `
          float hot = smoothstep(${o.hotOut || '24.'},${o.hotIn || '9.'}, length(vWP.xz));
          float sn = texture2D(uNoise, vWP.xz*.17).r*.6 + texture2D(uNoise, vWP.xz*.7+vWP.y*.2).g*.4;
          float cv = smoothstep(.62,.8, wn.y*.75 + (sn-.5)*.7 + uCover*.55*(1.-hot) - .18 - hot*.5);
          cv *= smoothstep(.0,.35,uCover)*(1.-meltAt(length(vWP.xz)+(sn-.5)*14.));   // после форсажа остаётся только снег самой модели
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80,.86,.93), cv*.94); roughnessFactor = mix(roughnessFactor,.85,cv); metalnessFactor *= 1.-cv;`}
        }`);
    o.after?.(s);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
const SWAY = {
  tree: `{ float h = max(transformed.y,0.); vec4 ip = vec4(0.,0.,0.,1.); mat3 im = mat3(1.);
    #ifdef USE_INSTANCING
      ip = instanceMatrix*ip; im = mat3(instanceMatrix);
    #endif
    float k = uTime*(1.4+uWindN*2.6)+ip.x*.35+ip.z*.27;
    vec2 w = uWind*(.35+.3*sin(k)+.12*sin(k*2.7+h)) + .25*vec2(sin(k*1.7),cos(k*1.3))*uWindN;
    vec3 wl = transpose(im)*vec3(w.x,0.,w.y)/dot(im[0],im[0]);
    transformed += wl*h*h*.0042; }`,
  tent: `{ float h = smoothstep(.9,1.8,transformed.y)*smoothstep(3.6,2.6,transformed.y); vec3 ii = vec3(0.);
    #ifdef USE_INSTANCING
      ii = instanceMatrix[3].xyz;
    #endif
    float a = atan(transformed.x,transformed.z);
    transformed += objectNormal*h*uWindN*.13*(sin(uTime*(6.+uWindN*9.)+a*5.+ii.x)+.6*sin(uTime*13.+transformed.y*4.+a*9.)); }`,
};

// ---------- небо ----------
export function makeSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { ...U, uSun: { value: new THREE.Vector3(0, .3, 1) }, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform vec3 uSun,uTop,uHor,uSunC; uniform float uTime,uNight,uOver; uniform sampler2D uNoise; uniform vec2 uDrift;
      void main(){ vec3 d = normalize(vD); float y = max(d.y,0.);
        vec3 c = mix(uHor,uTop, pow(smoothstep(0.,.75,y),.62));
        float sd = max(dot(d,normalize(uSun)),0.);
        c += uSunC*(pow(sd,900.)*9. + pow(sd,24.)*.34 + pow(sd,5.)*.16)*(1.-uOver*.85);
        // halo - ледяное гало вокруг солнца
        float ha = acos(sd); c += uSunC*.09*exp(-pow((ha-.38)*22.,2.))*(1.-uOver);
        vec2 q = d.xz/(y+.22);
        float cl = texture2D(uNoise,q*.055+uDrift*.0004).r*.65+texture2D(uNoise,q*.16+uDrift*.0009).g*.35;
        float cm = smoothstep(.62-uOver*.42,.86-uOver*.25,cl)*smoothstep(.0,.16,d.y);
        c = mix(c, mix(uHor*1.06, uHor*.8+uSunC*.12, smoothstep(.3,.9,cl)), cm*.75);
        if(uNight>.01){
          vec3 g = d*105.; vec3 id = floor(g); float h = fract(sin(dot(id,vec3(127.1,311.7,74.7)))*43758.5);
          float st = smoothstep(.985,1.,h)*smoothstep(.30,.05,length(fract(g)-.5))*1.6*(.6+.4*sin(uTime*2.+h*90.));
          c += vec3(.75,.85,1.)*st*1.6*uNight*(1.-uOver)*smoothstep(.02,.25,d.y);
          float az = atan(d.x,-d.z); float band = d.y*3.2 - 1.05 - .35*sin(az*2.+uTime*.05) - .5*texture2D(uNoise,vec2(az*.18,uTime*.004)).r;
          float ray = texture2D(uNoise,vec2(az*1.1+uTime*.01,.3+d.y*.05)).g;
          float au = exp(-band*band*9.)*(.35+ray)+.45*smoothstep(0.,.1,band)*exp(-band*3.2)*ray;
          c += mix(vec3(.08,.55,.42),vec3(.30,.22,.62),smoothstep(-.1,.6,band))*au*.55*uNight*(1.-uOver)*smoothstep(1.9,.5,abs(az));
        }
        gl_FragColor = vec4(c,1.); }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), m);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}

// ---------- режимы ----------
export const WEATHER = {
  clear: { name: 'Без снега', cover: .34, fog: .0032, n: 0, over: .12, sun: 1, frost: .0, storm: 0, fall: 1.2, t: 0 },
  snow: { name: 'Снег', cover: .68, fog: .0046, n: .36, over: .6, sun: .58, frost: .22, storm: .25, fall: 2.2, t: -7 },
  storm: { name: 'Метель', cover: 1.05, fog: .0112, n: 1, over: 1, sun: .12, frost: 1, storm: 1, fall: 3.4, t: -24 },
};
export const WIND = [{ name: 'Слабый', v: 1.6, n: .12 }, { name: 'Сильный', v: 6.5, n: .5 }, { name: 'Мощный', v: 14, n: 1 }];

const C = (h) => new THREE.Color(h);
const DAY = { top: C('#4f7fae'), hor: C('#c3d3df'), sunC: C('#ffdcb0'), hemiS: C('#b7d0e8'), hemiG: C('#8e9cac'), hemi: 1.15, dir: 3.1, fog: C('#b9c9d6'), env: .55 };
const NIGHT = { top: C('#050b1a'), hor: C('#16243b'), sunC: C('#7fa3d8'), hemiS: C('#37527d'), hemiG: C('#101827'), hemi: .52, dir: .62, fog: C('#121e33'), env: .13 };
const GREY_D = C('#a7b4c0'), GREY_N = C('#141d2c');

const HEAT_UP = 6.5, COOL = 11.5, JET = 2.6;   // за сколько секунд форсаж растапливает впадину и за сколько её снова заносит; JET - насколько быстрее работает котёл
const CLEAR = 42;   // ближе этого туман в полную силу, дальше его не прибавляется
const TMP = Array.from({ length: 16 }, () => new THREE.Color()), DIR = new THREE.Vector3(); let ti = 0;

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene; this.sky = makeSky(); scene.add(this.sky);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true;
    const sh = this.sun.shadow; sh.autoUpdate = false; sh.mapSize.set(4096, 4096); sh.bias = -.0004; sh.normalBias = .06; sh.radius = 3;
    Object.assign(sh.camera, { left: -66, right: 66, top: 66, bottom: -66, near: 10, far: 330 });
    scene.add(this.sun, this.sun.target);
    // генератор: верхний факел и радиальный свет с тенями от зданий
    this.fire = new THREE.PointLight('#ff7a2c', 0, 90, 1.7); this.fire.position.set(0, 15, 0); this.fire.castShadow = true;
    this.fire.shadow.mapSize.set(1024, 1024); this.fire.shadow.bias = -.004; this.fire.shadow.normalBias = .12; this.fire.shadow.radius = 4; this.fire.shadow.camera.near = 1; this.fire.shadow.camera.far = 95;
    this.fire.shadow.autoUpdate = false;
    this.torch = new THREE.PointLight('#ff8a3a', 0, 60, 1.6); this.torch.position.set(0, 28, 0);
    scene.add(this.fire, this.torch);
    scene.fog = new THREE.FogExp2(0xffffff, .004);
    this.cur = { night: 0, cover: .3, fog: .003, n: 0, over: .1, sun: 1, frost: 0, storm: 0, fall: 1.2, wv: 1.6, wn: .12, force: 0, melt: 0 };
    this.target = { night: 0, weather: 'clear', wind: 0, boost: false };
    this.az = 0; this.gust = 1; this.snap = true;
    // карта отражений из дневного неба
    this.apply();
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); const sk = makeSky();
    sk.material.uniforms.uTop.value.copy(DAY.top); sk.material.uniforms.uHor.value.copy(DAY.hor); sk.material.uniforms.uSunC.value.copy(DAY.sunC); sk.material.uniforms.uSun.value.set(-.7, .45, .5);
    es.add(sk); const fl = new THREE.Mesh(new THREE.CircleGeometry(400, 24), new THREE.MeshBasicMaterial({ color: '#7d8894' })); fl.rotation.x = -Math.PI / 2; fl.position.y = -8; es.add(fl);
    this.envTex = scene.environment = pm.fromScene(es, .02, .1, 1000).texture;
  }
  update(dt) {
    const c = this.cur, T = WEATHER[this.target.weather], W = WIND[this.target.wind], k = this.snap ? 1 : 1 - Math.exp(-dt * 1.1);
    for (const p of ['cover', 'fog', 'n', 'over', 'sun', 'frost', 'storm', 'fall']) c[p] += (T[p] - c[p]) * k;
    c.night += (this.target.night - c.night) * (this.snap ? 1 : 1 - Math.exp(-dt * .9));
    c.wv += (W.v - c.wv) * k; c.wn += (W.n - c.wn) * k;
    const b = +this.target.boost; c.force += (b - c.force) * (this.snap ? 1 : 1 - Math.exp(-dt * (b ? 5 : 1.3))); c.melt = this.snap ? b : Math.min(1, Math.max(0, c.melt + dt * (b ? 1 / HEAT_UP : -1 / COOL)));
    U.uForce.value = c.force; U.uJet.value += dt * c.force * JET; U.uMelt.value = c.melt; this.snap = false;
    const t = U.uTime.value += dt;
    this.gust = .82 + .3 * Math.sin(t * .37) * Math.sin(t * .83 + 1) + .22 * Math.sin(t * 1.9) * Math.sin(t * .29);
    const a = -.5 + .22 * Math.sin(t * .07), v = c.wv * this.gust;
    U.uWind.value.set(Math.cos(a) * v, Math.sin(a) * v); U.uWindN.value = c.wn * this.gust;
    U.uDrift.value.x += U.uWind.value.x * dt; U.uDrift.value.y += U.uWind.value.y * dt;
    U.uSnowOff.value.x += U.uWind.value.x * dt * 1.15; U.uSnowOff.value.z += U.uWind.value.y * dt * 1.15; U.uSnowOff.value.y -= c.fall * dt;
    U.uCover.value = c.cover; U.uNight.value = c.night; U.uOver.value = c.over; U.uStorm.value = c.storm;
    U.uDriftA.value = Math.min(1, (.12 + c.storm * .75 + c.cover * .1) * Math.max(0, c.wn * 1.25 - .08)) * (.6 + .4 * this.gust);
    U.uPlume.value = Math.max(0, c.wn - .2) * (.55 + .6 * c.storm);
    U.uFire.value = .9 + .1 * Math.sin(t * 9.1) * Math.sin(t * 5.3) + .08 * Math.sin(t * 17.3 + Math.sin(t * 3)) + c.force * (.17 * Math.sin(t * 31) * Math.sin(t * 7.3) + .09 * Math.sin(t * 47 + 2 * Math.sin(t * 5)));   // на форсаже огонь бьётся чаще и сильнее
    this.apply();
  }
  /** dist - до точки взгляда: чем дальше отведена камера, тем реже туман, иначе город тонет в молоке */
  thin(dist) { this.scene.fog.density = this.cur.fog * Math.min(1, CLEAR / dist); }
  apply() {
    const c = this.cur, n = c.night, mix = (a, b) => TMP[ti++ % 16].lerpColors(a, b, n), S = this.sky.material.uniforms;
    const grey = mix(GREY_D, GREY_N);
    S.uTop.value.copy(mix(DAY.top, NIGHT.top)).lerp(grey, c.over * .8); S.uHor.value.copy(mix(DAY.hor, NIGHT.hor)).lerp(grey, c.over * .8);
    S.uSunC.value.copy(mix(DAY.sunC, NIGHT.sunC));
    const sunA = 2.45 + n * .9; const el = THREE.MathUtils.lerp(.5, .85, n);
    const dir = DIR.set(Math.cos(sunA) * Math.cos(el), Math.sin(el), Math.sin(sunA) * Math.cos(el));
    S.uSun.value.copy(dir); this.sun.position.copy(dir).multiplyScalar(150);
    this.sun.color.copy(S.uSunC.value); this.sun.intensity = THREE.MathUtils.lerp(DAY.dir, NIGHT.dir, n) * (.12 + .88 * c.sun);
    this.hemi.color.copy(mix(DAY.hemiS, NIGHT.hemiS)); this.hemi.groundColor.copy(mix(DAY.hemiG, NIGHT.hemiG));
    this.hemi.intensity = THREE.MathUtils.lerp(DAY.hemi, NIGHT.hemi, n) * (1 + c.over * .25);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(DAY.env, NIGHT.env, n) * (1 - c.over * .25);
    this.scene.fog.color.copy(mix(DAY.fog, NIGHT.fog)).lerp(grey, c.over * .6); this.scene.fog.density = c.fog;
    // на форсаже котёл заливает светом всю впадину: ярче, дальше и с меньшим спадом
    const f = U.uFire.value * (1 + c.force * .8), far = c.force; this.fire.distance = 90 + 50 * far; this.fire.decay = 1.7 - .3 * far; this.torch.distance = 60 + 80 * far; this.torch.decay = 1.6 - .3 * far; this.torch.position.y = 28 + 9 * far;
    this.fire.intensity = THREE.MathUtils.lerp(130, 430, n) * f; this.torch.intensity = THREE.MathUtils.lerp(55, 150, n) * f;
    U.uSmokeLit.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * .55).add(TMP[ti++ % 16].copy(this.sun.color).multiplyScalar(this.sun.intensity * .16));
  }
}
