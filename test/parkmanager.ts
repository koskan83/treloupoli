/** A careful player for any park level: finds places along the paths by itself, and looks round every 20 s. */
import { must, rect, type Park } from './parkhelp.ts';
import { ATTRACTIONS, SCENERY, isRide, place, statsOf } from '../src/park/core/catalog.ts';
import { READY_TRACKS, trackPrice } from '../src/park/core/coaster.ts';
import { allowed, parkLevelOf } from '../src/park/core/levels.ts';
import { TICKS_PER_SECOND, type AttractionType, type ParkCommand, type Rot, type SceneryType, type StaffRole } from '../src/park/core/types.ts';

export function parkManager(p: Park, every = 20): () => void {
  const s = p.state, L = parkLevelOf(s)!, goal = L.goal, A = s.map.area, gate = s.map.gate.at, end = A.z + A.d;
  const all = (Object.keys(ATTRACTIONS) as AttractionType[]).filter((t) => allowed(s, t)), rides = all.filter(isRide).sort((a, b) => ATTRACTIONS[a].price - ATTRACTIONS[b].price);
  const isPath = (x: number, z: number): boolean => !!s.paths[Math.floor(z / 2) * (s.map.w / 2) + Math.floor(x / 2)];
  const many = (t: AttractionType) => s.attractions.filter((a) => a.type === t).length, staff = (r: StaffRole) => s.people.filter((q) => q.role === r && q.activity !== 'leaving').length;
  // an avenue from the gate and cross streets on it, as far as there is money and no tree
  const begun = L.ready?.find((c) => c.type === 'buildPath'), mid = begun ? Math.min(...(L.ready ?? []).flatMap((c) => (c.type === 'buildPath' ? c.tiles.map((t) => t[1]) : []))) : 0;
  const cross = begun ? [mid, mid + 12].filter((z) => z < end - 6) : [A.d <= 22 ? end - 8 : end - 14, end - 28].filter((z, k) => !k || z >= A.z + 6).map((z) => z - (z % 2));
  const tiles = (list: [number, number][]): ParkCommand[] => { const free = list.filter(([x, z]) => !isPath(x, z) && p.check({ type: 'buildPath', tiles: [[x, z]] }).ok); return free.length ? [{ type: 'buildPath', tiles: free }] : []; };
  let paved = 0; const plans: (() => ParkCommand[])[] = [];
  // the avenue goes all the way at once: a ride must not cut it off
  const top = Math.min(...cross);
  if (!begun) plans.push(() => tiles([...rect(gate, top, 2, end - top), ...rect(gate - 10, cross[0], 22, 2)]));
  plans.push(() => tiles(rect(A.x + 2, cross[0], A.w - 4, 2)));
  if (cross[1] !== undefined) plans.push(() => tiles(rect(A.x + 2, cross[1], A.w - 4, 2)));
  /** the free place nearest to the gate whose entrance and exit are on a path */
  const site = (what: AttractionType): ParkCommand | null => {
    const def = ATTRACTIONS[what]; let best: ParkCommand | null = null, bd = Infinity;
    const tracks = what === 'coaster' ? (many('coaster') % 2 ? [READY_TRACKS[1], READY_TRACKS[0]] : [READY_TRACKS[0], READY_TRACKS[1]]).map((t) => t.track) : [undefined];
    for (const track of tracks) { for (const rot of [0, 1, 2, 3] as Rot[]) for (let z = A.z; z < end; z += 2) for (let x = A.x; x < A.x + A.w; x += 2) {
      const e = place(def, { x, z, rot }, ...def.entry), o = place(def, { x, z, rot }, ...def.exit); if (!isPath(...e) || !isPath(...o)) continue;
      const d = Math.abs(e[0] - gate) + (end - e[1]) * 0.7; if (d >= bd) continue;
      const c = { type: 'buildAttraction', what, x, z, rot, ...(track ? { track } : {}) } as ParkCommand, k = p.check(c);
      if (k.ok || k.problem === 'noMoney') { bd = d; best = c; }
    } if (best) return best; }
    return best;
  };
  const near = (what: SceneryType, n: number): ParkCommand[] => {
    const d = SCENERY[what], out: ParkCommand[] = [], had = s.scenery.filter((i) => i.type === what);
    const W = A.w - d.w, all = W * (A.d - d.d);
    for (let k = 0; k < all && out.length < n; k++) { const at = (k * 997 + s.nextId * 31) % all, x = A.x + at % W, z = A.z + Math.floor(at / W); if (d.onPath && !isPath(x, z)) continue; if (d.onPath && had.some((i) => Math.hypot(i.x - x, i.z - z) < 7)) continue;
      const c: ParkCommand = { type: 'placeScenery', what, x, z, rot: 0 }; if (p.check(c).ok) { out.push(c); } }
    return out;
  };
  const shop = (t: AttractionType): ParkCommand[] | null => { if (!allowed(s, t)) return null; const c = site(t); return c && [c]; };
  const ride = (t: AttractionType): ParkCommand[] | null => { const c = site(t); if (c) return [c]; const next = plans[paved]; if (next) { paved++; const v = next(); return v.length ? v : null; } return null; };
  const hire = (role: StaffRole): ParkCommand[] => [{ type: 'hire', role }];
  /** the first thing that is wanted and has a place */
  const wish = (): ParkCommand[] | null => {
    const v = s.people.filter((q) => q.visitor && q.activity !== 'leaving'), need = (k: 'hunger' | 'thirst' | 'toilet' | 'tired') => v.filter((q) => q.visitor![k] > 0.65).length / Math.max(8, v.length), own = s.attractions.filter((a) => isRide(a.type)), shops = s.attractions.length - own.length;
    const pretty = s.scenery.reduce((n, i) => n + SCENERY[i.type].beauty, 0), green: SceneryType = s.nextId % 2 ? 'flower_bed' : 'park_tree', fresh = rides.filter((t) => !many(t)), more = goal.kind === 'rating' ? 5 : 1.5, count = (t: SceneryType) => s.scenery.filter((i) => i.type === t).length;
    const line = own.filter((a) => a.open).sort((a, b) => b.queue.length / statsOf(b).seats - a.queue.length / statsOf(a).seats)[0], long = !!line && (line.queue.length > statsOf(line).seats * 0.5 || goal.kind === 'crowd');
    const best = (['popcorn', 'balloons', 'ice_cream', 'lemonade'] as const).filter((t) => allowed(s, t)).sort((a, b) => many(a) - many(b))[0], big = goal.kind === 'coaster' && s.money! > 9000;
    const list: [boolean, () => ParkCommand[] | 'save' | null][] = [
      [!paved, () => { paved = 1; return plans[0](); }],
      [!own.length, () => ride(big ? 'coaster' : rides[0])],
      [goal.kind === 'coaster' && !many('coaster'), () => ride('coaster')],
      [!many('lemonade'), () => shop('lemonade')],
      [s.litter.length > 4 + 18 * staff('cleaner') && staff('cleaner') < 1 + Math.floor(own.length / 4), () => hire('cleaner')],
      [s.attractions.some((a) => a.broken || a.wear > 0.6) && staff('mechanic') < 1 + Math.floor(own.length / 6), () => hire('mechanic')],
      [own.length < 2, () => ride(fresh[0] ?? rides[0])],
      [goal.kind === 'decor' && own.length > 1 && s.money! > 300 && !!staff('mechanic'), () => near(green, 1)],
      [goal.kind === 'rides' && own.length > 3 && many('popcorn') > 0 && many('toilets') > 0 && fresh.length > 0, () => ride(fresh[0]) ?? 'save'],
      [goal.kind === 'rides' && s.money! > 6000 && fresh.length > 0, () => ride(fresh.includes('coaster') && own.length > 1 ? 'coaster' : fresh[0])],
      [need('toilet') > 0.1 && many('toilets') < 1 + own.length / 4, () => shop('toilets')],
      [need('hunger') > 0.1 && many('popcorn') + many('ice_cream') < own.length, () => shop(many('popcorn') > many('ice_cream') && allowed(s, 'ice_cream') ? 'ice_cream' : 'popcorn')],
      [need('thirst') > 0.12 && many('lemonade') < own.length, () => shop('lemonade')],
      [goal.kind === 'sold' && shops < own.length * 2, () => shop(best)],
      [need('tired') > 0.1 && count('park_bench') < 10, () => near('park_bench', 1)],
      [v.length > 10 && count('park_bin') < shops * 1.5, () => near('park_bin', 1)],
      [pretty < s.attractions.length * 0.7 && s.money! > 600, () => near('topiary', 1)],
      ...fresh.map((t): [boolean, () => ParkCommand[] | null] => [true, () => ride(t)]),
      ...(['popcorn', 'ice_cream', 'balloons', 'toilets'] as const).map((t): [boolean, () => ParkCommand[] | null] => [!many(t), () => shop(t)]),
      [pretty < s.attractions.length * more, () => near(s.nextId % 2 ? 'topiary' : 'flower_bed', 1)],
      [!staff('entertainer') && own.length > 4, () => hire('entertainer')],
      [goal.kind !== 'rating' && long && own.length < 14, () => ride(goal.kind === 'coaster' && many('coaster') < 3 ? 'coaster' : line.type)],
      ...rides.map((t): [boolean, () => ParkCommand[] | null] => [goal.kind !== 'rating' && long && own.length < 14, () => ride(t)]),
    ];
    for (const [now, what] of list) if (now) { const c = what(); if (c === 'save') return null; if (c?.length) return c; }
    return null;
  };
  return () => {
    const t = s.tick / TICKS_PER_SECOND; if (!t || t % (goal.kind === 'decor' ? 10 : every)) return;
    const w = wish(), cost = w?.reduce((n, c) => n + p.cost(c), 0) ?? 0; if (w && s.money! >= cost + (cost > 500 ? 300 : 50)) for (const c of w) must(p, c);
  };
}
export const coasterPrice = (k: number): number => ATTRACTIONS.coaster.price + trackPrice(READY_TRACKS[k].track);
