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
  if (type === 'bumper_cars' || type === 'coaster') return 0;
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

/** The moving parts. carousel: 'deck', 'beast' 0..11. ferris_wheel: 'wheel', 'gondola' 0..7. teacups: 'plate', 'cup' 0..3. pirate_ship: 'ship'. bumper_cars: 'car' 0..7. coaster: 'train' 0..2, which needs its track. */
export type RidePart = 'deck' | 'beast' | 'wheel' | 'gondola' | 'plate' | 'cup' | 'ship' | 'car' | 'train';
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
  }
}
/** Where the root of the rider on seat `i` is, `t` seconds into a run of `n` seconds (t = 0: standing still). */
export function seatPose(type: RideType, i: number, t: number, n: number, out: Pose, track = ''): Pose {
  if (type === 'coaster') return coasterSeat(layoutOf(track), i, t, out);
  const s = seatIn(type, i), p = partPose(s.part, s.index, t, n, out), c = Math.cos(p.yaw), k = Math.sin(p.yaw), x = s.x * c + s.z * k, z = s.z * c - s.x * k;
  const cr = Math.cos(p.roll), sr = Math.sin(p.roll); // tilt of a part is always 0
  p.x += x * cr - s.y * sr; p.y += x * sr + s.y * cr; p.z += z; p.yaw += s.yaw;
  return p;
}
