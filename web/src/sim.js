// Обёртка над ядром симуляции (Rust -> WebAssembly). Память общая: JS и видеокарта читают результат без копирования
import url from './sim.wasm?url';
import { PERM } from './env.js';
import { PADS } from './terrain.js';

const load = async () => { try { return (await WebAssembly.instantiateStreaming(fetch(url))).instance; } catch { return (await WebAssembly.instantiate(await (await fetch(url)).arrayBuffer())).instance; } };
export const W = (await load()).exports;
const mem = W.memory.buffer, f = (i, n) => new Float32Array(mem, W.ptr(i), n);
export const N = { AF: 24, PEOPLE: 128, PATH: 64, BONES: 61, ROBOTS: 16, MECH: 512, MF: 32, STAT: 2048, BATCH: 96 };
export const F = { x: 0, z: 1, h: 2, v: 3, phase: 4, speed: 5, act: 6, wait: 7, face: 8, pi: 9, pn: 10, seed: 11, scale: 12, tool: 13, variant: 14, vis: 15, sled: 16, working: 17, walkW: 18, workW: 19, time: 20, y: 21, coat: 22 };
export const M = {
  agents: f(2, 160 * N.AF), paths: f(3, 160 * N.PATH * 2), events: new Uint32Array(mem, W.ptr(4), 160), pM: f(5, N.PEOPLE * 16), pA: f(6, N.PEOPLE * 4), pB: f(7, N.PEOPLE * 4), sledM: f(8, 256), sled: f(22, 80),
  rest: f(9, N.BONES * 4), bones: f(10, N.ROBOTS * N.BONES * 12), rMark: f(11, 24), rOut: f(12, N.ROBOTS * 20), mech: f(13, N.MECH * N.MF), mechM: f(14, N.MECH * 16), mam: f(15, 2 * 13 * 16),
  statM: f(16, N.STAT * 16), statS: f(17, N.STAT * 4), near: f(18, N.STAT * 16), far: f(19, N.STAT * 16), batch: f(20, N.BATCH * 6), planes: f(21, 24), fM: f(23, N.PEOPLE * 16), fA: f(24, N.PEOPLE * 4), fB: f(25, N.PEOPLE * 4),
  colT: f(26, 5120 * 32 * 9), colS: f(27, 5120 * 4), colB: f(28, 224 * 12), colM: f(29, 8 * 16), colO: f(30, 4),
};
new Uint8Array(mem, W.ptr(0), 512).set(PERM);
PADS.forEach((p, i) => f(1, 32).set([p[0], p[1], p[2], 0], i * 4));

// виды движения механизмов: имя узла модели -> [вид, скорость]
const KIND = [[/^spin_wheel0/, 1, 1], [/^spin_wheel/, 1, -1], [/^cage/, 2], [/^piston/, 3], [/^slide_log/, 4], [/^slide_bell/, 8], [/^yaw_head/, 5, .32], [/^yaw_jib/, 12], [/^sway/, 6], [/^ram/, 7], [/^belt/, 9], [/^skip/, 10], [/^funi/, 11], [/^wind_/, 13], [/^spin_drill/, 14, 5.5],
  [/^spin_gear0/, 0, .42], [/^spin_gear1/, 0, -.42], [/^spin_pinion0/, 0, -.993], [/^spin_pinion1/, 0, .993], [/^spin_g0/, 0, .6], [/^spin_g1/, 0, -1.08], [/^spin_g2/, 0, .83], [/^spin_saw/, 0, 14], [/^spin_fly1/, 0, -2.6], [/^spin_fly/, 0, 3], [/^spin_prop0/, 0, 13], [/^spin_prop1/, 0, -13], [/^spin_valve/, 0, .12], [/^spin_hand/, 0, -.09], [/^spin_axle/, 0, 2], [/^spin/, 0, 1]];
export const nodeName = (o) => o.name.split('__')[1];
export const mechKind = (o) => { const n = nodeName(o); return n && !n.endsWith('_mesh') ? KIND.find(([re]) => re.test(n)) : null; };
let mechTop = 0; export const STAGE_MECH = 448;
export const allocMech = (n) => { const a = mechTop; mechTop += n; if (mechTop > STAGE_MECH) throw new Error('механизмов больше, чем мест в ядре'); return a; };
export const mechCount = () => mechTop;
/** записать механизм i: базовая матрица H (Matrix4.elements), узел модели и зерно */
export function putMech(i, H, node, seed = 0) { const k = mechKind(node) || [0, 99, 0], o = i * N.MF, a = M.mech; a.set(H, o); a[o + 16] = node.position.x; a[o + 17] = node.position.y; a[o + 18] = node.position.z; a[o + 19] = node.quaternion.x; a[o + 20] = node.quaternion.y; a[o + 21] = node.quaternion.z; a[o + 22] = node.quaternion.w; a[o + 23] = k[1]; a[o + 24] = seed; a[o + 25] = k[2] ?? 0; a[o + 26] = seed * 6; }
