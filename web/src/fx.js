// Частицы целиком на GPU: дым, пар, снежные шлейфы, огонь, искры, снегопад, позёмка
import * as THREE from 'three';
import { U, SINK, MELT, mulberry } from './env.js';

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

// ---- дым и пар. emitters: {p:Vector3, type, n, size, rise, life, op}
export const SMOKE = {
  coal: { n: 16, size: [.42, 2.7], rise: 10, life: 7, op: .58, type: 0 },
  big: { n: 40, size: [1.1, 7.2], rise: 22, life: 10, op: .8, type: 0 },
  steam: { n: 12, size: [.25, 1.7], rise: 4.2, life: 2.8, op: .4, type: 1 },
  puff: { n: 9, size: [.2, 1.4], rise: 4.2, life: 3.2, op: .5, type: 0 },
  plume: { n: 7, size: [2.2, 8.5], rise: 1.2, life: 5.2, op: .34, type: 2 },
};
export function makeSmoke(emitters, opt = {}) {
  const rnd = mulberry(5), g = quad(), org = [], par = [], par2 = [], owner = [];
  emitters.forEach((e, i) => {
    const k = { ...SMOKE[e.kind], ...e };
    for (let j = 0; j < k.n; j++) { org.push(e.p.x, e.p.y, e.p.z, (j + rnd() * .7) / k.n); par.push(k.size[0], k.size[1] * (.75 + rnd() * .5), k.rise * (.8 + rnd() * .4), k.life); par2.push(k.op, k.type, rnd(), rnd()); owner.push(i); }
  });
  const ao = new THREE.InstancedBufferAttribute(new Float32Array(org), 4); if (opt.dynamic) ao.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aO', ao); g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(par), 4)); g.setAttribute('aQ', new THREE.InstancedBufferAttribute(new Float32Array(par2), 4));
  g.instanceCount = owner.length;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uCalm: { value: opt.calm ? 1 : 0 }, uGain: opt.gain || { value: 1 }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 } }, fog: true,
    vertexShader: `${SINK} attribute vec4 aO,aP,aQ; uniform float uTime,uWindN,uCalm,uPlume,uNight,uGain; uniform vec2 uWind; varying vec2 vU; varying vec4 vK; varying float vZ; varying float vTy; varying float vHot;
      void main(){ float age = fract(uTime/aP.w + aO.w); float cyc = floor(uTime/aP.w + aO.w); float r1 = fract(sin((cyc+aQ.z*77.)*12.99)*4375.5), r2 = fract(r1*91.7+aQ.w);
        float t = age*aP.w; vec3 p = aO.xyz; p.y += sinkThing(p.xz); vec2 w = uWind*(1.-uCalm)+vec2(.3,.1)*uCalm;
        float wn = uWindN*(1.-uCalm);
        float up = aP.z*(1.-pow(1.-age,1.7))*(1.-.62*min(wn,1.)*(aQ.y<1.5?1.:0.));
        p.y += up; p.xz += w*t*(aQ.y>1.5?.95:.62)*smoothstep(0.,.35,age+.12);
        float tb = age*(1.+aP.y*.25); p += vec3(sin(t*1.3+r1*6.3),sin(t*.9+r2*6.3)*.5,cos(t*1.1+r2*6.3))*tb*(.45+.5*wn);
        if(aQ.y>1.5) p.y -= age*age*7.;
        float s = mix(aP.x,aP.y,pow(age,.72)); float an = r1*6.28+t*(r2-.5)*.7; vec2 q = position.xy; q = mat2(cos(an),-sin(an),sin(an),cos(an))*q;
        vec4 mv = modelViewMatrix*vec4(p,1.); mv.xy += q*s; gl_Position = projectionMatrix*mv; vZ = -mv.z; vU = position.xy; vTy = aQ.y;
        float a = smoothstep(0.,.1,age)*pow(1.-age,1.35)*aQ.x; if(aQ.y>1.5) a *= uPlume*step(.02,uPlume);
        vK = vec4(r1,r2,age,a*uGain); vHot = smoothstep(34.,6.,length(p.xz))*smoothstep(44.,12.,p.y)*(1.-uCalm*.6); }`,
    fragmentShader: `uniform sampler2D uNoise; uniform vec3 uSmokeLit,fogColor; uniform float fogDensity,uNight,uFire; varying vec2 vU; varying vec4 vK; varying float vZ,vTy,vHot;
      void main(){ float d = length(vU); if(d>1.) discard; vec2 q = vU*.21+vK.xy*7.; float n = texture2D(uNoise,q+vK.z*.12).r*.6+texture2D(uNoise,q*2.3-vK.z*.2).g*.4;
        float a = smoothstep(1.,.15,d+(n-.5)*.95)*vK.w; if(a<.004) discard;
        float lit = .62+.38*clamp(vU.y*.6+(n-.5)*1.5+.3,0.,1.);
        vec3 alb = vTy<.5 ? mix(vec3(.13,.125,.13),vec3(.50,.52,.56),smoothstep(.05,.9,vK.z)) : vec3(.92,.95,1.);
        vec3 c = alb*uSmokeLit*lit*1.15; c += alb*vec3(1.,.36,.10)*vHot*uFire*mix(.12,.8,uNight)*(1.-.5*lit+.3);
        float f = 1.-exp(-fogDensity*fogDensity*vZ*vZ); c = mix(c,fogColor,f*.8); gl_FragColor = vec4(c,a*(1.-f*.35)); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5;
  const at = emitters.map((_, i) => [owner.indexOf(i), owner.lastIndexOf(i)]);
  mesh.setOrigin = (i, x, y, z) => { for (let j = at[i][0]; j <= at[i][1]; j++) { ao.array[j * 4] = x; ao.array[j * 4 + 1] = y; ao.array[j * 4 + 2] = z; } ao.needsUpdate = true; };
  return mesh;
}

// ---- пламя, угольки, искры (аддитивные)
export function makeFire(o) {
  // o: {p, r, flames, embers, h, scale}
  const rnd = mulberry(11), g = quad(), A = [], B = [];
  const add = (type, n) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * o.r; A.push(Math.cos(a) * r, 0, Math.sin(a) * r, rnd()); B.push(type, rnd(), rnd(), .7 + rnd() * .6); } };
  add(0, o.flames); add(1, o.embers);
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.instanceCount = A.length / 4;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uO: { value: o.p.clone() }, uH: { value: o.h }, uS: { value: o.scale }, uR: { value: o.r }, uGain: { value: o.gain ?? .3 }, uBoost: { value: o.boost ? 1 : 0 }, uCalm: { value: o.calm ? 1 : 0 } },
    vertexShader: `attribute vec4 aA,aB; uniform float uTime,uH,uS,uR,uWindN,uCalm,uForce,uBoost,uJet; uniform vec2 uWind; uniform vec3 uO; varying vec2 vU; varying vec4 vK;
      void main(){ vec2 w = uWind*(1.-uCalm); float fl = step(aB.x,.5); float life = fl>.5 ? .75+aB.y*.6 : 2.6+aB.y*3.2; float b = uForce*uBoost, age = fract((uTime+uJet*uBoost)/life+aA.w), t = age*life; vec3 p = uO + aA.xyz;
        float hi = 1.+b*(.95+.16*sin(uTime*29.)*sin(uTime*7.3)+.09*sin(uTime*47.)), tall = 1.45;   // на форсаже - струя газовой горелки: узкая, острая, рвётся толчками
        float s;
        if(fl>.5){ float k = 1.-length(aA.xz)/uR*.62; p.xz = uO.xz + aA.xz*(1.-.3*b)*(1.-age*mix(.72,.98,b)); p.y += uH*hi*age*k*aB.w; p.xz += w*t*t*.5*(.5+k)*(1.-.8*b); float sw = .22*uS*age*(1.-.7*b); p.x += sin(uTime*5.+aA.w*30.+age*5.)*sw; p.z += cos(uTime*4.3+aB.z*30.+age*4.)*sw; s = uS*(1.15-age*.85)*aB.w; tall = mix(1.45,.8+2.1*abs(viewMatrix[1].y),b); }
        else { p.y += uH*.5 + (uH*1.1+aB.z*uH*1.6)*hi*age; p.xz += w*t*.55 + vec2(sin(t*2.3+aB.y*20.),cos(t*1.9+aB.z*20.))*(.4+age*2.2)*uS*.55; s = uS*.045*(1.-age*.5)*aB.w; }
        vec4 mv = modelViewMatrix*vec4(p,1.); mv.xy += position.xy*(fl>.5 ? vec2(1.-.42*b,tall) : vec2(1.))*s; gl_Position = projectionMatrix*mv; vU = position.xy; vK = vec4(age,aA.w,fl,aB.y); }`,
    fragmentShader: `uniform sampler2D uNoise; uniform float uTime,uFire,uGain,uForce,uBoost,uJet; varying vec2 vU; varying vec4 vK;
      void main(){ float d = length(vU); if(d>1.) discard;
        if(vK.z<.5){ float a = pow(1.-d,1.5)*(1.-vK.x)*(.5+.5*sin(uTime*14.+vK.y*60.)); gl_FragColor = vec4(mix(vec3(6.,3.,.9),vec3(4.,.9,.12),vK.x)*a,a); return; }
        vec2 q = vU*vec2(.24,.17)+vec2(vK.y*9.,-uTime*.42-uJet*uBoost*.3+vK.y*3.); float b = uForce*uBoost, n = texture2D(uNoise,q).r*.6+texture2D(uNoise,q*2.4).g*.4;
        d = mix(d,length(vU*vec2(1.+.9*(vU.y*.5+.5),1.)),b);   // язык сужается к острию
        float a = smoothstep(.86,.18,d+(n-.5)*mix(1.9,1.1,b)+vK.x*.3)*smoothstep(0.,mix(.22,.08,b),vK.x)*pow(1.-vK.x,.6)*(1.+b*.3*sin(uTime*41.+vK.y*40.));
        vec3 c = mix(vec3(1.7,.62,.10),vec3(1.6,.24,.018),smoothstep(.0,.45,vK.x+(d-.4)*.5)); c = mix(c,vec3(.55,.045,.01),smoothstep(.55,1.,vK.x));
        vec3 g = mix(vec3(.14,.52,2.3),vec3(1.7,1.2,.68),smoothstep(.12,.34,vK.x)); g = mix(g,vec3(1.8,.52,.06),smoothstep(.36,.72,vK.x)); g = mix(g,vec3(1.1,.12,.015),smoothstep(.72,1.,vK.x));   // синее основание, белое ядро, рыжий кончик
        gl_FragColor = vec4(mix(c,g,b)*a*uGain*uFire,a); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; return mesh;
}

// ---- снопы искр от сварки/молотов. pts: массив Vector4 (xyz, активность)
export function makeSparks(max) {
  const N = 26, rnd = mulberry(3), g = quad(), A = [], I = [];
  for (let e = 0; e < max; e++) for (let i = 0; i < N; i++) { const a = rnd() * 6.283, s = 1.2 + rnd() * 2.6; A.push(Math.cos(a) * s, 1.5 + rnd() * 3.6, Math.sin(a) * s, rnd()); I.push(e); }
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(I), 1)); g.instanceCount = I.length;
  const pts = Array.from({ length: max }, () => new THREE.Vector4());
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uPts: { value: pts } },
    vertexShader: `attribute vec4 aA; attribute float aI; uniform vec4 uPts[${max}]; uniform float uTime; uniform vec2 uWind; varying vec2 vU; varying float vA;
      void main(){ vec4 e = uPts[int(aI)]; float beat = fract(uTime*.9+aI*.37); float age = clamp((beat-aA.w*.16)/.55,0.,1.), t = age*.62; vec3 v = aA.xyz; vec3 p = e.xyz+v*t+vec3(uWind.x*.4,-9.8,uWind.y*.4)*t*t*.5; p.y = max(p.y,.04);
        vec3 vel = v+vec3(0.,-9.8,0.)*t; vec4 mv = modelViewMatrix*vec4(p,1.); vec2 d = normalize((modelViewMatrix*vec4(vel,0.)).xy+1e-4); mv.xy += d*position.x*.11+vec2(-d.y,d.x)*position.y*.018;
        gl_Position = projectionMatrix*mv; vU = position.xy; vA = e.w*(1.-age)*step(.001,age)*step(age,.999); if(vA<.01) gl_Position = vec4(2.,2.,2.,1.); }`,
    fragmentShader: `varying vec2 vU; varying float vA; void main(){ float a = max(0.,1.-abs(vU.y))*max(0.,1.-abs(vU.x))*vA; gl_FragColor = vec4(vec3(9.,4.6,1.5)*a,a); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.pts = pts; return mesh;
}

// ---- снегопад
export function makeSnow(max = 26000) {
  const rnd = mulberry(21), g = quad(), A = []; for (let i = 0; i < max; i++) A.push(rnd(), rnd(), rnd(), rnd());
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uC: { value: new THREE.Vector3() }, uFall: { value: 2 } },
    vertexShader: `${MELT} attribute vec4 aS; uniform vec3 uSnowOff,uC; uniform float uTime,uFall,uStorm; uniform vec2 uWind; varying vec2 vU; varying float vA;
      const vec3 B = vec3(96.,58.,96.);
      void main(){ vec3 p = aS.xyz*B + uSnowOff*(.75+.5*aS.w); p += vec3(sin(uTime*.9+aS.w*40.),0.,cos(uTime*.7+aS.x*40.))*(.7-.4*uStorm); vec3 lo = uC-B*.5; p = lo + mod(p-lo,B);
        vec3 vel = vec3(uWind.x*1.15,-uFall,uWind.y*1.15); vec4 mv = modelViewMatrix*vec4(p,1.); vec2 vv = (modelViewMatrix*vec4(vel,0.)).xy; float sp = length(vv); vec2 d = sp>.01?vv/sp:vec2(0.,1.);
        float s = (.010+.014*aS.w)*(.35+max(0.,-mv.z)*.045); float st = 1.+sp*.16*(.4+uStorm); mv.xy += d*position.x*s*st + vec2(-d.y,d.x)*position.y*s; gl_Position = projectionMatrix*mv; vU = position.xy;
        float r = length(p.xz); float heat = smoothstep(4.,17.,r+max(0.,p.y-26.)); heat *= 1.-.94*meltAt(r)*smoothstep(34.,16.,p.y); vA = heat*smoothstep(4.,15.,-mv.z)*smoothstep(75.,45.,-mv.z)/(.75+.25*st); }`,
    fragmentShader: `uniform float uNight; uniform vec3 uSmokeLit; varying vec2 vU; varying float vA; void main(){ float a = smoothstep(1.,.2,length(vU))*vA; if(a<.01) discard; gl_FragColor = vec4(mix(vec3(.95,.97,1.),uSmokeLit*1.7+.10,uNight),a*.85); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 8;
  mesh.tick = (cam, look, env) => { m.uniforms.uC.value.copy(cam).lerp(look, .5); const d = cam.distanceTo(look); if (d > 80) m.uniforms.uC.value.copy(cam).add(look.clone().sub(cam).setLength(42)); m.uniforms.uFall.value = env.fall; g.instanceCount = Math.floor(max * Math.sqrt(env.n)); mesh.visible = g.instanceCount > 10; };
  return mesh;
}

// ---- позёмка: слои летящего снега над землёй
export function makeDrift() {
  const grp = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uL: { value: i } },
      vertexShader: `varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `${MELT} varying vec3 vP; uniform sampler2D uNoise; uniform vec2 uWind,uDrift; uniform float uDriftA,uL,uTime,uNight; uniform vec3 uSmokeLit;
        void main(){ vec2 w = normalize(uWind+1e-4), q = vP.xz-uDrift*(1.+uL*.16); vec2 u = vec2(dot(q,w),dot(q,vec2(-w.y,w.x))); u.y += sin(u.x*.12+uL)*1.2;
          float n = texture2D(uNoise,u*vec2(.011,.075)+uL*.37).r*.62+texture2D(uNoise,u*vec2(.031,.21)-uL*.21).g*.38; float r = length(vP.xz);
          float a = smoothstep(.56,.86,n)*uDriftA*smoothstep(12.,26.,r)*smoothstep(63.,54.,r)*(.62-.1*uL)*(1.-.92*meltAt(r)); if(a<.004) discard; gl_FragColor = vec4(mix(vec3(.93,.96,1.),uSmokeLit*1.6+.05,uNight),a); }`,
    });
    const d = new THREE.Mesh(new THREE.CircleGeometry(63, 48), m); d.rotation.x = -Math.PI / 2; d.position.y = .22 + i * .45; d.renderOrder = 4 + i * .1; grp.add(d);
  }
  grp.tick = () => { grp.visible = U.uDriftA.value > .01; };
  return grp;
}

// ---- ореолы ламп и световой конус
export function makeHalos(points) {
  const g = quad(), a = []; points.forEach((p) => a.push(p.x, p.y, p.z, p.s || 1));
  const at = new THREE.InstancedBufferAttribute(new Float32Array(a), 4); g.setAttribute('aH', at); g.instanceCount = points.length;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U },
    vertexShader: `${SINK} attribute vec4 aH; uniform float uStorm; varying vec2 vU; void main(){ vec4 mv = modelViewMatrix*vec4(aH.xyz+vec3(0.,sinkThing(aH.xz),0.),1.); mv.xyz *= 1.-.5/length(mv.xyz); mv.xy += position.xy*aH.w*(1.5+uStorm*1.3); gl_Position = projectionMatrix*mv; vU = position.xy; }`,
    fragmentShader: `uniform float uNight,uStorm; varying vec2 vU; void main(){ float d = length(vU); float a = pow(max(0.,1.-d),2.6)*mix(.07,.5+.25*uStorm,uNight); gl_FragColor = vec4(vec3(1.,.62,.28)*a,a); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.at = at; return mesh;
}
export function makeBeam(len, r0, r1) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 28, 1, true); g.translate(0, len / 2, 0); g.rotateX(Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, uLen: { value: len } },
    vertexShader: `varying float vL; varying vec3 vN,vV; uniform float uLen; varying vec3 vW; void main(){ vL = position.z/uLen; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vL; varying vec3 vN,vV,vW; uniform float uNight,uStorm; uniform sampler2D uNoise; uniform vec2 uDrift; void main(){ float e = pow(clamp(abs(dot(normalize(vN),normalize(vV))),0.,1.),2.2); float n = .6+.8*texture2D(uNoise,(vW.xz-uDrift*.7)*.04+vW.y*.05).r; float a = e*pow(clamp(1.-vL,0.,1.),1.6)*n*uNight*(.17+.22*uStorm); gl_FragColor = vec4(vec3(1.,.82,.55)*a,a); }`,
  });
  const b = new THREE.Mesh(g, m); b.renderOrder = 7; b.frustumCulled = false; return b;
}
