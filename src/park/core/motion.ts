/**
 * How the rides move: one pure function for the models and for the people on them, so both always agree.
 * Frame of the footprint centre, front = +Z, at rot 0. Pure maths, no Three.js.
 *
 * seatPose() gives the ROOT of a character playing Sit_Chair_Idle (same as Person x, y, z, yaw: feet, 0.43 under the seat, 0.5 in front of the
 * body). Matrix = T(x, y, z) * Rz(roll) * Rx(tilt) * Ry(yaw), and round that the turn and place of the attraction.
 * partPose() gives the moving parts of the model. rideClock() turns the phase of an attraction into `t`: use it everywhere.
 * At t = 0 and t = n everything stands at the boarding position, with speed 0.
 */
import type { Attraction, RideType } from './types.ts';
import { carPoseOf, coasterSeat, layoutOf } from './coaster.ts';
/** yaw 0 = +Z; tilt = rotation about the X axis of the ride's own frame, roll = about its Z axis (radians) */
export interface Pose { x: number; y: number; z: number; yaw: number; tilt: number; roll: number }
export const newPose = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, tilt: 0, roll: 0 });
const TAU = Math.PI * 2;
const smooth = (k: number): number => { const v = Math.min(1, Math.max(0, k)); return v * v * (3 - 2 * v); };
/** Strength of a run: 0 at the start and the end. `t` seconds since the start, `n` length of the run. */
export const swell = (t: number, n: number, ease = 4): number => smooth(Math.min(t, n - t) / ease);
/** Distance travelled with speed 1 when starting and stopping gently; n - ease for the whole run. */
export const travel = (t: number, n: number, ease = 4): number => { const u = Math.min(n, Math.max(0, t)), up = Math.min(u, ease), f = (k: number) => k * k * k - k * k * k * k / 2; const run = f(up / ease) * ease + Math.max(0, Math.min(u, n - ease) - ease); return u > n - ease ? run + (0.5 - f((n - u) / ease)) * ease : run; };
/** Seconds into the run at this moment (0 while people get on and off). `alpha` = 0..1 between the last tick and this one. */
export const rideClock = (a: Pick<Attraction, 'phase' | 'since'>, n: number, alpha = 1, perSecond = 10): number => (a.phase === 'running' ? Math.min(n, Math.max(0, a.since - 1 + alpha) / perSecond) : 0);

/** Sizes the models are built to (art/blender/park.py uses the same numbers). */
export const CAROUSEL = { r: [2.45, 3.6], deck: 0.42 }, WHEEL = { r: 4.4, hub: 7.5, drop: 2.6 }, CUPS = { r: 2.75, floor: 0.62 }, SHIP = { hub: 7, floor: 4.95 }, CARS = { w: 11.9, d: 7.7, z: -0.25 };
/** Whole turns, so that everybody ends where they began. */
const TURNS: Partial<Record<RideType, number>> = { carousel: 3, ferris_wheel: 2, teacups: 2 };
const cupTurns = (c: number): number => -(4 + (c % 2));
/** Turning angle or swing of the main moving part. */
export function turnOf(type: RideType, t: number, n: number): number {
  if (type === 'pirate_ship') return Math.sin(t * 1.45) * 0.92 * swell(t, n, 8);
  if (type === 'bumper_cars' || type === 'coaster' || type === 'drop_tower' || isLoop(type)) return 0;
  return (travel(t, n) / (n - 4)) * TAU * TURNS[type]!;
}

// ---------------------------------------------------------------- bumper cars: a little drive worked out once, the same on every computer
const HZ = 20, LEN = 30, CARS_N = 8, STEPS = HZ * LEN, RAD = 1.04, SPEED = 3.6;
/** x, z, yaw, jolt per car and step */
let drive: Float32Array | null = null;
/** where the cars wait: two rows, noses to the middle */
export const carHome = (i: number): [number, number, number] => { const row = i >> 2, k = i % 4; return [(k - 1.5) * 2.75, row ? 2.45 : -2.45, row ? Math.PI : 0]; };
export function drivePath(seed = 234): Float32Array {
  const out = new Float32Array((STEPS + 1) * CARS_N * 4), W = CARS.w / 2 - RAD, D = CARS.d / 2 - RAD;
  let s = seed >>> 0;
  const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const cars = Array.from({ length: CARS_N }, (_, i) => { const [x, z, yaw] = carHome(i); return { x, z, yaw, v: 0, kx: 0, kz: 0, spin: 0, jolt: 0, tx: 0, tz: 0, next: 0 }; });
  const sub = 3, h = 1 / (HZ * sub);
  for (let k = 0; k <= STEPS; k++) {
    cars.forEach((c, i) => { out.set([c.x, c.z, c.yaw, c.jolt], (k * CARS_N + i) * 4); });
    for (let u = 0; u < sub; u++) {
      const t = (k + u / sub) / HZ, home = t > LEN - 9, go = swell(t, LEN, 3);
      cars.forEach((c, i) => {
        const [hx, hz, hy] = carHome(i);
        if (home) { c.tx = hx; c.tz = hz; }
        else if (t > c.next || Math.hypot(c.tx - c.x, c.tz - c.z) < 1.1) { // on round the ring, or straight at somebody
          const o = cars[Math.floor(rnd() * CARS_N)], aim = o !== c && rnd() < 0.3, a = Math.atan2(c.x / W, c.z / D) + (i % 4 === 3 ? -1 : 1) * (1.1 + rnd() * 0.9), r = 0.45 + rnd() * 0.65;
          c.tx = aim ? o.x : Math.sin(a) * W * r; c.tz = aim ? o.z : Math.cos(a) * D * r; c.next = t + 0.9 + rnd() * 1.2;
        }
        const far = Math.hypot(c.tx - c.x, c.tz - c.z), park = home ? smooth((t - (LEN - 5)) / 4) : 0;
        let turn = Math.atan2(c.tx - c.x, c.tz - c.z) - c.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        let toHome = hy - c.yaw; toHome = Math.atan2(Math.sin(toHome), Math.cos(toHome));
        const near = home ? smooth(1 - far / 1.4) : 0;
        c.spin += ((turn * (1 - near) + toHome * near) * 3.6 * Math.max(go, near) - c.spin) * h * 7;
        c.yaw += c.spin * h;
        const want = SPEED * go * Math.max(0.3, Math.cos(turn)) * (home ? Math.min(1, far / 1.5) : 1) * (1 - park * 0.6);
        c.v += (want - c.v) * h * 3;
        c.x += (Math.sin(c.yaw) * c.v + c.kx) * h; c.z += (Math.cos(c.yaw) * c.v + c.kz) * h;
        c.kx *= 1 - h * 4; c.kz *= 1 - h * 4; c.jolt *= 1 - h * 5;
        if (home) { const pull = h * (0.4 + park * 5) * (far < 2.2 || park > 0.3 ? 1 : 0); c.x += (hx - c.x) * pull; c.z += (hz - c.z) * pull; c.yaw += toHome * h * park * 5; }
      });
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < CARS_N; i++) for (let j = 0; j < i; j++) {
          const a = cars[i], b = cars[j], dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || 1;
          if (d >= RAD * 2) continue;
          const px = dx / d, pz = dz / d, m = RAD - d / 2;
          a.x += px * m; a.z += pz * m; b.x -= px * m; b.z -= pz * m;
          const hit = Math.max(0, (Math.sin(b.yaw) * b.v + b.kx - Math.sin(a.yaw) * a.v - a.kx) * px + (Math.cos(b.yaw) * b.v + b.kz - Math.cos(a.yaw) * a.v - a.kz) * pz);
          if (hit > 0.7 && !home) { const p = hit * 0.75; a.kx += px * p; a.kz += pz * p; b.kx -= px * p; b.kz -= pz * p; a.v *= 0.45; b.v *= 0.45; a.next = b.next = t + 0.25; a.spin += (rnd() - 0.5) * 4; b.spin += (rnd() - 0.5) * 4; a.jolt = b.jolt = Math.min(1, hit / 3); }
        }
        for (const c of cars) { c.x = Math.min(W, Math.max(-W, c.x)); c.z = Math.min(D, Math.max(-D, c.z)); }
      }
    }
  }
  // the last seconds slide exactly into the parking places
  for (let k = STEPS - HZ * 3; k <= STEPS; k++) { const f = smooth((k - STEPS + HZ * 3) / (HZ * 3)); for (let i = 0; i < CARS_N; i++) { const o = (k * CARS_N + i) * 4, [hx, hz, hy] = carHome(i); let y = hy - out[o + 2]; y = Math.atan2(Math.sin(y), Math.cos(y)); out[o] += (hx - out[o]) * f; out[o + 1] += (hz - out[o + 1]) * f; out[o + 2] += y * f; out[o + 3] *= 1 - f; } }
  return out;
}
function carPose(i: number, t: number, n: number, out: Pose): Pose {
  drive ??= drivePath();
  const u = Math.min(STEPS, Math.max(0, (t / n) * STEPS)), k = Math.min(STEPS - 1, Math.floor(u)), f = u - k, a = (k * CARS_N + i) * 4, b = a + CARS_N * 4, d = drive;
  out.x = d[a] + (d[b] - d[a]) * f; out.z = d[a + 1] + (d[b + 1] - d[a + 1]) * f + CARS.z; out.y = 0; out.tilt = 0;
  out.yaw = d[a + 2] + (d[b + 2] - d[a + 2]) * f; const j = d[a + 3] + (d[b + 3] - d[a + 3]) * f;
  out.roll = j * 0.09 * Math.sin(t * 13 + i);
  return out;
}

// ---------------------------------------------------------------- drop tower: up, a moment of quiet, and down
export const TOWER = { top: 11.5, r: 1.85, seat: 0.55 };
const FALL: [t: number, y: number][] = [[0, 0], [9.5, 1], [12, 1], [13.5, 0.14], [15.8, 0.62], [16.4, 0.62], [17.6, 0.08], [19.4, 0.27], [21, 0.03], [23.4, 0]];
export function towerY(t: number): number { for (let k = 1; k < FALL.length; k++) { const [b, y] = FALL[k], [a, x] = FALL[k - 1]; if (t < b) return (x + (y - x) * smooth((t - a) / (b - a))) * TOWER.top; } return 0; }

// ---------------------------------------------------------------- rides on a closed way round their own ground: flume, haunted house, park train
export type LoopType = 'flume' | 'haunted' | 'park_train';
/** `a` = half its width, from z0 at the back to z1 in front, corners `r`; cars stand `gap` apart in the middle of the front, first one ahead, going to +x */
export const LOOPS: Record<LoopType, { a: number; z0: number; z1: number; r: number; cars: number; gap: number; laps: number; base: number; top: number }> = {
  flume: { a: 5.8, z0: -3.7, z1: 3.3, r: 1.6, cars: 3, gap: 2.75, laps: 1, base: 0.5, top: 3.9 },
  haunted: { a: 4.7, z0: -2.6, z1: 3.3, r: 1.3, cars: 4, gap: 1.75, laps: 1, base: 0, top: 0 },
  park_train: { a: 6.7, z0: -4.6, z1: 4.3, r: 2.2, cars: 4, gap: 2.25, laps: 2, base: 0, top: 0 },
};
export const isLoop = (t: string): t is LoopType => Object.hasOwn(LOOPS, t);
const HALF = Math.PI / 2;
export const loopLength = (k: LoopType): number => { const o = LOOPS[k]; return 4 * (o.a - o.r) + 2 * (o.z1 - o.z0 - 2 * o.r) + TAU * o.r; };
/** height of the way: only the flume climbs, along its back, and comes down on the left */
function loopY(k: LoopType, s: number): number {
  const o = LOOPS[k]; if (!o.top) return o.base;
  const side = o.z1 - o.z0 - 2 * o.r, back = o.a - o.r + HALF * o.r + side + HALF * o.r, left = back + 2 * (o.a - o.r) + HALF * o.r;
  return o.base + (o.top - o.base) * (smooth((s - back + 1) / (2 * (o.a - o.r) - 0.4)) - smooth((s - left + 0.7) / (side + 1.6)));
}
/** x, z and heading `s` units on from the middle of the front */
function flat(k: LoopType, s: number, out: number[]): void {
  const { a, z0, z1, r } = LOOPS[k], w = a - r, d = z1 - z0 - 2 * r, q = HALF * r, L = loopLength(k); let u = ((s % L) + L) % L;
  const corner = (cx: number, cz: number, from: number, v: number): void => { const h = from + v / r; out[0] = cx + Math.cos(h) * -r; out[1] = cz + Math.sin(h) * r; out[2] = h; };
  if (u < w) { out[0] = u; out[1] = z1; out[2] = HALF; return; } u -= w;
  if (u < q) { corner(a - r, z1 - r, HALF, u); return; } u -= q;
  if (u < d) { out[0] = a; out[1] = z1 - r - u; out[2] = Math.PI; return; } u -= d;
  if (u < q) { corner(a - r, z0 + r, Math.PI, u); return; } u -= q;
  if (u < 2 * w) { out[0] = w - u; out[1] = z0; out[2] = Math.PI + HALF; return; } u -= 2 * w;
  if (u < q) { corner(-a + r, z0 + r, Math.PI + HALF, u); return; } u -= q;
  if (u < d) { out[0] = -a; out[1] = z0 + r + u; out[2] = TAU; return; } u -= d;
  if (u < q) { corner(-a + r, z1 - r, TAU, u); return; } u -= q;
  out[0] = u - w; out[1] = z1; out[2] = HALF;
}
const F0 = [0, 0, 0];
/** A point beside, above and ahead of the place `s` on the way, turned with it. */
export function onLoop(k: LoopType, s: number, x: number, y: number, z: number, out: Pose): Pose {
  const L = loopLength(k), u = ((s % L) + L) % L; flat(k, u, F0);
  const e = 0.05, up = LOOPS[k].top ? Math.atan2(loopY(k, Math.min(L, u + e)) - loopY(k, Math.max(0, u - e)), 2 * e) : 0, sy = Math.sin(F0[2]), cy = Math.cos(F0[2]), c = Math.cos(up), n = Math.sin(up);
  const tx = sy * c, ty = n, tz = cy * c, ux = -sy * n, uy = c, uz = -cy * n, lx = cy, lz = -sy; // ahead, up, left
  out.x = F0[0] + lx * x + ux * y + tx * z; out.y = loopY(k, u) + uy * y + ty * z; out.z = F0[1] + lz * x + uz * y + tz * z;
  out.tilt = Math.asin(Math.min(1, Math.max(-1, uz))); out.yaw = Math.atan2(-lz, tz); out.roll = Math.atan2(-ux, uy);
  return out;
}
/** Seconds from the front to every place of the flume: slow on the flat, slower up, fast down. */
const N = 240; let flow: Float64Array | null = null;
function flumeTimes(): Float64Array {
  if (flow) return flow; flow = new Float64Array(N + 1); const L = loopLength('flume'), h = L / N; let v = 1.7;
  const top = LOOPS.flume.top;
  for (let i = 0; i < N; i++) { const y = loopY('flume', (i + 0.5) * h), rise = (loopY('flume', (i + 1) * h) - loopY('flume', i * h)) / h, want = rise > 0.02 ? 1.4 : rise < -0.02 ? 1.7 + 5.2 * (top - y) / top : 1.7; v += (want - v) * (want > v ? 0.5 : 0.09); flow[i + 1] = flow[i] + h / v; }
  return flow;
}
/** Where car `i` is on its way after `t` of `n` seconds. All are the same time apart, so they never meet, and end where they began. */
export function loopPlace(k: LoopType, i: number, t: number, n: number): number {
  const o = LOOPS[k], L = loopLength(k), home = ((o.cars - 1) / 2 - i) * o.gap, part = travel(t, n) / (n - 4) * o.laps; if (k !== 'flume') return home + part * L;
  const f = flumeTimes(), P = f[N], H = ((home / L) % 1 + 1) % 1 * N, j = Math.min(N - 1, Math.floor(H)), at = f[j] + (f[j + 1] - f[j]) * (H - j) + part * P, u = ((at % P) + P) % P;
  let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f[m] <= u) lo = m; else hi = m; }
  return (lo + (u - f[lo]) / (f[hi] - f[lo])) * L / N;
}

/** The moving parts. carousel: 'deck', 'beast' 0..11. ferris_wheel: 'wheel', 'gondola' 0..7. teacups: 'plate', 'cup' 0..3. pirate_ship: 'ship'. bumper_cars: 'car' 0..7. coaster: 'train' 0..2, which needs its track. drop_tower: 'ring'. flume, haunted, park_train: 'boat' 0..2, 'cart' 0..3, 'wagon' 0..3 (0 = the engine). */
export type RidePart = 'deck' | 'beast' | 'wheel' | 'gondola' | 'plate' | 'cup' | 'ship' | 'car' | 'train' | 'ring' | 'boat' | 'cart' | 'wagon';
export function partPose(part: RidePart, i: number, t: number, n: number, out: Pose, track = ''): Pose {
  out.x = out.y = out.z = out.yaw = out.tilt = out.roll = 0;
  switch (part) {
    case 'deck': out.yaw = turnOf('carousel', t, n); break;
    case 'beast': { const a = turnOf('carousel', t, n), q = a + (i / 12) * TAU, r = CAROUSEL.r[i % 2 ? 0 : 1]; out.x = Math.sin(q) * r; out.z = Math.cos(q) * r; out.y = CAROUSEL.deck + 0.5 + Math.sin(a * 5 + i * 1.7) * 0.28 * swell(t, n); out.yaw = q + Math.PI / 2; break; }
    // hub of the wheel, and the pivots the gondolas hang from
    case 'wheel': out.y = WHEEL.hub; out.roll = turnOf('ferris_wheel', t, n); break;
    case 'gondola': { const a = turnOf('ferris_wheel', t, n), q = a + (i / 8) * TAU; out.x = Math.sin(q) * WHEEL.r; out.y = WHEEL.hub - Math.cos(q) * WHEEL.r; out.roll = Math.sin(t * 1.9 + i * 2.1) * 0.05 * swell(t, n); break; }
    case 'plate': out.yaw = turnOf('teacups', t, n); break;
    case 'cup': { const s = travel(t, n) / (n - 4), q = (s * TURNS.teacups! + (i + 0.5) / 4) * TAU; out.x = Math.sin(q) * CUPS.r; out.z = Math.cos(q) * CUPS.r; out.yaw = q + s * TAU * cupTurns(i); break; }
    case 'ship': out.y = SHIP.hub; out.roll = turnOf('pirate_ship', t, n); break;
    case 'car': carPose(i, t, n, out); break;
    case 'ring': out.y = towerY(t); out.yaw = TAU * smooth(t / 9.5); break;
    case 'boat': onLoop('flume', loopPlace('flume', i, t, n), 0, 0, 0, out); break;
    case 'cart': onLoop('haunted', loopPlace('haunted', i, t, n), 0, 0, 0, out); break;
    case 'wagon': onLoop('park_train', loopPlace('park_train', i, t, n), 0, 0, 0, out); break;
    case 'train': carPoseOf(layoutOf(track), i, t, out); break;
  }
  return out;
}
/** Seat in the frame of the part it belongs to: x, y, z, yaw of the character's root. */
export function seatIn(type: RideType, i: number): { part: RidePart; index: number; x: number; y: number; z: number; yaw: number } {
  switch (type) {
    case 'carousel': return { part: 'beast', index: i, x: 0, y: 0, z: 0.42, yaw: 0 };
    case 'ferris_wheel': return { part: 'gondola', index: i >> 1, x: i & 1 ? 0.55 : -0.55, y: -WHEEL.drop, z: 0.42, yaw: 0 };
    case 'teacups': { const w = (i % 3) / 3 * TAU; return { part: 'cup', index: Math.floor(i / 3), x: Math.sin(w) * 0.22, y: CUPS.floor, z: Math.cos(w) * 0.22, yaw: w + Math.PI }; }
    case 'pirate_ship': { const row = i >> 1, k = row < 4 ? 3 - row : row - 4, s = row < 4 ? -1 : 1; return { part: 'ship', index: 0, x: s * (0.45 + k * 1.02), y: -SHIP.floor, z: i & 1 ? 0.56 : -0.56, yaw: s < 0 ? Math.PI / 2 : -Math.PI / 2 }; }
    case 'bumper_cars': return { part: 'car', index: i, x: 0, y: 0.3, z: 0.32, yaw: 0 };
    case 'coaster': return { part: 'train', index: i >> 2, x: 0, y: 0, z: 0, yaw: 0 };
    case 'drop_tower': { const w = Math.floor(i / 3) * HALF, k = ((i % 3) - 1) * 0.78, c = Math.cos(w), n = Math.sin(w); return { part: 'ring', index: 0, x: n * TOWER.r + c * k, y: TOWER.seat, z: c * TOWER.r - n * k, yaw: w }; }
    case 'flume': return { part: 'boat', index: i >> 2, x: i & 1 ? -0.36 : 0.36, y: 0.12, z: i & 2 ? -0.1 : 0.95, yaw: 0 };
    case 'haunted': return { part: 'cart', index: i >> 1, x: i & 1 ? -0.37 : 0.37, y: 0.28, z: 0.42, yaw: 0 };
    case 'park_train': return { part: 'wagon', index: 1 + (i >> 2), x: i & 1 ? -0.4 : 0.4, y: 0.35, z: i & 2 ? -0.05 : 0.9, yaw: 0 };
  }
}
/** Where the root of the rider on seat `i` is, `t` seconds into a run of `n` seconds (t = 0: standing still). */
export function seatPose(type: RideType, i: number, t: number, n: number, out: Pose, track = ''): Pose {
  if (type === 'coaster') return coasterSeat(layoutOf(track), i, t, out);
  if (isLoop(type)) { const q = seatIn(type, i); return onLoop(type, loopPlace(type, q.index, t, n), q.x, q.y, q.z, out); }
  const s = seatIn(type, i), p = partPose(s.part, s.index, t, n, out), c = Math.cos(p.yaw), k = Math.sin(p.yaw), x = s.x * c + s.z * k, z = s.z * c - s.x * k;
  const cr = Math.cos(p.roll), sr = Math.sin(p.roll); // tilt of a part is always 0
  p.x += x * cr - s.y * sr; p.y += x * sr + s.y * cr; p.z += z; p.yaw += s.yaw;
  return p;
}
