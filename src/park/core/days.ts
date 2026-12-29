/**
 * What makes one day in the park different from the next: seasons and weather, things that happen by themselves, and parties the player starts.
 * Pure. Season and weather follow from the seed and the clock alone, so there is nothing to save about them.
 */
import { TICKS_PER_SECOND as T, type HappeningKind, type ParkParty, type ParkState, type PartyKind, type RideType, type Season, type Weather } from './types.ts';
import { PARK_ENDLESS, parkLevelOf } from './levels.ts';

const hash = (a: number, b: number): number => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x1b873593, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
/** seconds of one kind of weather, and how many of them make a season */ const SPELL = 90, SPELLS = 4;
/** Do seasons, weather and happenings belong to this game? The older levels stay as they were tuned: a day of sun. */
export const lively = (s: ParkState): boolean => { const l = parkLevelOf(s); return !l || l.id === PARK_ENDLESS || !!l.fresh; };
const spellOf = (s: ParkState): number => Math.floor(s.tick / (SPELL * T));
export function seasonOf(s: ParkState): Season { const l = parkLevelOf(s); return !lively(s) ? 'spring' : l?.season ?? SEASONS[Math.floor(spellOf(s) / SPELLS) % 4]; }
/** how often it is not simply sunny */
const OTHER: Record<Season, [Weather, number]> = { spring: ['rain', 0.4], summer: ['heat', 0.65], autumn: ['rain', 0.6], winter: ['snow', 0.75] };
export function weatherOf(s: ParkState): Weather {
  if (!lively(s)) return 'sun';
  const n = spellOf(s), [w, k] = OTHER[seasonOf(s)], fixed = parkLevelOf(s)?.season;
  return !fixed && n === 0 ? 'sun' : fixed && n % 3 === 0 ? w : hash(s.seed, n) < k ? w : 'sun'; // a level about snow begins with snow
}
/** rides with a roof */ const DRY: readonly RideType[] = ['carousel', 'haunted', 'bumper_cars'];
/** how much more this ride is wanted in this weather */
export const rideMood = (t: RideType, w: Weather): number => (w === 'sun' ? 0 : t === 'flume' ? (w === 'heat' ? 2.5 : w === 'rain' ? -1.2 : -2.5) : w !== 'heat' && DRY.includes(t) ? 1.2 : 0);
/** visitors at the gate */ export const CROWD: Record<Weather, number> = { sun: 1, heat: 1, rain: 0.85, snow: 0.9 };

/** seconds until the next thing happens: at least, and at most so much more */ const PAUSE = [110, 110];
export const pauseOf = (s: ParkState, n: number): number => Math.round((PAUSE[0] + PAUSE[1] * hash(s.seed ^ 0x5bd1e995, n)) * T);
export const HAPPENINGS: readonly HappeningKind[] = ['trip', 'ducks', 'birthday', 'star'];
/** every kind once before one comes again */
export const kindOf = (s: ParkState, n: number): HappeningKind => { const all = parkLevelOf(s)?.happenings ?? HAPPENINGS; return all[(n + Math.floor(hash(s.seed, 77) * all.length)) % all.length]; };
/** seconds, prize */ export const HAPPENING: Record<HappeningKind, { time: number; reward: number }> = { trip: { time: 240, reward: 25 }, birthday: { time: 200, reward: 500 }, star: { time: 260, reward: 900 }, ducks: { time: 100, reward: 300 } };
export const DUCKS = 10, DUCK_PAY = 20, BIRTHDAY = 9, STAR_RIDES = 3;

export const PARTY: Record<PartyKind, { price: number; /** seconds; a parade takes as long as its way */ time: number }> = { parade: { price: 200, time: 0 }, fireworks: { price: 400, time: 34 } };
/** seconds from the end of one party to the next */ export const PARTY_REST = 120;
/** units per second, and the length of the whole procession */ export const MARCH = 1.5, PROCESSION = 13;
/** The place `back` units behind the front of the parade, `t` seconds after it began; false = not on the way now. */
export function paradeAt(p: ParkParty, t: number, back: number, out: { x: number; z: number; yaw: number }): boolean {
  const r = p.route; let d = t * MARCH - back; if (!r || d < 0) return false;
  for (let i = 0; i + 3 < r.length; i += 2) {
    const dx = r[i + 2] - r[i], dz = r[i + 3] - r[i + 1], l = Math.hypot(dx, dz); if (l < 1e-6) continue;
    if (d <= l) { out.x = r[i] + dx * d / l; out.z = r[i + 1] + dz * d / l; out.yaw = Math.atan2(dx, dz); return true; }
    d -= l;
  }
  return false;
}
export const routeLength = (r: readonly number[]): number => { let n = 0; for (let i = 0; i + 3 < r.length; i += 2) n += Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]); return n; };
/** ticks until the next party may begin, 0 = now */
export const partyWait = (s: ParkState): number => Math.max(0, s.fun?.party ? s.fun.party.until + PARTY_REST * T - s.tick : (s.fun?.rest ?? 0) - s.tick);

/** For saves. */
export function goodFun(s: ParkState): boolean {
  const f = s.fun, int = Number.isInteger, num = Number.isFinite; if (f === undefined) return true;
  if (!f || !int(f.next) || !int(f.count) || f.count < 0 || !(f.rest === undefined || int(f.rest))) return false;
  const h = f.now, p = f.party;
  if (h && !(HAPPENINGS.includes(h.kind) && [h.until, h.need, h.done, h.reward, h.more].every((v) => int(v) && v >= 0) && (h.ducks === undefined || (Array.isArray(h.ducks) && h.ducks.length <= DUCKS && h.ducks.every((d) => d && int(d.id) && [d.x, d.z].every((v) => num(v) && v > 0) && d.x < s.map.w && d.z < s.map.d))))) return false;
  return !p || (Object.hasOwn(PARTY, p.what) && int(p.since) && int(p.until) && (p.route === undefined ? p.what === 'fireworks' : Array.isArray(p.route) && p.route.length % 2 === 0 && p.route.length >= 4 && p.route.length < 2000 && p.route.every(num)));
}
