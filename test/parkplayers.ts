import { must, rect, type Park } from './parkhelp.ts';
import { TICKS_PER_SECOND } from '../src/park/core/types.ts';
import type { AttractionType, ParkCommand, Rot, SceneryType, StaffRole } from '../src/park/core/types.ts';

const road = (x: number, z: number, w: number, d: number): ParkCommand => ({ type: 'buildPath', tiles: rect(x, z, w, d) });
const build = (what: AttractionType, x: number, z: number, rot: Rot): ParkCommand => ({ type: 'buildAttraction', what, x, z, rot });
const put = (what: SceneryType, x: number, z: number, rot: Rot = 0): ParkCommand => ({ type: 'placeScenery', what, x, z, rot });
const hire = (role: StaffRole): ParkCommand => ({ type: 'hire', role });
/** An avenue one tile wide from the gate, and a street across it for the shops. */
const RIDE: Partial<Record<AttractionType, ParkCommand[]>> = {
  carousel: [road(34, 26, 2, 18), build('carousel', 24, 28, 1)], teacups: [build('teacups', 36, 28, 3)], ferris_wheel: [road(34, 12, 2, 14), build('ferris_wheel', 28, 14, 1)], pirate_ship: [build('pirate_ship', 36, 12, 3)], bumper_cars: [road(10, 40, 14, 2), build('bumper_cars', 10, 30, 0)],
};
const SHOP: Partial<Record<AttractionType, ParkCommand[]>> = { lemonade: [road(24, 40, 22, 2), build('lemonade', 28, 42, 2)], popcorn: [build('popcorn', 24, 42, 2)], toilets: [build('toilets', 38, 42, 2)], ice_cream: [build('ice_cream', 44, 42, 2)] };
const BINS = [put('park_bin', 28, 39), put('park_bin', 40, 39), put('park_bin', 36, 27)], BENCHES = [put('park_bench', 37, 39), put('park_bench', 25, 39), put('park_bench', 41, 39)];
const FLOWERS = [put('flower_bed', 32, 26), put('flower_bed', 36, 42), put('flower_bed', 32, 44), put('park_tree', 32, 12), put('park_tree', 22, 42), put('flower_bed', 24, 26), put('topiary', 32, 42)];

/** Looks round every `every` seconds and does one thing: what is asked for most, else a new ride, else something pretty. Keeps a little money back. */
export function keeper(p: Park, every: number, tidy = true): () => void {
  const have = (t: AttractionType) => p.state.attractions.some((a) => a.type === t), staff = (r: StaffRole) => p.state.people.some((q) => q.role === r && q.activity !== 'leaving'), done = (c: ParkCommand[]) => c.every((q) => q.type !== 'placeScenery' || p.state.scenery.some((i) => i.x === q.x && i.z === q.z));
  const wish = (): ParkCommand[] | null => {
    const v = p.state.people.filter((q) => q.visitor), many = (k: 'hunger' | 'thirst' | 'toilet') => v.filter((q) => q.visitor![k] > 0.7).length, home = p.state.stats.happyLeft + p.state.stats.sadLeft;
    if (!have('carousel')) return RIDE.carousel!;
    if (!have('lemonade')) return SHOP.lemonade!;
    if (p.state.attractions.some((a) => a.broken) && !staff('mechanic')) return [hire('mechanic')];
    if (!have('teacups')) return RIDE.teacups!;
    if (!have('popcorn') && many('hunger') > 1) return SHOP.popcorn!;
    if (!have('toilets') && many('toilet') > 1) return SHOP.toilets!;
    if (tidy) {
      if (!staff('cleaner') && p.state.litter.length > 3) return [hire('cleaner')];
      if (!done(BINS) && v.length > 10) return BINS;
      if (!done(BENCHES) && v.some((q) => q.visitor!.tired > 0.7)) return BENCHES;
      if (!staff('mechanic') && p.state.attractions.some((a) => a.wear > 0.6)) return [hire('mechanic')];
      if (home > 10) { const f = FLOWERS.find((c) => !done([c])); if (f) return [f]; }
    }
    for (const t of ['ferris_wheel', 'pirate_ship', 'bumper_cars'] as const) if (!have(t)) return RIDE[t]!;
    if (!have('ice_cream')) return SHOP.ice_cream!;
    if (tidy && !staff('entertainer')) return [hire('entertainer')];
    return null;
  };
  return () => {
    const t = p.state.tick / TICKS_PER_SECOND; if (!t || t % every) return;
    const w = wish(), cost = w?.reduce((n, c) => n + p.cost(c), 0) ?? 0; if (w && p.state.money! >= cost + (cost > 500 ? 300 : 50)) for (const c of w) must(p, c);
  };
}
/** Two things and a drink, prices too high, nobody hired, never looks back. */
export function careless(p: Park): () => void {
  const list = [RIDE.carousel!, SHOP.lemonade!, RIDE.teacups!];
  return () => { if (list.length && p.state.tick && p.state.tick % 600 === 0) { for (const c of list.shift()!) must(p, c); for (const a of p.state.attractions) p.do({ type: 'setPrice', id: a.id, price: a.price + 2 }); } };
}
