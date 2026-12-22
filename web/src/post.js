// Лёгкий постпроцесс: сцена в один MSAA-буфер (R11G11B10), свечение пирамидой от 1/2 до 1/64, тон, цвет и иней за один проход
import * as THREE from 'three';
import { U } from './env.js';

const VS = 'in vec3 position; out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }';
const mk = (frag, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: `precision highp float; in vec2 vUv; out vec4 o;\n${frag}`, uniforms, depthTest: false, depthWrite: false });
const LEVELS = 6;

export class Post {
  constructor(renderer, samples = 4) {
    this.r = renderer; const F = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...F, depthBuffer: true, samples, resolveDepthBuffer: false, resolveStencilBuffer: false });
    this.d = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, F)); this.u = Array.from({ length: LEVELS - 1 }, () => new THREE.WebGLRenderTarget(4, 4, F));
    this.strength = .3; this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.tri = new THREE.Mesh(g); this.tri.frustumCulled = false; this.scene.add(this.tri); this.scene.matrixWorldAutoUpdate = false;
    const px = () => ({ value: new THREE.Vector2() });
    // первый спуск: порог яркости и вес по яркости, чтобы искры не мерцали
    this.mBright = mk(`uniform sampler2D t; uniform vec2 px; vec3 s(vec2 d){ vec3 c = min(texture(t,vUv+d*px).rgb,vec3(24.)); float l = max(c.r,max(c.g,c.b)); return c*smoothstep(.95,1.5,l)/(1.+l*.12); }
      void main(){ o = vec4((s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25,1.); }`, { t: { value: null }, px: px() });
    this.mDown = mk(`uniform sampler2D t; uniform vec2 px; vec3 s(float x,float y){ return texture(t,vUv+vec2(x,y)*px).rgb; }
      void main(){ o = vec4(s(0.,0.)*.25+(s(-1.5,-1.5)+s(1.5,-1.5)+s(-1.5,1.5)+s(1.5,1.5))*.125+(s(2.,0.)+s(-2.,0.)+s(0.,2.)+s(0.,-2.))*.0625,1.); }`, { t: { value: null }, px: px() });
    this.mUp = mk(`uniform sampler2D t,b; uniform vec2 px; uniform float k; vec3 s(float x,float y){ return texture(t,vUv+vec2(x,y)*px).rgb; }
      void main(){ vec3 c = (s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))+2.*(s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))+4.*s(0.,0.); o = vec4(texture(b,vUv).rgb+c*(1./16.)*k,1.); }`, { t: { value: null }, b: { value: null }, px: px(), k: { value: .85 } });
    this.grade = { uFrost: { value: 0 }, uAsp: { value: 1 }, uFx: { value: 1 }, uBloom: { value: .3 } };
    this.mFinal = mk(`uniform sampler2D t,bl,uNoise; uniform float uTime,uFrost,uNight,uAsp,uFx,uBloom;
      vec3 RRT(vec3 v){ vec3 a = v*(v+.0245786)-.000090537, b = v*(.983729*v+.4329510)+.238081; return a/b; }
      vec3 aces(vec3 c){ const mat3 A = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); return clamp(B*RRT(A*(c/.6)),0.,1.); }
      vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(c,vec3(.41666))-.055,step(.0031308,c)); }
      void main(){ vec3 c = srgb(aces(texture(t,vUv).rgb + texture(bl,vUv).rgb*uBloom)); vec2 q = (vUv-.5)*vec2(min(uAsp,1.6),1.); float r = length(q);
        float l = dot(c,vec3(.3,.6,.1)); c = mix(c, c*vec3(.90,.98,1.10), (1.-smoothstep(.0,.55,l))*.55*uFx); c = mix(vec3(l),c,1.07); c = mix(c, smoothstep(0.,1.,c), .28*uFx); c *= 1.-smoothstep(.42,1.05,r)*.5*uFx;
        if(uFrost>.004){ vec2 fu = vUv*vec2(uAsp,1.); float n = texture(uNoise,fu*.55).r*.5+texture(uNoise,fu*1.7).g*.3+texture(uNoise,fu*4.5).a*.2; float edge = smoothstep(.36,.98,r+(n-.5)*.62)*uFrost;
          float cr = texture(uNoise,vec2(fu.x+fu.y,fu.y-fu.x)*vec2(1.2,5.)+n*.2).a*.5+texture(uNoise,fu*7.).b*.5; c = mix(c, mix(vec3(.60,.70,.79),vec3(.90,.95,.99),cr)*mix(1.,.36,uNight), edge*smoothstep(.15,.75,cr+edge*.3)*.62); }
        c += (fract(sin(dot(vUv+fract(uTime),vec2(12.9898,78.233)))*43758.5)-.5)*.018; o = vec4(c,1.); }`, { t: { value: null }, bl: { value: null }, uNoise: U.uNoise, uTime: U.uTime, uNight: U.uNight, ...this.grade });
  }
  setSize(w, h) { this.w = w; this.h = h; this.rt.setSize(w, h); for (let i = 0; i < LEVELS; i++) { const a = Math.max(2, w >> (i + 1)), b = Math.max(2, h >> (i + 1)); this.d[i].setSize(a, b); this.u[i]?.setSize(a, b); } this.grade.uAsp.value = w / h; }
  pass(m, src, dst) { const u = m.uniforms; u.t.value = src.texture; if (u.px) u.px.value.set(1 / src.width, 1 / src.height); this.tri.material = m; this.r.setRenderTarget(dst); this.r.render(this.scene, this.cam); }
  render(scene, camera) {
    const r = this.r, sh = r.shadowMap.autoUpdate; r.setRenderTarget(this.rt); r.render(scene, camera);
    const ac = r.autoClear; r.autoClear = false; r.shadowMap.autoUpdate = false;
    this.pass(this.mBright, this.rt, this.d[0]); for (let i = 1; i < LEVELS; i++) this.pass(this.mDown, this.d[i - 1], this.d[i]);
    let t = this.d[LEVELS - 1]; for (let i = LEVELS - 2; i >= 0; i--) { this.mUp.uniforms.b.value = this.d[i].texture; this.pass(this.mUp, t, this.u[i]); t = this.u[i]; }
    this.grade.uBloom.value = this.strength; this.mFinal.uniforms.bl.value = t.texture; this.pass(this.mFinal, this.rt, null);
    r.autoClear = ac; r.shadowMap.autoUpdate = sh;
  }
}
