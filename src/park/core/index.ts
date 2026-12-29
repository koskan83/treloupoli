import type { AttractionType, ParkApi, ParkCommand, Rot, SceneryType } from './types.ts';
import * as park from './park.ts';

export { FREE_ARRIVALS, PARK_LEVELS, parkLevelNo, parkLevelOf, parkMap, parkProgress, type ParkGoal, type ParkLevel } from './levels.ts';
export { fixedTiles } from './paths.ts';
export { lively, paradeAt, partyWait, seasonOf, weatherOf } from './days.ts';
/** Without `money` and `level` everything is free. A level brings its own money and goals. */
export function createPark(opts?: { seed?: number; level?: number; money?: number; calm?: boolean }): ParkApi { return park.createPark(opts); }
/** Throws an Error with a message fit for the player if the data is broken or from another version. */
export function loadPark(json: string): ParkApi { return park.Park.load(json); }
/** Puts `n` visitors on the paths at once, for demo and test pages. */
export function fillPark(p: ParkApi, n: number): void { (p as park.Park).fill(n); }

/** Two streets, all five rides, all shops, scenery and staff. Needs an empty park and about 40000 euros (or money null). */
export function demoPark(p: ParkApi): void {
  const go = (c: ParkCommand) => { const k = p.do(c); if (!k.ok) throw new Error(`demoPark: ${JSON.stringify(c)}: ${k.problem}`); };
  const tiles = (x0: number, z0: number, x1: number, z1: number) => { const out: [number, number][] = []; for (let z = z0; z < z1; z += 2) for (let x = x0; x < x1; x += 2) out.push([x, z]); go({ type: 'buildPath', tiles: out }); };
  const ride = (what: AttractionType, x: number, z: number, rot: Rot = 0) => go({ type: 'buildAttraction', what, x, z, rot });
  const put = (what: SceneryType, x: number, z: number, rot: Rot = 0) => go({ type: 'placeScenery', what, x, z, rot });
  tiles(34, 22, 38, 46); tiles(8, 38, 60, 42); tiles(8, 22, 60, 26); tiles(8, 26, 10, 38); tiles(58, 26, 60, 38);
  ride('carousel', 10, 12); ride('ferris_wheel', 22, 16); ride('pirate_ship', 40, 16); ride('teacups', 10, 28); ride('bumper_cars', 42, 28);
  ride('popcorn', 22, 42, 2); ride('lemonade', 28, 42, 2); ride('ice_cream', 40, 42, 2); ride('balloons', 46, 42, 2); ride('toilets', 52, 42, 2);
  put('fountain', 24, 29);
  for (const x of [11, 15, 28, 39, 46]) put('park_bench', x, 26, 2);
  for (const x of [23, 28]) put('park_bench', x, 37);
  for (const [x, z] of [[14, 26], [27, 26], [50, 26], [22, 37], [27, 37], [27, 42], [38, 42], [45, 42], [20, 42]]) put('park_bin', x, z);
  for (const [x, z] of [[33, 27], [38, 27], [33, 36], [38, 36], [18, 26], [43, 26], [10, 42], [58, 42], [7, 22], [60, 22]]) put('park_lamp', x, z);
  for (const [x, z] of [[21, 33], [31, 33], [21, 28], [31, 28], [39, 30], [39, 33], [12, 42], [16, 42], [56, 26]]) put('flower_bed', x, z);
  for (const [x, z] of [[6, 6], [12, 7], [18, 8], [24, 8], [30, 10], [36, 9], [44, 9], [52, 8], [58, 10], [56, 16], [6, 28], [6, 34], [60, 30], [60, 36], [8, 45], [14, 45], [35, 18], [20, 18]]) put('park_tree', x, z);
  put('topiary', 32, 43); put('topiary', 38, 44); put('topiary', 31, 30); put('topiary', 56, 34);
  put('flag_pole', 33, 45); put('flag_pole', 36, 47);
  for (const role of ['cleaner', 'cleaner', 'mechanic', 'entertainer'] as const) go({ type: 'hire', role });
}
