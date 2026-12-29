import type { AttractionType, ParkThought, Rot, SceneryType, StaffRole } from './types.ts';
import { COASTER_SEATS, isReady, layoutOf } from './coaster.ts';

/** whoever goes home less happy than this counts as sad */
export const SAD_LEAVE = 0.45;

export interface AttractionDef {
  name: string; kind: 'ride' | 'shop'; /** euros */ price: number; /** suggested price of a ticket or thing */ ticket: number;
  /** footprint in cells at rot 0, front = +Z; always whole tiles */ w: number; d: number;
  /** people on it at once */ seats: number;
  /** rides: seconds in motion. shops: seconds to serve one */ time: number;
  /** 0..10; shops 0 */ excitement: number; intensity: number; nausea: number;
  /** in the frame of the footprint centre, just outside the front edge: where the queue ends and where people come out. Always the middle of a tile, so that one tile of path in front is enough */
  entry: [number, number]; exit: [number, number];
  /** what a shop is good for */ need: 'hunger' | 'thirst' | 'toilet' | 'fun' | null;
}
export const ATTRACTIONS: Record<AttractionType, AttractionDef> = {
  carousel: { name: 'Καρουζέλ', kind: 'ride', price: 2500, ticket: 12, w: 10, d: 10, seats: 12, time: 24, excitement: 3, intensity: 1, nausea: 2, entry: [-2, 5.5], exit: [2, 5.5], need: null },
  ferris_wheel: { name: 'Ρόδα', kind: 'ride', price: 4500, ticket: 18, w: 12, d: 6, seats: 16, time: 40, excitement: 5, intensity: 2, nausea: 1, entry: [-3, 3.5], exit: [3, 3.5], need: null },
  teacups: { name: 'Φλιτζανάκια', kind: 'ride', price: 3000, ticket: 14, w: 10, d: 10, seats: 12, time: 20, excitement: 4, intensity: 4, nausea: 7, entry: [-2, 5.5], exit: [2, 5.5], need: null },
  pirate_ship: { name: 'Πειρατικό', kind: 'ride', price: 5000, ticket: 22, w: 14, d: 6, seats: 16, time: 24, excitement: 7, intensity: 7, nausea: 5, entry: [-2, 3.5], exit: [2, 3.5], need: null },
  bumper_cars: { name: 'Συγκρουόμενα', kind: 'ride', price: 4000, ticket: 18, w: 14, d: 10, seats: 8, time: 30, excitement: 6, intensity: 5, nausea: 2, entry: [-2, 5.5], exit: [2, 5.5], need: null },
  // time, feelings and ticket of a finished coaster come from its track: statsOf()
  coaster: { name: 'Τρενάκι', kind: 'ride', price: 3000, ticket: 20, w: 10, d: 4, seats: COASTER_SEATS, time: 24, excitement: 8, intensity: 7, nausea: 5, entry: [-2, 2.5], exit: [2, 2.5], need: null },
  drop_tower: { name: 'Πύργος πτώσης', kind: 'ride', price: 5500, ticket: 24, w: 6, d: 6, seats: 12, time: 24, excitement: 8, intensity: 8, nausea: 4, entry: [-2, 3.5], exit: [2, 3.5], need: null },
  flume: { name: 'Νεροτσουλήθρα', kind: 'ride', price: 6000, ticket: 22, w: 14, d: 10, seats: 12, time: 34, excitement: 7, intensity: 5, nausea: 3, entry: [-2, 5.5], exit: [2, 5.5], need: null },
  haunted: { name: 'Σπίτι του τρόμου', kind: 'ride', price: 4500, ticket: 18, w: 12, d: 10, seats: 8, time: 30, excitement: 6, intensity: 6, nausea: 1, entry: [-3, 5.5], exit: [3, 5.5], need: null },
  park_train: { name: 'Τρενάκι περιπάτου', kind: 'ride', price: 3500, ticket: 14, w: 16, d: 12, seats: 12, time: 36, excitement: 4, intensity: 1, nausea: 1, entry: [-3, 6.5], exit: [3, 6.5], need: null },
  popcorn: { name: 'Ποπ κορν', kind: 'shop', price: 700, ticket: 8, w: 4, d: 4, seats: 1, time: 3, excitement: 0, intensity: 0, nausea: 0, entry: [-1, 2.5], exit: [-1, 2.5], need: 'hunger' },
  ice_cream: { name: 'Παγωτά', kind: 'shop', price: 800, ticket: 8, w: 4, d: 4, seats: 1, time: 3, excitement: 0, intensity: 0, nausea: 0, entry: [-1, 2.5], exit: [-1, 2.5], need: 'hunger' },
  lemonade: { name: 'Λεμονάδες', kind: 'shop', price: 700, ticket: 6, w: 4, d: 4, seats: 1, time: 3, excitement: 0, intensity: 0, nausea: 0, entry: [-1, 2.5], exit: [-1, 2.5], need: 'thirst' },
  balloons: { name: 'Μπαλόνια', kind: 'shop', price: 600, ticket: 10, w: 4, d: 4, seats: 1, time: 3, excitement: 0, intensity: 0, nausea: 0, entry: [-1, 2.5], exit: [-1, 2.5], need: 'fun' },
  toilets: { name: 'Τουαλέτες', kind: 'shop', price: 600, ticket: 0, w: 6, d: 4, seats: 3, time: 5, excitement: 0, intensity: 0, nausea: 0, entry: [0, 2.5], exit: [0, 2.5], need: 'toilet' },
};
export interface SceneryDef { name: string; price: number; w: number; d: number; /** may stand on a path (at its edge) */ onPath: boolean; /** makes people near it happier, 0..1 */ beauty: number; /** sitting places, in the item's frame, facing +Z */ sit: [number, number][] }
export const SCENERY: Record<SceneryType, SceneryDef> = {
  park_bench: { name: 'Παγκάκι', price: 60, w: 3, d: 1, onPath: true, beauty: 0.1, sit: [[-0.65, 0.35], [0.65, 0.35]] },
  park_bin: { name: 'Κάδος', price: 30, w: 1, d: 1, onPath: true, beauty: 0, sit: [] },
  park_lamp: { name: 'Φανάρι', price: 50, w: 1, d: 1, onPath: true, beauty: 0.2, sit: [] },
  flower_bed: { name: 'Παρτέρι', price: 60, w: 2, d: 2, onPath: false, beauty: 0.5, sit: [] },
  park_tree: { name: 'Δέντρο', price: 80, w: 2, d: 2, onPath: false, beauty: 0.4, sit: [] },
  fountain: { name: 'Σιντριβάνι', price: 600, w: 6, d: 6, onPath: false, beauty: 1, sit: [] },
  topiary: { name: 'Θάμνος ελεφαντάκι', price: 150, w: 2, d: 2, onPath: false, beauty: 0.8, sit: [] },
  flag_pole: { name: 'Σημαία', price: 70, w: 1, d: 1, onPath: false, beauty: 0.3, sit: [] },
  // opened with points (src/prizes.ts), models from src/render/prize-models.ts
  rainbow: { name: 'Ουράνιο τόξο', price: 300, w: 8, d: 2, onPath: false, beauty: 0.9, sit: [] },
  rocket: { name: 'Πύραυλος', price: 400, w: 4, d: 4, onPath: false, beauty: 0.9, sit: [] },
  color_fountain: { name: 'Σιντριβάνι με χρώματα', price: 900, w: 6, d: 6, onPath: false, beauty: 1, sit: [] },
  gold_duck: { name: 'Χρυσό παπάκι', price: 1000, w: 4, d: 4, onPath: false, beauty: 1, sit: [] },
};
export const STAFF: Record<StaffRole, { name: string; price: number; /** per minute */ wage: number }> = {
  cleaner: { name: 'Καθαριστής', price: 150, wage: 45 }, mechanic: { name: 'Μηχανικός', price: 200, wage: 60 }, entertainer: { name: 'Διασκεδαστής', price: 200, wage: 55 },
};
/** What a ride is like: for a coaster it depends on the track, for all others on its kind. */
export function statsOf(a: { type: AttractionType; track?: string }): AttractionDef {
  const def = ATTRACTIONS[a.type]; if (a.type !== 'coaster' || !a.track) return def;
  let s = tracked.get(a.track);
  if (!s) { const { ride, feel } = layoutOf(a.track); s = isReady(a.track) ? { ...def, time: ride.time, excitement: feel.excitement, intensity: feel.intensity, nausea: feel.nausea, ticket: feel.ticket } : def; if (tracked.size > 300) tracked.clear(); tracked.set(a.track, s); }
  return s;
}
const tracked = new Map<string, AttractionDef>();
/** Nothing left to build on it? (only a coaster can be unfinished, or built so that the train gets stuck) */
export const complete = (a: { type: AttractionType; track?: string }): boolean => a.type !== 'coaster' || isReady(a.track);
/** height of scenery, for tracks that pass above it */
export const TALL: Record<SceneryType, number> = { park_bench: 1, park_bin: 1, park_lamp: 3.6, flower_bed: 0.8, park_tree: 4, fountain: 4.2, topiary: 2.2, flag_pole: 5, rainbow: 4.4, rocket: 5.6, color_fountain: 4.2, gold_duck: 3.6 };
/** Buying land: one strip of so many cells at a time, up to this size of the park. Price per new cell. */
export const GROW = { step: 8, maxW: 72, maxD: 58, price: 10 };
/** per tile */ export const PATH_PRICE = 20;
export const START_MONEY = 14000;
export const isRide = (t: AttractionType): boolean => ATTRACTIONS[t].kind === 'ride';
export const THOUGHT_OF: Partial<Record<AttractionType, ParkThought>> = { popcorn: 'hungry', ice_cream: 'hungry', lemonade: 'thirsty', balloons: 'balloon', toilets: 'toilet' };
export const footprint = (w: number, d: number, rot: number): [number, number] => (rot % 2 ? [d, w] : [w, d]);
/** A point of the item's own frame in the world. */
export function place(def: { w: number; d: number }, at: { x: number; z: number; rot: Rot }, px: number, pz: number): [number, number] {
  const [w, d] = footprint(def.w, def.d, at.rot), c = [1, 0, -1, 0][at.rot], s = [0, 1, 0, -1][at.rot];
  return [at.x + w / 2 + px * c + pz * s, at.z + d / 2 - px * s + pz * c];
}
