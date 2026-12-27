/**
 * Roller coasters: a track is a STRING, one letter per piece, starting where the train leaves the station. Everything else follows from it:
 * the curve in space, the ride of the train, how long it takes and how wild it is. Pure maths, no Three.js; the same on every computer.
 *
 * Frame of the station (footprint 10 x 4, front = +Z, rot 0): the track runs along +X at z = -1, from x = -5 to 5. `h` counts from RAIL.
 * Slopes round themselves off: the letters only say how high a piece ends, and where two of them meet the curve is smooth.
 * Turns lean by themselves. The first climb is always a chain lift ('u' before any way down); 'c' pulls anywhere.
 */
import type { Pose } from './motion.ts';

export type Piece = 's' | 'l' | 'r' | 'L' | 'R' | 'u' | 'U' | 'c' | 'd' | 'D' | 'o' | 'O';
export const PIECES: Record<Piece, { name: string; price: number; /** level length and climb */ len: number; up: number; /** radius, + = right */ turn: number }> = {
  s: { name: 'Ευθεία', price: 40, len: 2, up: 0, turn: 0 },
  l: { name: 'Κλειστή στροφή αριστερά', price: 90, len: 3 * Math.PI / 2, up: 0, turn: -3 }, r: { name: 'Κλειστή στροφή δεξιά', price: 90, len: 3 * Math.PI / 2, up: 0, turn: 3 },
  L: { name: 'Ανοιχτή στροφή αριστερά', price: 130, len: 5 * Math.PI / 2, up: 0, turn: -5 }, R: { name: 'Ανοιχτή στροφή δεξιά', price: 130, len: 5 * Math.PI / 2, up: 0, turn: 5 },
  u: { name: 'Ανηφόρα', price: 100, len: 4, up: 2, turn: 0 }, U: { name: 'Απότομη ανηφόρα', price: 150, len: 4, up: 4, turn: 0 },
  c: { name: 'Αλυσίδα που τραβάει', price: 180, len: 4, up: 2, turn: 0 },
  d: { name: 'Κατηφόρα', price: 100, len: 4, up: -2, turn: 0 }, D: { name: 'Απότομη κατηφόρα', price: 150, len: 4, up: -4, turn: 0 },
  o: { name: 'Λούπινγκ', price: 900, len: 8 + 2 * Math.PI * 2.7, up: 0, turn: 0 }, O: { name: 'Λούπινγκ', price: 900, len: 8 + 2 * Math.PI * 2.7, up: 0, turn: 0 },
};
export const isPiece = (c: string): c is Piece => Object.hasOwn(PIECES, c);
/** height of the rails in the station; of its platform; highest track; longest track; room a train needs above another track or a path */
export const RAIL = 0.75, PLATFORM = 0.6, MAX_H = 14, MAX_PIECES = 90, ROOM = 3;
const LOOP_R = 2.7, STATION = 10, STEP = 0.2, G = 7;
/** three cars of four */ export const CARS = 3, CAR_GAP = 2.3, COASTER_SEATS = 12;
export const trackPrice = (track: string): number => [...track].reduce((n, c) => n + (isPiece(c) ? PIECES[c].price : 0), 0);

// ---------------------------------------------------------------- the grid

/** End of the track: a point on the edge of a tile, in cells from the back left corner of the station, and where it is heading (0 +X, 1 +Z, 2 -X, 3 -Z). */
export interface Tip { x: number; z: number; dir: number; h: number }
export const START: Tip = { x: STATION, z: 1, dir: 0, h: 0 }, GOAL: Tip = { x: 0, z: 1, dir: 0, h: 0 };
const FX = [1, 0, -1, 0], FZ = [0, 1, 0, -1];
export const isGoal = (t: Tip): boolean => t.x === GOAL.x && t.z === GOAL.z && t.dir === GOAL.dir && t.h === GOAL.h;
export function advance(t: Tip, p: Piece): Tip {
  const { up, turn, len } = PIECES[p], loop = p === 'o' ? 2 : p === 'O' ? -2 : 0, r = Math.abs(turn), side = loop || turn, ahead = loop ? 8 : r || len, k = (t.dir + 1) % 4;
  return { x: t.x + FX[t.dir] * ahead + FX[k] * side, z: t.z + FZ[t.dir] * ahead + FZ[k] * side, dir: turn ? (t.dir + (turn > 0 ? 1 : 3)) % 4 : t.dir, h: t.h + up };
}
/** A tile (column, row; the station is 0..4 x 0..1) under a piece, with the lowest and highest point of the rails over it. */
export interface Under { i: number; j: number; lo: number; hi: number }
export function tilesOf(t: Tip, p: Piece): Under[] {
  const { up, turn } = PIECES[p], out: Under[] = [], k = (t.dir + 1) % 4, r = Math.abs(turn), n = r ? (r + 1) / 2 : p === 's' ? 1 : p === 'o' || p === 'O' ? 4 : 2, side = turn > 0 || p === 'o' ? 1 : -1;
  const add = (a: number, b: number, lo: number, hi: number): void => { const x = t.x + FX[t.dir] * (2 * a + 1) + FX[k] * 2 * b, z = t.z + FZ[t.dir] * (2 * a + 1) + FZ[k] * 2 * b; out.push({ i: Math.floor(x / 2), j: Math.floor(z / 2), lo, hi }); };
  if (r) { for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (r < 4 || !((a === 0 && b === 2) || (a === 0 && b === 1) || (a === 1 && b === 2))) add(a, b * side, t.h, t.h); }
  else if (p === 'o' || p === 'O') for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) add(a, b * side, t.h, t.h + (a === 1 || a === 2 ? LOOP_R * 2 : LOOP_R * 1.75));
  else if (n === 1) add(0, 0, t.h, t.h);
  else { const m = t.h + up * 0.35, q = t.h + up * 0.65; add(0, 0, Math.min(t.h, q), Math.max(t.h, q)); add(1, 0, Math.min(m, t.h + up), Math.max(m, t.h + up)); }
  return out;
}
const tileKey = (i: number, j: number): number => (i + 512) * 1024 + j + 512;
const crosses = (a: { lo: number; hi: number }, b: { lo: number; hi: number }): boolean => a.lo < b.hi + ROOM && b.lo < a.hi + ROOM;
export type TrackProblem = 'badPiece' | 'tooLow' | 'tooHigh' | 'tooLong' | 'crossing';
export interface Course { /** tip before every piece, and the last one */ tips: Tip[]; tiles: Under[][]; closed: boolean; problem: TrackProblem | null; /** first bad piece */ at: number }
/** Follows the letters over the grid. Looks only at the track itself; what else stands in the park is the park's business. */
export function follow(track: string): Course {
  const tips = [{ ...START }], tiles: Under[][] = [], out: Course = { tips, tiles, closed: false, problem: null, at: -1 }, taken = new Map<number, { n: number; u: Under }[]>();
  const fail = (problem: TrackProblem, at: number): void => { if (!out.problem) { out.problem = problem; out.at = at; } };
  if (track.length > MAX_PIECES) fail('tooLong', MAX_PIECES);
  for (let n = 0; n < track.length; n++) {
    const p = track[n], t = tips[n];
    if (!isPiece(p)) { fail('badPiece', n); break; }
    if (n && isGoal(t)) { fail('crossing', n); break; } // nothing comes after the way back
    const next = advance(t, p), under = tilesOf(t, p);
    if (next.h < 0) fail('tooLow', n);
    if (next.h > MAX_H || ((p === 'o' || p === 'O') && t.h + LOOP_R * 2 > MAX_H + 2)) fail('tooHigh', n);
    for (const u of under) {
      if (u.i >= 0 && u.i < STATION / 2 && u.j >= 0 && u.j < 2) fail('crossing', n);
      const key = tileKey(u.i, u.j), list = taken.get(key) ?? [];
      if (list.some((o) => o.n < n - 1 && crosses(o.u, u))) fail('crossing', n);
      list.push({ n, u }); taken.set(key, list);
    }
    tips.push(next); tiles.push(under);
  }
  out.closed = !out.problem && track.length > 0 && isGoal(tips[tips.length - 1]);
  return out;
}

const courses = new Map<string, Course>();
/** follow(), remembered */
export function courseOf(track: string): Course { let c = courses.get(track); if (!c) { if (courses.size > 400) courses.clear(); courses.set(track, (c = follow(track))); } return c; }

/**
 * The shortest sensible way from the end of the track back into the station, or null. `free` says whether a tile may carry rails at that height.
 * Goes downhill rather than up, and prefers wide turns when they cost nothing.
 */
export function closeTrack(track: string, free: (u: Under) => boolean = () => true): string | null {
  const c = follow(track); if (c.problem) return null;
  if (c.closed) return '';
  const taken = new Map<number, Under[]>(), last = c.tiles.length - 1;
  c.tiles.forEach((list, n) => list.forEach((u) => { if (n === last) return; const k = tileKey(u.i, u.j); const l = taken.get(k); if (l) l.push(u); else taken.set(k, [u]); }));
  const lastOwn = c.tiles[last] ?? [];
  const COST: [Piece, number][] = [['s', 2], ['L', 8.6], ['R', 8.6], ['l', 5.4], ['r', 5.4], ['d', 4.2], ['D', 4.6], ['u', 14]];
  interface Node { t: Tip; g: number; f: number; way: string; from: Node | null; under: Under[] }
  const id = (t: Tip): string => `${t.x},${t.z},${t.dir},${t.h}`, start = c.tips[c.tips.length - 1], best = new Map<string, number>(), rest = (t: Tip): number => Math.max(Math.abs(t.x - GOAL.x) + Math.abs(t.z - GOAL.z), t.h) * 0.85;
  // binary heap, smallest f first; ties by age, so that the answer never depends on chance
  const heap: Node[] = [], up = (i: number): void => { while (i) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const push = (n: Node): void => { heap.push(n); up(heap.length - 1); };
  const pull = (): Node => { const top = heap[0], end = heap.pop()!; if (heap.length) { heap[0] = end; for (let i = 0; ;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k].f < heap[m].f) m = k; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  push({ t: start, g: 0, f: rest(start), way: '', from: null, under: [] }); best.set(id(start), 0);
  for (let tries = 0; heap.length && tries < 40000; tries++) {
    const n = pull();
    if (n.way && isGoal(n.t)) return n.way;
    if (n.g > (best.get(id(n.t)) ?? Infinity) || track.length + n.way.length >= MAX_PIECES) continue;
    for (const [p, cost] of COST) {
      const t = advance(n.t, p); if (t.h < 0 || t.h > MAX_H) continue;
      const g = n.g + cost + (p === 's' || p === 'd' || p === 'D' ? 0 : n.t.h * 0.02), key = id(t); // coming down early leaves speed for the way home
      if (g >= (best.get(key) ?? Infinity)) continue;
      const under = tilesOf(n.t, p);
      const clash = under.some((u) => {
        if (u.i >= 0 && u.i < STATION / 2 && u.j >= 0 && u.j < 2) return true;
        if (!free(u) || taken.get(tileKey(u.i, u.j))?.some((o) => crosses(o, u))) return true;
        if (n.way && lastOwn.some((o) => o.i === u.i && o.j === u.j && crosses(o, u))) return true;
        for (let q = n.from; q; q = q.from) if (q.under.some((o) => o.i === u.i && o.j === u.j && crosses(o, u))) return true; // the way itself, except the piece just before
        return false;
      });
      if (clash) continue;
      best.set(key, g); push({ t, g, f: g + rest(t), way: n.way + p, from: n, under });
    }
  }
  return null;
}

// ---------------------------------------------------------------- the curve

export interface Layout {
  track: string; course: Course; /** length with the station, in units */ length: number; closed: boolean;
  /** every STEP units: x, y, z, tangent, up (9 numbers), in the frame of the station's centre */ line: Float32Array; count: number; step: number;
  /** where each piece begins (index 0 = the station) */ starts: number[]; /** chain lift per piece */ chain: boolean[];
  ride: Ride; feel: Feel;
}
export interface Ride {
  /** seconds from leaving to standing still again */ time: number;
  /** distance of the middle car, RATE times a second */ at: Float32Array;
  /** where the train gave up, or null */ stuck: number | null; /** the track is not finished: the ride ends where the rails do */ open: boolean;
  top: number;
}
export interface Feel { excitement: number; intensity: number; nausea: number; /** units per second */ speed: number; /** highest fall */ drop: number; /** seconds of floating */ air: number; loops: number; /** a good price */ ticket: number }
export const RATE = 20;
const smooth = (k: number): number => k * k * (3 - 2 * k);

function curve(c: Course, track: string): { pts: number[]; starts: number[]; chain: boolean[] } {
  const P = [...track.slice(0, c.tiles.length)] as Piece[], n = P.length;
  // slope where pieces meet: none beside level track, otherwise between the two (harmonic mean, never overshoots)
  const grade = P.map((p) => PIECES[p].up / PIECES[p].len), joint: number[] = [0];
  for (let i = 1; i < n; i++) { const a = grade[i - 1], b = grade[i]; joint.push(a * b > 0 ? (2 * a * b) / (a + b) : 0); }
  joint.push(0);
  let falls = false;
  const chain = P.map((p) => { if (PIECES[p].up < 0) falls = true; return p === 'c' || (PIECES[p].up > 0 && !falls); });
  /** x, y, z, pitch, heading, dir of the bend (1 right, -1 left, 0) */
  const pts: number[] = [], starts: number[] = [0];
  const put = (x: number, y: number, z: number, pitch: number, yaw: number, bend: number): void => { pts.push(x - STATION / 2, y + RAIL, z - 2, pitch, yaw, bend); };
  for (let i = 0; i < STATION * 10; i++) put(i / 10, 0, 1, 0, 0, 0);
  P.forEach((p, i) => {
    starts.push(pts.length / 6);
    const t = c.tips[i], { len, up, turn } = PIECES[p], f = [FX[t.dir], FZ[t.dir]], k = (t.dir + 1) % 4, r = [FX[k], FZ[k]], yaw0 = t.dir * Math.PI / 2, m = Math.ceil(len / 0.1);
    for (let s = 0; s < m; s++) {
      const u = s / m, q = u * len;
      if (p === 'o' || p === 'O') {
        const side = (p === 'o' ? 2 : -2) * smooth(u), a = q < 4 ? 0 : q > len - 4 ? Math.PI * 2 : (q - 4) / LOOP_R, x = q < 4 ? q : q > len - 4 ? 8 - (len - q) : 4 + LOOP_R * Math.sin(a);
        put(t.x + f[0] * x + r[0] * side, t.h + LOOP_R * (1 - Math.cos(a)), t.z + f[1] * x + r[1] * side, a, yaw0, 0);
      } else if (turn) {
        const R = Math.abs(turn), g = turn > 0 ? 1 : -1, a = q / R, x = R * Math.sin(a), side = g * R * (1 - Math.cos(a));
        put(t.x + f[0] * x + r[0] * side, t.h, t.z + f[1] * x + r[1] * side, 0, yaw0 + g * a, g / R);
      } else {
        const m0 = joint[i] * len, m1 = joint[i + 1] * len, u2 = u * u, u3 = u2 * u, y = (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * up + (u3 - u2) * m1, dy = ((3 * u2 - 4 * u + 1) * m0 + (6 * u - 6 * u2) * up + (3 * u2 - 2 * u) * m1) / len;
        put(t.x + f[0] * q, t.h + y, t.z + f[1] * q, Math.atan(dy), yaw0, 0);
      }
    }
  });
  const e = c.tips[n]; starts.push(pts.length / 6); put(e.x, e.h, e.z, 0, e.dir * Math.PI / 2, 0);
  soften(pts, starts, P);
  return { pts, starts, chain };
}
/** Rounds off the hills: level track begins to rise a little before the climb. The station and the loops stay as they are. */
function soften(pts: number[], starts: number[], P: Piece[]): void {
  const n = pts.length / 6, W = 22, FAR = 40, room = new Int16Array(n).fill(FAR), fixed = (a: number, b: number): void => { for (let i = 0; i < n; i++) room[i] = Math.min(room[i], Math.max(0, i < a ? a - i : i - b)); };
  fixed(0, 83); fixed(n - 1, n - 1); P.forEach((p, i) => { if (p === 'o' || p === 'O') fixed(starts[i + 1], starts[i + 2]); });
  const y = new Float64Array(n), sum = new Float64Array(n + 1); for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + pts[i * 6 + 1];
  const upTo = (u: number): number => { const i = Math.min(n - 1, Math.floor(u)); return sum[i] + (sum[i + 1] - sum[i]) * (u - i); }; // the window grows gently, or its edge would show
  for (let i = 0; i < n; i++) { const k = room[i] / FAR, w = Math.min(W * k * k * (3 - 2 * k), i, n - 1 - i); y[i] = (upTo(i + w + 1) - upTo(i - w)) / (2 * w + 1); }
  for (let i = 0; i < n; i++) {
    pts[i * 6 + 1] = y[i]; if (!room[i]) continue;
    const a = Math.max(0, i - 1) * 6, b = Math.min(n - 1, i + 1) * 6; pts[i * 6 + 3] = Math.atan2(y[b / 6] - y[a / 6], Math.hypot(pts[b] - pts[a], pts[b + 2] - pts[a + 2]) || 1);
  }
}

/** The train on its rails. Heights decide the speed; a chain or the wheels of the station help only where they are. */
function run(y: (s: number) => number, length: number, closed: boolean, pulls: (s: number) => boolean, brake: number): Ride & { v: Float32Array } {
  const at: number[] = [STATION / 2], speeds: number[] = [0], H = 1 / 120, D = 0.15, half = (CARS - 1) / 2 * CAR_GAP, end = closed ? length + STATION / 2 : length - half - CAR_GAP / 2;
  let s = STATION / 2, v = 0, top = 0, stuck: number | null = null, still = 0;
  for (let k = 1; k < 120 * 400; k++) {
    let slope = 0, chain = false;
    for (let j = 0; j < CARS; j++) { const q = s + (j - (CARS - 1) / 2) * CAR_GAP; slope += (y(q + D) - y(q - D)) / (2 * D) / CARS; chain ||= pulls(q); }
    let a = -G * slope - (v > 0 ? 0.075 + 0.0011 * v * v : 0);
    const home = closed && s > length - brake, out = s < STATION + half + 1;
    const push = out ? 3.4 : chain ? 2.8 : home ? 1.6 : 0;
    if (push && v < push) a = Math.max(a, Math.min(5, (push - v) * 4 + 0.4)); // wheels or chain
    v += a * H;
    if (home) v = Math.min(v, Math.max(0.35, Math.sqrt(Math.max(0, 2 * bite(brake) * (end - s)))));
    if (v < 0.02 && !push) { v = 0; if (++still > 12) { stuck = s; break; } } else still = 0;
    s += Math.max(0, v) * H; top = Math.max(top, v);
    if (k % (120 / RATE) === 0) { at.push(Math.min(s, end)); speeds.push(v); }
    if (s >= end) break;
  }
  at.push(stuck ?? end); speeds.push(0);
  return { time: Math.ceil((at.length - 1) / RATE * 10) / 10, at: Float32Array.from(at), stuck, open: !closed, top, v: Float32Array.from(speeds) };
}
/** Brakes strong enough for the fastest train in the room they have. */
const bite = (brake: number): number => 160 / (2 * (brake + STATION / 2));

function measure(line: Float32Array, count: number, ride: Ride & { v: Float32Array }, track: string, length: number, heights: { drop: number }): Feel {
  const D = 3;
  let air = 0, press = 1, side = 0, sideSum = 0;
  for (let k = 0; k < ride.at.length; k++) {
    const v = ride.v[k], i = Math.round(ride.at[k] / STEP), a = ((i - D + count) % count) * 9, b = ((i + D) % count) * 9, m = (i % count) * 9, K = v * v / (2 * D * STEP * G);
    if (v < 1.5 || (ride.open && (i < D || i + D >= count))) continue;
    const ax = (line[b + 3] - line[a + 3]) * K, ay = (line[b + 4] - line[a + 4]) * K + 1, az = (line[b + 5] - line[a + 5]) * K, ux = line[m + 6], uy = line[m + 7], uz = line[m + 8], tx = line[m + 3], ty = line[m + 4], tz = line[m + 5];
    const down = ax * ux + ay * uy + az * uz, across = Math.abs(ax * (ty * uz - tz * uy) + ay * (tz * ux - tx * uz) + az * (tx * uy - ty * ux));
    if (down < 0.55) air += 1 / RATE;
    press = Math.max(press, down); side = Math.max(side, across); sideSum += across / RATE;
  }
  const P = [...track] as Piece[], loops = P.filter((p) => p === 'o' || p === 'O').length, turns = P.filter((p) => PIECES[p]?.turn).length, tight = P.filter((p) => p === 'l' || p === 'r').length;
  let hills = 0; P.forEach((p, i) => { if (PIECES[p]?.up < 0 && !(PIECES[P[i - 1]]?.up < 0)) hills++; });
  const kinds = new Set(P).size, lim = (x: number): number => Math.round(Math.min(10, Math.max(0, x)) * 10) / 10, soft = (x: number, half: number): number => x / (x + half);
  const excitement = lim(1.2 + 3 * soft(ride.top, 8) + 2.4 * soft(hills, 2.5) + 1.6 * soft(air, 2) + 1.7 * soft(loops, 0.8) + 1.4 * soft(length, 150) + 1.1 * soft(kinds, 5) + 0.6 * soft(turns, 5) - (ride.time < 14 ? 1.2 : 0));
  const intensity = lim(ride.top * 0.27 + heights.drop * 0.09 + soft(Math.max(0, press - 1.6), 3) * 1.6 + loops * 0.8 + soft(side, 2) * 1.2 + soft(air, 4) - 0.4);
  const nausea = lim(0.4 + loops * 1.1 + tight * 0.16 + turns * 0.08 + soft(sideSum, 12) * 2.4 + ride.top * 0.09 + soft(air, 4));
  return { excitement, intensity, nausea, speed: ride.top, drop: heights.drop, air, loops, ticket: 2 * Math.max(4, Math.round(3 + excitement * 1.35)) };
}

const cache = new Map<string, Layout>();
/** Everything about a track, worked out once. */
export function layoutOf(track: string): Layout {
  const old = cache.get(track); if (old) return old;
  const course = follow(track), { pts, starts, chain } = curve(course, track), n = pts.length / 6, dist = new Float64Array(n);
  for (let i = 1; i < n; i++) { const a = (i - 1) * 6, b = i * 6; dist[i] = dist[i - 1] + Math.hypot(pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2]); }
  // the same step everywhere, a whole number of them
  const length = dist[n - 1], count = Math.round(length / STEP), step = length / count, closed = course.closed;
  const flat = new Float32Array(count * 6 + 6);
  for (let i = 0, k = 0; i <= count; i++) {
    const s = Math.min(i * step, length); while (k < n - 2 && dist[k + 1] < s) k++;
    const f = Math.min(1, (s - dist[k]) / (dist[k + 1] - dist[k] || 1)), a = k * 6, b = a + 6;
    for (let j = 0; j < 6; j++) { let d = pts[b + j] - pts[a + j]; if (j === 3 || j === 4) d = Math.atan2(Math.sin(d), Math.cos(d)); flat[i * 6 + j] = j === 5 ? pts[a + j] : pts[a + j] + d * f; }
  }
  const begin = starts.map((i) => dist[Math.min(i, n - 1)]);
  const y = (s: number): number => { let u = s / step; if (closed) u = ((u % count) + count) % count; else u = Math.min(count, Math.max(0, u)); const i = Math.min(count - 1, Math.floor(u)), f = u - i; return flat[i * 6 + 1] * (1 - f) + flat[i * 6 + 7] * f; };
  const pulled = new Uint8Array(count + 1);
  chain.forEach((c, i) => { if (c) for (let k = Math.round(begin[i + 1] / step); k <= Math.round(begin[i + 2] / step); k++) pulled[k] = 1; });
  // brakes: the last level track before the station helps, up to 8 units of it
  let brake = 0; for (let i = track.length - 1; closed && i >= 0 && brake < 8 && isPiece(track[i]) && !PIECES[track[i] as Piece].up && track[i] !== 'o' && track[i] !== 'O'; i--) brake += PIECES[track[i] as Piece].len;
  const ride = run(y, length, closed, (s) => s >= 0 && s <= length && !!pulled[Math.round(s / step)], Math.min(8, brake));
  // speed along the track, for the lean of the turns; where no train comes, a quiet one is assumed
  const speed = new Float32Array(count + 1).fill(4);
  for (let k = 1; k < ride.at.length; k++) for (let i = Math.max(0, Math.floor(ride.at[k - 1] / step)); i <= ride.at[k] / step && i <= count; i++) speed[i] = ride.v[k];
  let lean = new Float32Array(count + 1);
  for (let i = 0; i <= count; i++) lean[i] = Math.atan(Math.min(1.1, Math.max(0.2, speed[i] * speed[i] / G * Math.abs(flat[i * 6 + 5])))) * Math.sign(flat[i * 6 + 5]);
  for (let pass = 0; pass < 3; pass++) { // eased in before the turn and out after it
    const w = 7, next = new Float32Array(count + 1);
    for (let i = 0; i <= count; i++) { let t = 0; for (let j = -w; j <= w; j++) { const q = i + j; t += q < 0 || q > count ? 0 : lean[q]; } next[i] = t / (2 * w + 1); }
    lean = next;
  }
  for (let i = 0; i <= count; i++) { const s = i * step; lean[i] *= Math.min(1, Math.max(0, (s - STATION) / 2)) * (closed ? Math.min(1, Math.max(0, (length - s) / 2)) : 1); }
  const line = new Float32Array((count + 1) * 9);
  for (let i = 0; i <= count; i++) {
    const a = i * 6, o = i * 9, p = flat[a + 3], h = flat[a + 4], b = lean[i], cp = Math.cos(p), sp = Math.sin(p), ch = Math.cos(h), sh = Math.sin(h), cb = Math.cos(b), sb = Math.sin(b);
    // heading h: forward (ch, 0, sh), right (-sh, 0, ch)
    line.set([flat[a], flat[a + 1], flat[a + 2], cp * ch, sp, cp * sh, -sp * ch * cb - sh * sb, cp * cb, -sp * sh * cb + ch * sb], o);
  }
  let drop = 0; { let hi = 0; for (let i = 0; i <= count; i++) { const v = flat[i * 6 + 1]; if (i && v >= flat[i * 6 - 5]) hi = v; else drop = Math.max(drop, hi - v); } }
  const out: Layout = { track, course, length, closed, line, count, step, starts: begin, chain, ride: { time: ride.time, at: ride.at, stuck: ride.stuck, open: ride.open, top: ride.top }, feel: measure(line, count, ride, track, length, { drop }) };
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  cache.set(track, out);
  return out;
}
/** May visitors ride it? */
export const isReady = (track: string | undefined): boolean => { if (!track) return false; const l = layoutOf(track); return l.closed && l.ride.stuck === null; };

// ---------------------------------------------------------------- where things are

/** x, y, z, tangent and up at a distance along the track (goes round when the track is closed) */
export function frameAt(l: Layout, s: number, out: Float32Array | number[]): void {
  let u = s / l.step; if (l.closed) u = ((u % l.count) + l.count) % l.count; else u = Math.min(l.count, Math.max(0, u));
  const i = Math.min(l.count - 1, Math.floor(u)), f = u - i, a = i * 9;
  for (let j = 0; j < 9; j++) out[j] = l.line[a + j] * (1 - f) + l.line[a + 9 + j] * f;
  for (const j of [3, 6]) { const n = Math.hypot(out[j], out[j + 1], out[j + 2]) || 1; out[j] /= n; out[j + 1] /= n; out[j + 2] /= n; }
}
/** Distance of the middle car, `t` seconds after it left. */
export function distanceAt(l: Layout, t: number): number { const a = l.ride.at, u = Math.min(a.length - 1, Math.max(0, t * RATE)); if (u === a.length - 1 && l.closed && l.ride.stuck === null) return STATION / 2; const i = Math.min(a.length - 2, Math.floor(u)); return a[i] + (a[i + 1] - a[i]) * (u - i); }
const F = new Float32Array(9);
/** A point fixed to the train at distance `s` -> pose in the station's frame. Own frame: +Z ahead, +Y away from the rails, +X to the left. */
export function onTrack(l: Layout, s: number, x: number, y: number, z: number, out: Pose): Pose {
  frameAt(l, s, F);
  const [px, py, pz, tx, ty, tz, ux, uy, uz] = F, lx = uy * tz - uz * ty, ly = uz * tx - ux * tz, lz = ux * ty - uy * tx; // left = up x ahead
  out.x = px + lx * x + ux * y + tx * z; out.y = py + ly * x + uy * y + ty * z; out.z = pz + lz * x + uz * y + tz * z;
  // turn = Rz(roll) * Rx(tilt) * Ry(yaw), as everywhere in motion.ts
  out.tilt = Math.asin(Math.min(1, Math.max(-1, uz))); out.yaw = Math.atan2(-lz, tz); out.roll = Math.atan2(-ux, uy);
  return out;
}
/** Car 0 leads. */
export const carPoseOf = (l: Layout, car: number, t: number, out: Pose): Pose => onTrack(l, distanceAt(l, t) + ((CARS - 1) / 2 - car) * CAR_GAP, 0, 0, 0, out);
/** Root of the rider: seats 0..3 in the first car, two rows of two. */
export function coasterSeat(l: Layout, seat: number, t: number, out: Pose): Pose {
  const car = seat >> 2, row = (seat >> 1) & 1;
  return onTrack(l, distanceAt(l, t) + ((CARS - 1) / 2 - car) * CAR_GAP, seat & 1 ? -0.43 : 0.43, 0.3, row ? -0.12 : 0.88, out);
}

/** Three that are ready to use, from quiet to wild. */
export const READY_TRACKS: { key: string; name: string; track: string }[] = [
  { key: 'worm', name: 'Κάμπια', track: 'suusLLsdsuddLsl' },
  { key: 'bolt', name: 'Αστραπή', track: 'UUlLDUDullDLldLsl' },
  { key: 'dragon', name: 'Δράκος', track: 'UUUlDDlOuoLUlDlslDldl' },
];
