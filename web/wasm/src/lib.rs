//! Покадровое ядро «Котла-9»: жители, скелеты «Спрутов», шаг «Мамонта», механизмы, отсечение и LOD.
//! Память статическая и не растёт: JS держит на неё постоянные typed array и отдаёт их прямо в GPU.
#![allow(static_mut_refs)]
use std::f32::consts::PI;
const TAU: f32 = PI * 2.0;

pub const MAXA: usize = 160; // жители 0..PEOPLE, дальше роботы
pub const PEOPLE: usize = 128;
pub const PATH: usize = 64;
pub const AF: usize = 24;
pub const BONES: usize = 61;
pub const ROBOTS: usize = 16;
pub const MECH: usize = 512;
pub const MF: usize = 32;
pub const STAT: usize = 2048;
pub const BATCH: usize = 96;

// поля записи жителя
const X: usize = 0; const Z: usize = 1; const H: usize = 2; const V: usize = 3; const PHASE: usize = 4; const SPEED: usize = 5;
const ACT: usize = 6; const WAIT: usize = 7; const FACE: usize = 8; const PI_: usize = 9; const PN: usize = 10; const SEED: usize = 11;
const SCALE: usize = 12; const TOOL: usize = 13; const VARIANT: usize = 14; const VIS: usize = 15; const SLED: usize = 16; const WORKING: usize = 17;
const WALKW: usize = 18; const WORKW: usize = 19; const TIME: usize = 20; const Y: usize = 21; const COAT: usize = 22;

static mut PERM: [u8; 512] = [0; 512];
static mut PADS: [[f32; 4]; 8] = [[0.0; 4]; 8];
static mut AG: [[f32; AF]; MAXA] = [[0.0; AF]; MAXA];
static mut PATHS: [[[f32; 2]; PATH]; MAXA] = [[[0.0; 2]; PATH]; MAXA];
static mut EVENTS: [u32; MAXA] = [0; MAXA];
static mut P_M: [[f32; 16]; PEOPLE] = [[0.0; 16]; PEOPLE];
static mut P_A: [[f32; 4]; PEOPLE] = [[0.0; 4]; PEOPLE];
static mut P_B: [[f32; 4]; PEOPLE] = [[0.0; 4]; PEOPLE];
static mut Q_M: [[f32; 16]; PEOPLE] = [[0.0; 16]; PEOPLE]; // все жители, до отсечения
static mut Q_A: [[f32; 4]; PEOPLE] = [[0.0; 4]; PEOPLE];
static mut Q_B: [[f32; 4]; PEOPLE] = [[0.0; 4]; PEOPLE];
static mut F_M: [[f32; 16]; PEOPLE] = [[0.0; 16]; PEOPLE]; // дальняя детализация
static mut F_A: [[f32; 4]; PEOPLE] = [[0.0; 4]; PEOPLE];
static mut F_B: [[f32; 4]; PEOPLE] = [[0.0; 4]; PEOPLE];
static mut SL: [[f32; 5]; 16] = [[0.0; 5]; 16];
static mut SL_M: [[f32; 16]; 16] = [[0.0; 16]; 16];
static mut REST: [[f32; 4]; BONES] = [[0.0; 4]; BONES]; // xyz покоя, w - родитель
static mut BONE: [[[f32; 12]; BONES]; ROBOTS] = [[[0.0; 12]; BONES]; ROBOTS];
static mut R_MARK: [[f32; 3]; 8] = [[0.0; 3]; 8]; // 0..2 дым, 2 глаз (в системе робота), 3..5 смещение ламп от кости
static mut R_OUT: [[[f32; 4]; 5]; ROBOTS] = [[[0.0; 4]; 5]; ROBOTS];
static mut ME: [[f32; MF]; MECH] = [[0.0; MF]; MECH];
static mut ME_M: [[f32; 16]; MECH] = [[0.0; 16]; MECH];
static mut MAM: [[[f32; 16]; 13]; 2] = [[[0.0; 16]; 13]; 2];
static mut ST_M: [[f32; 16]; STAT] = [[0.0; 16]; STAT];
static mut ST_S: [[f32; 4]; STAT] = [[0.0; 4]; STAT];
static mut ST_L: [u8; STAT] = [0; STAT];
static mut OUT_N: [[f32; 16]; STAT] = [[0.0; 16]; STAT];
static mut OUT_F: [[f32; 16]; STAT] = [[0.0; 16]; STAT];
static mut BA: [[f32; 6]; BATCH] = [[0.0; 6]; BATCH]; // начало, число, дистанция LOD, -> рядом, далеко, изменилось
static mut PLANES: [[f32; 4]; 6] = [[0.0; 4]; 6];
// столкновения камеры: треугольники моделей пучками по 32, у каждого пучка своя сфера
const CL: usize = 5120; const CT: usize = 32; const COLS: usize = 224;
static mut C_T: [[[f32; 9]; CT]; CL] = [[[0.0; 9]; CT]; CL];
static mut C_S: [[f32; 4]; CL] = [[0.0; 4]; CL];
static mut C_B: [[f32; 12]; COLS] = [[0.0; 12]; COLS]; // источник матриц, первая, число, первый пучок, пучков, сфера xyzr, правило
static mut C_M: [[f32; 16]; 8] = [[0.0; 16]; 8]; // свободные тела: 0 мир, 1 дирижабль, 2..5 вагонетки
static mut C_O: [f32; 4] = [0.0; 4]; // ближайшая точка

#[no_mangle]
pub extern "C" fn ptr(i: u32) -> usize {
    unsafe {
        match i {
            0 => PERM.as_ptr() as usize, 1 => PADS.as_ptr() as usize, 2 => AG.as_ptr() as usize, 3 => PATHS.as_ptr() as usize, 4 => EVENTS.as_ptr() as usize,
            5 => P_M.as_ptr() as usize, 6 => P_A.as_ptr() as usize, 7 => P_B.as_ptr() as usize, 8 => SL_M.as_ptr() as usize, 9 => REST.as_ptr() as usize,
            10 => BONE.as_ptr() as usize, 11 => R_MARK.as_ptr() as usize, 12 => R_OUT.as_ptr() as usize, 13 => ME.as_ptr() as usize, 14 => ME_M.as_ptr() as usize,
            15 => MAM.as_ptr() as usize, 16 => ST_M.as_ptr() as usize, 17 => ST_S.as_ptr() as usize, 18 => OUT_N.as_ptr() as usize, 19 => OUT_F.as_ptr() as usize,
            20 => BA.as_ptr() as usize, 21 => PLANES.as_ptr() as usize, 22 => SL.as_ptr() as usize, 23 => F_M.as_ptr() as usize, 24 => F_A.as_ptr() as usize, 25 => F_B.as_ptr() as usize,
            26 => C_T.as_ptr() as usize, 27 => C_S.as_ptr() as usize, 28 => C_B.as_ptr() as usize, 29 => C_M.as_ptr() as usize, 30 => C_O.as_ptr() as usize,
            _ => 0,
        }
    }
}

// ---------- математика ----------
#[inline] fn sm(a: f32, b: f32, x: f32) -> f32 { let t = ((x - a) / (b - a)).clamp(0.0, 1.0); t * t * (3.0 - 2.0 * t) }
#[inline] fn wrap(a: f32) -> f32 { (a + PI).rem_euclid(TAU) - PI }
type V3 = [f32; 3];
type Q = [f32; 4];
#[inline] fn add(a: V3, b: V3) -> V3 { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
#[inline] fn sub(a: V3, b: V3) -> V3 { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
#[inline] fn mul(a: V3, k: f32) -> V3 { [a[0] * k, a[1] * k, a[2] * k] }
#[inline] fn dot(a: V3, b: V3) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
#[inline] fn cross(a: V3, b: V3) -> V3 { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
#[inline] fn norm(a: V3) -> V3 { mul(a, 1.0 / dot(a, a).sqrt().max(1e-6)) }
#[inline] fn qmul(a: Q, b: Q) -> Q {
    [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
     a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
}
#[inline] fn qmat(q: Q) -> [V3; 3] { // столбцы
    let (x, y, z, w) = (q[0], q[1], q[2], q[3]);
    [[1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + z * w), 2.0 * (x * z - y * w)],
     [2.0 * (x * y - z * w), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + x * w)],
     [2.0 * (x * z + y * w), 2.0 * (y * z - x * w), 1.0 - 2.0 * (x * x + y * y)]]
}
#[inline] fn mv(m: &[V3; 3], v: V3) -> V3 { add(add(mul(m[0], v[0]), mul(m[1], v[1])), mul(m[2], v[2])) }
#[inline] fn euler_yxz(x: f32, y: f32, z: f32) -> Q {
    let ((s1, c1), (s2, c2), (s3, c3)) = ((x * 0.5).sin_cos(), (y * 0.5).sin_cos(), (z * 0.5).sin_cos());
    [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3]
}
#[inline] fn axis(i: usize, a: f32) -> Q { let (s, c) = (a * 0.5).sin_cos(); let mut q = [0.0, 0.0, 0.0, c]; q[i] = s; q }
#[inline] fn put(o: &mut [f32; 16], m: &[V3; 3], p: V3, k: f32) {
    *o = [m[0][0] * k, m[0][1] * k, m[0][2] * k, 0.0, m[1][0] * k, m[1][1] * k, m[1][2] * k, 0.0, m[2][0] * k, m[2][1] * k, m[2][2] * k, 0.0, p[0], p[1], p[2], 1.0];
}
#[inline] fn yaw(o: &mut [f32; 16], x: f32, y: f32, z: f32, h: f32, k: f32) { let (s, c) = h.sin_cos(); put(o, &[[c, 0.0, -s], [0.0, 1.0, 0.0], [s, 0.0, c]], [x, y, z], k) }

// ---------- рельеф (тот же, что в terrain.js) ----------
fn noise2(x: f32, y: f32) -> f32 {
    let (xf, yf) = (x.floor(), y.floor()); let (mut u, mut v) = (x - xf, y - yf); u = u * u * (3.0 - 2.0 * u); v = v * v * (3.0 - 2.0 * v);
    let (xi, yi) = (xf as i32, yf as i32);
    let h = |a: i32, b: i32| unsafe { PERM[PERM[(a & 255) as usize] as usize + (b & 255) as usize] as f32 / 255.0 };
    (h(xi, yi) * (1.0 - u) + h(xi + 1, yi) * u) * (1.0 - v) + (h(xi, yi + 1) * (1.0 - u) + h(xi + 1, yi + 1) * u) * v
}
fn fbm(mut x: f32, mut y: f32, o: u32) -> f32 { let (mut s, mut a, mut t) = (0.0, 0.5, 0.0); for _ in 0..o { s += a * noise2(x, y); t += a; x = x * 2.03 + 17.0; y = y * 2.03 + 5.0; a *= 0.5; } s / t }
#[no_mangle]
pub extern "C" fn ground_y(x: f32, z: f32) -> f32 {
    let r = (x * x + z * z).sqrt(); if r < 39.0 { return 0.0; }
    let mut y = (fbm(x * 0.09 + 9.0, z * 0.09 + 4.0, 3) - 0.5) * 1.3 * sm(39.0, 50.0, r) + sm(51.0, 64.0, r) * 3.4 + sm(40.0, 52.0, r) * 0.25;
    unsafe { for p in PADS.iter() { if p[2] > 0.0 { let d = ((x - p[0]).powi(2) + (z - p[1]).powi(2)).sqrt(); y *= sm(p[2], p[2] + 5.0, d); } } }
    y
}
/// высота настила: кольца и лучи мощёных улиц
fn road_y(x: f32, z: f32) -> f32 {
    let r = (x * x + z * z).sqrt(); let mut k: f32 = 0.0;
    for q in [13.0, 25.0, 37.0] { k = k.max(sm(2.0, 1.7, (r - q).abs())); }
    if r > 11.0 && r < 52.0 {
        let a = (-z).atan2(x) / (PI / 4.0); let n = a.round(); let i = (n as i32).rem_euclid(8);
        let end = match i { 0 | 7 => 47.0, 3 => 50.0, 4 | 5 => 50.0, 2 => 0.0, _ => 38.5 };
        if r < end { k = k.max(sm(2.0, 1.7, ((a - n) * PI / 4.0).sin().abs() * r)); }
    }
    k * 0.15
}

// ---------- движение по пути ----------
unsafe fn step(i: usize, dt: f32, speed: f32, turn: f32) -> bool {
    let a = &mut AG[i]; let n = a[PI_] as usize;
    if n >= a[PN] as usize { a[PN] = 0.0; a[V] = 0.0; return true; }
    let t = PATHS[i][n]; let (dx, dz) = (t[0] - a[X], t[1] - a[Z]); let d = (dx * dx + dz * dz).sqrt(); let dh = wrap(dx.atan2(dz) - a[H]);
    a[H] += dh * (dt * turn).min(1.0);
    let st = d.min(speed * dt * if dh.abs() > 1.2 { 0.35 } else { 1.0 }); if d > 1e-4 { a[X] += dx / d * st; a[Z] += dz / d * st; }
    a[V] = st / dt.max(1e-4);
    if d - st < 0.12 { a[PI_] += 1.0; if n + 1 >= a[PN] as usize { a[PN] = 0.0; return true; } }
    false
}
unsafe fn face(i: usize, dt: f32, k: f32) { let a = &mut AG[i]; if a[FACE] > -90.0 { a[H] += wrap(a[FACE] - a[H]) * (dt * k).min(1.0); } }

/// Жители. Возвращает число событий: кто дошёл или закончил дело (индексы в EVENTS)
#[no_mangle]
pub unsafe extern "C" fn people(n: usize, dt: f32, wx: f32, wz: f32, wn: f32) -> usize {
    let slow = 1.0 - 0.3 * wn.min(1.0); let mut ev = 0;
    for i in 0..n {
        let act = AG[i][ACT] as i32; let mut done;
        if AG[i][PN] > 0.0 {
            done = step(i, dt, AG[i][SPEED] * slow * match act { 6 => 0.72, 4 => 0.85, _ => 1.0 }, 6.0); AG[i][PHASE] += AG[i][V] * dt * 3.5;
        } else {
            AG[i][WAIT] -= dt; face(i, dt, 4.0); if act == 2 { AG[i][PHASE] += dt * (2.9 + AG[i][SEED] * 1.1); } done = AG[i][WAIT] <= 0.0;
        }
        if dt < 1e-6 { done = false; }
        if done { EVENTS[ev] = i as u32; ev += 1; }
        let a = &mut AG[i]; let (s, c) = a[H].sin_cos();
        let y = ground_y(a[X], a[Z]) + road_y(a[X], a[Z]); a[Y] = y;
        let into = -(wx * s + wz * c) / 14.0; let lean = (into * 0.5 + wn * 0.1).clamp(-0.08, 0.5);
        put(&mut Q_M[i], &[[c, 0.0, -s], [0.0, 1.0, 0.0], [s, 0.0, c]], [a[X], y, a[Z]], a[SCALE]);
        Q_A[i] = [a[PHASE] % (PI * 200.0), a[ACT], lean, a[VIS]]; Q_B[i] = [a[VARIANT], a[TOOL], a[SEED], a[COAT]];
        if a[SLED] >= 0.0 {
            let j = a[SLED] as usize; let q = &mut SL[j]; if q[3] < 0.5 { *q = [a[X], a[Z], a[H], 1.0, 0.0]; }
            let (dx, dz) = (a[X] - q[0], a[Z] - q[1]); let d = (dx * dx + dz * dz).sqrt();
            if d > 2.25 { q[0] += dx / d * (d - 2.25); q[1] += dz / d * (d - 2.25); q[2] = dx.atan2(dz); }
            yaw(&mut SL_M[j], q[0], ground_y(q[0], q[1]) + road_y(q[0], q[1]), q[1], q[2], 1.0);
        }
    }
    ev
}

/// Кого рисовать: ближних подробно, дальних упрощённо, остальных никак. Возвращает ближних | дальних << 16
#[no_mangle]
pub unsafe extern "C" fn people_pack(n: usize, cx: f32, cy: f32, cz: f32, lod: f32) -> u32 {
    let (mut a, mut b) = (0usize, 0usize);
    'next: for i in 0..n {
        if Q_A[i][3] < 0.5 { continue; }
        let (x, y, z) = (Q_M[i][12], Q_M[i][13] + 1.0, Q_M[i][14]);
        for p in PLANES.iter() { if p[0] * x + p[1] * y + p[2] * z + p[3] < -3.0 { continue 'next; } }
        if (x - cx).powi(2) + (y - cy).powi(2) + (z - cz).powi(2) < lod * lod { P_M[a] = Q_M[i]; P_A[a] = Q_A[i]; P_B[a] = Q_B[i]; a += 1; } else { F_M[b] = Q_M[i]; F_A[b] = Q_A[i]; F_B[b] = Q_B[i]; b += 1; }
    }
    a as u32 | (b as u32) << 16
}

// ---------- «Спрут» ----------
// порядок костей: hips torso head | thigh shin foot L, R | arm fore L, R | щупальца 6x8
/// Поза робота. D = D_родителя * q, матрица кости = D*(x - покой) + P
#[no_mangle]
pub unsafe extern "C" fn robot_pose(slot: usize, a: usize, dt: f32, dist: f32, x: f32, y: f32, z: f32, h: f32) {
    let g = &mut AG[a]; g[TIME] += dt; let (t, seed) = (g[TIME], g[SEED]);
    let walking = if g[PN] > 0.0 { 1.0 } else { 0.0 };
    g[WALKW] += (walking - g[WALKW]) * (dt * 4.0).min(1.0); g[WORKW] += (g[WORKING] - g[WORKW]) * (dt * 2.5).min(1.0); g[PHASE] += dist * 1.55;
    let (w, k, p) = (g[WALKW], g[WORKW], g[PHASE]); let (s, c) = p.sin_cos();
    let off = -0.06 * w - 0.02 + w * 0.07 * c.abs() + 0.015 * (t * 1.4).sin() - 0.1 * k;
    let mut e = [[0.0f32; 3]; BONES];
    e[0] = [0.03 * w, 0.1 * s * w, 0.045 * c * w];
    for (j, q) in [(3usize, p), (6, p + PI)] { let (a, cq) = q.sin_cos(); let kn = cq.max(0.0); e[j][0] = -a * 0.48 * w - 0.12 * k - 0.05; e[j + 1][0] = kn * 0.75 * w + 0.2 * k + 0.08; e[j + 2][0] = (a * 0.2 - kn * 0.2) * w; }
    e[1] = [0.07 * w + 0.2 * k + 0.015 * (t * 1.4).sin(), -0.16 * s * w + 0.1 * k * (t * 0.8).sin(), -0.03 * c * w];
    e[2] = [0.05 * (t * 0.9).sin() + 0.1 * k, 0.32 * (t * 0.43 + seed * 9.0).sin() * (1.0 - 0.5 * w), 0.0];
    let f = (t * 0.42 + seed).fract(); let up = sm(0.0, 0.6, f) - sm(0.62, 0.73, f);
    e[11] = [(s * 0.42) * w * (1.0 - k) - k * (0.35 + up * 1.75), 0.0, -0.08]; e[12][0] = -0.25 - 0.2 * w - k * (0.25 + 0.5 * up);
    e[9] = [(-s * 0.42) * w * (1.0 - k) - k * (0.75 + 0.1 * (t * 2.0).sin()), 0.0, 0.08]; e[10][0] = -0.25 - 0.2 * w - k * 0.5;
    for j in 0..6 {
        let sg = if j % 2 == 1 { 1.0 } else { -1.0 }; let low = j > 1;
        for i in 0..8 {
            let ph = t * (1.15 + 0.25 * k) + j as f32 * 1.7 - i as f32 * 0.62; let am = 0.045 + 0.012 * i as f32 + 0.02 * k;
            e[13 + j * 8 + i] = [ph.sin() * am - if low { k * 0.16 } else { 0.02 * k } + 0.025 * w * (p * 2.0 + j as f32).sin(),
                (ph * 0.83 + j as f32).cos() * am * 0.9 - sg * w * 0.035 * if low { 1.0 } else { 0.4 },
                (ph * 0.7 + 2.0).sin() * am * 0.7 + sg * (0.02 * k - 0.02 * w)];
        }
    }
    let q0 = axis(1, h); let root = qmat(q0); let mut dq = [[0.0f32; 4]; BONES]; let mut pp = [[0.0f32; 3]; BONES];
    for b in 0..BONES {
        let r = [REST[b][0], REST[b][1], REST[b][2]]; let par = REST[b][3];
        if par < 0.0 { dq[b] = qmul(q0, euler_yxz(e[b][0], e[b][1], e[b][2])); pp[b] = add([x, y, z], mv(&root, [r[0], r[1] + off, r[2]])); }
        else { let j = par as usize; let pr = [REST[j][0], REST[j][1], REST[j][2]]; dq[b] = qmul(dq[j], euler_yxz(e[b][0], e[b][1], e[b][2])); pp[b] = add(pp[j], mv(&qmat(dq[j]), sub(r, pr))); }
        let m = qmat(dq[b]); let t = sub(pp[b], mv(&m, r));
        BONE[slot][b] = [m[0][0], m[1][0], m[2][0], t[0], m[0][1], m[1][1], m[2][1], t[1], m[0][2], m[1][2], m[2][2], t[2]];
        if b == 1 { for j in 0..2 { let q = mv(&m, R_MARK[j]); R_OUT[slot][j] = [q[0] + t[0], q[1] + t[1], q[2] + t[2], 0.0]; } }
        if b == 2 { let q = mv(&m, R_MARK[2]); R_OUT[slot][2] = [q[0] + t[0], q[1] + t[1], q[2] + t[2], 0.0]; }
        if b == 20 || b == 28 { let j = if b == 20 { 0 } else { 1 }; let q = mv(&m, R_MARK[3 + j]); R_OUT[slot][3 + j] = [pp[b][0] + q[0], pp[b][1] + q[1], pp[b][2] + q[2], 0.0]; }
    }
}
#[no_mangle]
pub unsafe extern "C" fn robots(n: usize, dt: f32, wn: f32) -> usize {
    let mut ev = 0;
    for s in 0..n {
        let i = PEOPLE + s; let (x, z) = (AG[i][X], AG[i][Z]); let done;
        if AG[i][PN] > 0.0 { done = step(i, dt, 1.95 * (1.0 - 0.15 * wn), 2.2); } else { AG[i][WAIT] -= dt; face(i, dt, 1.4); done = AG[i][WAIT] <= 0.0; }
        if done && dt > 1e-6 { EVENTS[ev] = i as u32; ev += 1; }
        let a = AG[i]; let d = ((a[X] - x).powi(2) + (a[Z] - z).powi(2)).sqrt(); let y = ground_y(a[X], a[Z]) + road_y(a[X], a[Z]); AG[i][Y] = y;
        robot_pose(s, i, dt, d, a[X], y, a[Z], a[H]);
    }
    ev
}

// ---------- «Мамонт»: походка и IK ----------
/// s - пройденный путь; r > 0 - шагает по кольцу радиуса r вокруг генератора, r = 0 - на месте (осмотр)
#[no_mangle]
pub unsafe extern "C" fn mammoth(slot: usize, s: f32, t: f32, r: f32) {
    const ST: f32 = 3.3; const DUTY: f32 = 0.78; const L1: f32 = 4.0; const L2: f32 = 4.5;
    let at = |u: f32, lat: f32| -> (V3, f32) { // точка пути и курс
        if r > 0.0 { let a = u / r; ([a.cos() * (r + lat), 0.0, -a.sin() * (r + lat)], a + PI) } else { ([lat, 0.0, u - s], 0.0) }
    };
    let (pos, hd) = at(s, 0.0); let ph = s / ST * TAU;
    let body = qmul(axis(1, hd), euler_yxz(0.012 * (ph * 2.0).sin() + 0.006 * (t * 0.9).sin(), 0.0, 0.02 * ph.sin()));
    let m = qmat(body); let bp = add(pos, [0.0, 0.1 * (ph * 2.0 + 0.6).sin() - 0.12 + 0.03 * (t * 1.1).sin(), 0.0]);
    put(&mut MAM[slot][0], &m, bp, 1.0);
    // порядок: (+x,+z) (-x,-z) обычные; (-x,+z) (+x,-z) зеркальные
    for (i, (sx, sz, fi)) in [(1.0f32, 1.0f32, 0.0f32), (-1.0, -1.0, 0.25), (-1.0, 1.0, 0.5), (1.0, -1.0, 0.75)].into_iter().enumerate() {
        let u = s / ST + fi; let n = u.floor(); let f = u - n; let home = |k: f32| (k + DUTY * 0.5 - fi) * ST + sz * 2.55;
        let (mut q, mut lift) = (home(n), 0.0); if f > DUTY { let g = (f - DUTY) / (1.0 - DUTY); q += ST * sm(0.0, 1.0, g); lift = (g * PI).sin() * 0.95; }
        // на кольце правый борт (+x) смотрит наружу при курсе a+PI
        let lat = if r > 0.0 { -sx * 1.8 } else { sx * 1.8 };
        let (mut foot, fh) = at(q, lat); foot[1] = lift + if r > 0.0 { 0.1 } else { 0.0 }; let ankle = add(foot, [0.0, 0.8, 0.0]);
        let hip = add(bp, mv(&m, [sx * 1.95, 7.4, sz * 2.7])); let d = sub(ankle, hip); let len = dot(d, d).sqrt().clamp(1.0, L1 + L2 - 0.03); let dn = norm(d);
        let pole = mul(m[2], sz); let pp = norm(sub(pole, mul(dn, dot(pole, dn)))); let ca = ((L1 * L1 + len * len - L2 * L2) / (2.0 * L1 * len)).clamp(-1.0, 1.0); let sa = (1.0 - ca * ca).sqrt();
        let knee = add(hip, add(mul(dn, L1 * ca), mul(pp, L1 * sa)));
        let frame = |down: V3, z: V3| -> [V3; 3] { let y = mul(norm(down), -1.0); let z = norm(sub(z, mul(y, dot(z, y)))); [cross(y, z), y, z] };
        put(&mut MAM[slot][1 + i], &frame(sub(knee, hip), pole), hip, 1.0); put(&mut MAM[slot][5 + i], &frame(sub(ankle, knee), pole), knee, 1.0);
        let (sn, cs) = (fh + if sz < 0.0 { PI } else { 0.0 }).sin_cos(); put(&mut MAM[slot][9 + i], &[[cs, 0.0, -sn], [0.0, 1.0, 0.0], [sn, 0.0, cs]], ankle, 1.0);
    }
}

// ---------- механизмы ----------
fn ease(x: f32) -> f32 { x * x * (3.0 - 2.0 * x) }
fn shuttle(c: f32, a: f32, b: f32, d: f32) -> f32 { ease(if c < a { c / a } else if c < b { 1.0 } else if c < d { 1.0 - (c - b) / (d - b) } else { 0.0 }) }
/// запись: H[16] p0[3] q0[4] вид, зерно, скорость, угол
#[no_mangle]
pub unsafe extern "C" fn mech(from: usize, n: usize, t: f32, dt: f32, wn: f32) {
    for i in from..from + n {
        let e = &mut ME[i]; let (kind, seed, rate) = (e[23] as i32, e[24], e[25]); let mut p = [e[16], e[17], e[18]]; let q0 = [e[19], e[20], e[21], e[22]]; let mut q = q0;
        match kind {
            0 => { e[26] = (e[26] + rate * dt) % TAU; q = qmul(q0, axis(1, e[26])); }
            1 | 2 => { let k = shuttle((t * 0.07 + seed).fract(), 0.32, 0.5, 0.82); if kind == 1 { q = qmul(q0, axis(1, k * 26.0 * rate)); } else { p[1] += 0.02 - k * 3.5; } }
            3 => p[1] += 0.85 * (0.5 - 0.5 * (t * 2.4 + seed * 6.28).cos()),
            4 => p[0] += 1.9 * (t * 0.45 + seed).sin(),
            5 => q = qmul(q0, axis(1, t * rate + seed * 2.0)),
            6 => q = qmul(qmul(q0, axis(0, (t * 1.9 + seed).sin() * (0.05 + wn * 0.3))), axis(2, wn * 0.3 + (t * 2.3 + seed).sin() * (0.03 + wn * 0.2))),
            7 => { let f = (t * 0.27 + seed).fract(); p[1] += 4.1 * if f < 0.7 { ease(f / 0.7) } else if f < 0.76 { 1.0 - ((f - 0.7) / 0.06).powi(2) } else { 0.0 }; }
            8 => p[1] += 0.35 + 0.8 * (t * 0.11 + seed * 6.0).sin(),
            9 => p[1] += (t * 0.55) % 1.2,
            10 => { let k = shuttle((t * 0.055 + seed).fract(), 0.4, 0.5, 0.86); p[0] += 2.72 * k; p[1] += 8.9 * k; }
            11 => { let k = shuttle((t * 0.021 + seed).fract(), 0.4, 0.5, 0.9); p[1] += 26.6 * k; p[2] -= 16.72 * k; }
            12 => q = qmul(q0, axis(1, 1.25 * (t * 0.09 + seed * 6.0).sin() + 0.3 * (t * 0.23).sin())),
            13 => { e[26] = (e[26] + dt * (0.35 + wn * 6.0)) % TAU; q = qmul(q0, axis(1, e[26])); }
            14 => { let k = 0.5 + 0.5 * (t * 0.31 + seed).sin(); e[26] = (e[26] + rate * dt * (0.25 + sm(0.25, 0.6, k))) % TAU; q = qmul(q0, axis(1, e[26])); }
            _ => {}
        }
        let r = qmat(q); let h = |a: V3, w: f32| -> V3 { [e[0] * a[0] + e[4] * a[1] + e[8] * a[2] + e[12] * w, e[1] * a[0] + e[5] * a[1] + e[9] * a[2] + e[13] * w, e[2] * a[0] + e[6] * a[1] + e[10] * a[2] + e[14] * w] };
        put(&mut ME_M[i], &[h(r[0], 0.0), h(r[1], 0.0), h(r[2], 0.0)], h(p, 1.0), 1.0);
    }
}

// ---------- отсечение по пирамиде и выбор детализации ----------
#[no_mangle]
pub unsafe extern "C" fn cull(nb: usize, cx: f32, cy: f32, cz: f32) -> usize {
    let mut changed = 0;
    for b in BA.iter_mut().take(nb) {
        let (s, n, lod) = (b[0] as usize, b[1] as usize, b[2]); let mut diff = false;
        for i in s..s + n {
            let q = ST_S[i]; let mut st = 1u8;
            for p in PLANES.iter() { if p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] < -q[3] { st = 0; break; } }
            if st == 1 { let d = ((q[0] - cx).powi(2) + (q[1] - cy).powi(2) + (q[2] - cz).powi(2)).sqrt() - q[3]; if d > if ST_L[i] == 2 { lod * 0.94 } else { lod } { st = 2; } }
            if st != ST_L[i] { ST_L[i] = st; diff = true; }
        }
        b[5] = 0.0;
        if diff { let (mut a, mut f) = (s, s); for i in s..s + n { match ST_L[i] { 1 => { OUT_N[a] = ST_M[i]; a += 1; } 2 => { OUT_F[f] = ST_M[i]; f += 1; } _ => {} } } b[3] = (a - s) as f32; b[4] = (f - s) as f32; b[5] = 1.0; changed += 1; }
    }
    changed
}

// ---------- столкновения камеры ----------
/// ближайшая к p точка треугольника
#[inline] fn closest(p: V3, t: &[f32; 9]) -> V3 {
    let (a, b, c) = ([t[0], t[1], t[2]], [t[3], t[4], t[5]], [t[6], t[7], t[8]]); let (ab, ac, ap) = (sub(b, a), sub(c, a), sub(p, a));
    let (d1, d2) = (dot(ab, ap), dot(ac, ap)); if d1 <= 0.0 && d2 <= 0.0 { return a; }
    let bp = sub(p, b); let (d3, d4) = (dot(ab, bp), dot(ac, bp)); if d3 >= 0.0 && d4 <= d3 { return b; }
    let vc = d1 * d4 - d3 * d2; if vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0 { return add(a, mul(ab, d1 / (d1 - d3).max(1e-12))); }
    let cp = sub(p, c); let (d5, d6) = (dot(ab, cp), dot(ac, cp)); if d6 >= 0.0 && d5 <= d6 { return c; }
    let vb = d5 * d2 - d1 * d6; if vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0 { return add(a, mul(ac, d2 / (d2 - d6).max(1e-12))); }
    let va = d3 * d6 - d5 * d4; let (e, f) = (d4 - d3, d5 - d6); if va <= 0.0 && e >= 0.0 && f >= 0.0 { return add(b, mul(sub(c, b), e / (e + f).max(1e-12))); }
    let k = 1.0 / (va + vb + vc).max(1e-12); add(a, add(mul(ab, vb * k), mul(ac, vc * k)))
}
/// насколько шар (x, y, z, r) вошёл в тела b0..b1; 0 - свободно. (cx, cz, ck) - какой край ледника сейчас опущен
#[no_mangle]
pub unsafe extern "C" fn touch(b0: usize, b1: usize, x: f32, y: f32, z: f32, r: f32, cx: f32, cz: f32, ck: f32) -> f32 {
    let mut bd = r;
    for b in C_B[b0..b1].iter() {
        let (src, from, n, c0, cn, rule) = (b[0] as u32, b[1] as usize, b[2] as usize, b[3] as usize, b[4] as usize, b[9] as u32);
        for i in from..from + n {
            let m = match src { 0 => &ST_M[i], 1 => &ME_M[i], 2 => &C_M[i], _ => &MAM[0][i] };
            let w = [m[0] * b[5] + m[4] * b[6] + m[8] * b[7] + m[12] - x, m[1] * b[5] + m[5] * b[6] + m[9] * b[7] + m[13] - y, m[2] * b[5] + m[6] * b[6] + m[10] * b[7] + m[14] - z];
            let s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]; let s = s2.sqrt(); let far = bd + b[8] * s; if dot(w, w) > far * far { continue; }
            // то, что ушло под снег вместе с краем ледника, не мешает
            let (side, d) = (m[12] * cx + m[14] * cz, m[12] * m[12] + m[14] * m[14]);
            if rule == 1 { if ck * sm(2.0, 24.0, side) * sm(49.0, 55.0, d.sqrt()) > 0.35 { continue; } } else if rule == 0 && ck > 0.1 && side > 6.0 && d > 66.0 * 66.0 { continue; }
            let q = [x - m[12], y - m[13], z - m[14]]; let k = 1.0 / s2;
            let p = [(m[0] * q[0] + m[1] * q[1] + m[2] * q[2]) * k, (m[4] * q[0] + m[5] * q[1] + m[6] * q[2]) * k, (m[8] * q[0] + m[9] * q[1] + m[10] * q[2]) * k];
            let mut lb = bd / s; let mut hit = false; let mut hp = [0.0; 3];
            for c in c0..c0 + cn {
                let g = &C_S[c]; let v = [g[0] - p[0], g[1] - p[1], g[2] - p[2]]; let f = lb + g[3]; if dot(v, v) > f * f { continue; }
                for t in C_T[c].iter() { let h = closest(p, t); let v = sub(p, h); let e = dot(v, v); if e < lb * lb { lb = e.sqrt(); hp = h; hit = true; } }
            }
            if hit { bd = lb * s; C_O = [m[0] * hp[0] + m[4] * hp[1] + m[8] * hp[2] + m[12], m[1] * hp[0] + m[5] * hp[1] + m[9] * hp[2] + m[13], m[2] * hp[0] + m[6] * hp[1] + m[10] * hp[2] + m[14], bd]; }
        }
    }
    r - bd
}
