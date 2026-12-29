/**
 * Fun park: shared contract between simulation (src/park/core), rendering (src/park/render, src/render/crowd.ts) and menus (src/park/ui).
 * Pure data, no Three.js, no DOM. The rules behind the fields are in docs/PARK.md.
 *
 * Same grid as the hospital: 1 cell = 1 world unit, cell (x, z) covers x..x+1, z..z+1, y = 0 is the ground.
 * Paths and attractions snap to TILES of 2 x 2 cells; scenery uses single cells. Rot in quarter turns: 0 faces +Z, 1 +X, 2 -Z, 3 -X.
 */
import type { Power, Resting } from '../../core/powers.ts';
import type { Clip, Door, Mood, Rect, Rot, Upset } from '../../core/types.ts';
export type { Clip, Door, Mood, Rect, Rot };
export { TILE, TICKS_PER_SECOND } from '../../core/types.ts';

export type RideType = 'carousel' | 'ferris_wheel' | 'teacups' | 'pirate_ship' | 'bumper_cars' | 'coaster' | 'drop_tower' | 'flume' | 'haunted' | 'park_train';
export type ShopType = 'popcorn' | 'ice_cream' | 'lemonade' | 'balloons' | 'toilets';
export type AttractionType = RideType | ShopType;
export type SceneryType = 'park_bench' | 'park_bin' | 'park_lamp' | 'flower_bed' | 'park_tree' | 'fountain' | 'topiary' | 'flag_pole' | 'rainbow' | 'rocket' | 'color_fountain' | 'gold_duck';
export type StaffRole = 'cleaner' | 'mechanic' | 'entertainer';

/** Four ordinary, cheerful visitors (tints vary by id) and three kinds of staff; the mechanic is the hospital's handyman. */
export type ParkLook = 'visitor_boy' | 'visitor_girl' | 'visitor_dad' | 'visitor_grandma' | 'cleaner' | 'handyman' | 'mascot';
export type ParkThought = 'heart' | 'star' | 'question' | 'clock' | 'sleep' | 'wrench' | 'toilet'
  | 'hungry' | 'thirsty' | 'dizzy' | 'expensive' | 'litter' | 'balloon' | 'broom' | 'home' | 'scared' | 'bored'
  | RideType;
/** What a visitor carries, drawn in the hand or above it */
export type Carry = 'popcorn' | 'ice_cream' | 'lemonade' | 'balloon';
export type ParkActivity = 'arriving' | 'walking' | 'queueing' | 'boarding' | 'riding' | 'buying' | 'eating' | 'sitting' | 'dizzy' | 'toilet' | 'leaving'
  | 'idle' | 'sweeping' | 'repairing' | 'entertaining' | /** a parade or fireworks */ 'watching';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Weather = 'sun' | 'rain' | 'heat' | 'snow';
/** trip = a school comes, birthday = a small party that wants treats, star = somebody famous who wants the best rides, ducks = to be caught by hand */
export type HappeningKind = 'trip' | 'birthday' | 'star' | 'ducks';
export interface ParkHappening { kind: HappeningKind; /** tick when it is over */ until: number; need: number; done: number; /** euros */ reward: number; /** guests still to come through the gate */ more: number; ducks?: { id: number; x: number; z: number }[] }
export type PartyKind = 'parade' | 'fireworks';
export interface ParkParty { what: PartyKind; since: number; until: number; /** parade: x, z, x, z ... */ route?: number[] }

/** What spoils a visit. shut = closed while they stood in line, full = every line was full, nothing = no ride to their taste */
export type ParkWhy = 'dear' | 'nothing' | 'full' | 'wait' | 'broken' | 'shut' | 'hungry' | 'thirsty' | 'toilet' | 'tired' | 'dizzy' | 'litter';
export type ParkUpset = Upset<ParkWhy, AttractionType>;

export interface Visitor {
  /** euros left */ money: number;
  /** 0 = none .. 1 = urgent */ hunger: number; thirst: number; toilet: number; tired: number; nausea: number;
  /** 0..1, the mood of the visit */ happiness: number;
  /** strongest intensity and nausea (0..10) this visitor likes */ maxIntensity: number; maxNausea: number;
  carry: Carry | null; /** rides taken */ rides: number; spent: number;
  /** what cost them happiness; old troubles fade */ upset?: ParkUpset[];
}
export interface ParkPerson {
  id: number; kind: 'visitor' | 'staff'; role: StaffRole | null; look: ParkLook;
  /** position and heading now and one tick ago; the renderer interpolates. yaw in radians, 0 = +Z */
  x: number; y: number; z: number; yaw: number; px: number; py: number; pz: number; pyaw: number;
  clip: Clip; mood: Mood; thought: ParkThought | null; activity: ParkActivity;
  /** attraction being used, queued for, or repaired */ attractionId: number | null;
  /** seat while riding: the renderer places the rider with seatPose() of motion.ts, finer than 10 Hz */ seat: number | null;
  visitor: Visitor | null;
  /** came for a happening */ guest?: HappeningKind;
}

export interface Attraction {
  id: number; type: AttractionType; /** min cell of the rotated footprint */ x: number; z: number; rot: Rot;
  open: boolean; /** euros per ride or thing */ price: number;
  /** first in line first */ queue: number[];
  /** visitors on it now; index = seat, null = free. Shops: whoever is being served */ seats: (number | null)[];
  /** loading = people get on, running = moving, unloading. Shops stay on 'loading' */ phase: 'loading' | 'running' | 'unloading'; /** ticks in this phase */ since: number;
  /** coasters only: the pieces after the station, one letter each (coaster.ts). May be unfinished: then nobody rides */ track?: string;
  /** 0 = like new .. 1 = breaks down (rides only) */ wear: number; broken: boolean;
  /** totals for the card */ served: number; earned: number;
}
export interface Scenery { id: number; type: SceneryType; x: number; z: number; rot: Rot; /** bins: 0..1 */ full: number }
/** Something on a path that a cleaner takes away. puddle = somebody was dizzy (green, with little stars) */
export interface Litter { id: number; kind: 'wrapper' | 'cup' | 'puddle'; x: number; z: number }

export interface ParkMap { w: number; d: number; /** the park itself, tile aligned; fence round it */ area: Rect; /** gate in the fence */ gate: Door }
export interface ParkState {
  kind: 'park'; version: 1; tick: number; seed: number; nextId: number; map: ParkMap;
  /** per TILE of the map (w/2 * d/2, row by row): 1 = path */ paths: number[];
  attractions: Attraction[]; scenery: Scenery[]; litter: Litter[]; people: ParkPerson[];
  /** 0..100: happiness, cleanliness, variety; brings visitors */ rating: number;
  /** whole euros; null = all free (tests) */ money: number | null;
  stats: { arrived: number; happyLeft: number; sadLeft: number; rides: number; /** most visitors at one time */ peak: number; /** things sold at the stands */ sold?: number; /** rides on coasters */ coaster?: number; /** happenings that went well */ handled?: number };
  level: { id: number; since: number; result: 'playing' | 'won' | 'lost'; stars: 0 | 1 | 2 | 3; /** endless game only: the round being played, from 1 */ round?: number; /** endless game only: totals when this round began */ base?: { happy: number; turns: number; sold: number; coaster: number }; /** endless game only: was played without stress for a while */ eased?: true } | null;
  calm: boolean;
  /** goes up whenever paths, attractions or scenery change */ layoutRev: number;
  /** rides the player asked to have repaired, first first */ repairs?: number[];
  /** powers that have been used */ resting?: Resting;
  /** days.ts. next = tick of the next happening, count = how many there were, rest = tick from which the next party may begin */
  fun?: { next: number; count: number; now: ParkHappening | null; party?: ParkParty; rest?: number };
  /** engine only */ rng?: number;
}

export type ParkCommand =
  /** min tile corner in cells; tiles that are path already are skipped and cost nothing. All or nothing */
  | { type: 'buildPath'; tiles: [number, number][] }
  | { type: 'removePath'; tiles: [number, number][] }
  | { type: 'buildAttraction'; what: AttractionType; x: number; z: number; rot: Rot; /** coasters */ track?: string }
  /** the whole track of a coaster, finished or not. New pieces cost, pieces that go give half back; riders get off */
  | { type: 'setTrack'; id: number; track: string }
  /** to another place, free of charge: it keeps its price, takings, wear and rails. Whoever is on it or in its line gets off */
  | { type: 'moveAttraction'; id: number; x: number; z: number; rot: Rot }
  | { type: 'removeAttraction'; id: number }
  | { type: 'placeScenery'; what: SceneryType; x: number; z: number; rot: Rot }
  | { type: 'moveScenery'; id: number; x: number; z: number; rot: Rot }
  | { type: 'removeScenery'; id: number }
  | { type: 'setOpen'; id: number; open: boolean }
  | { type: 'setPrice'; id: number; price: number }
  | { type: 'hire'; role: StaffRole }
  | { type: 'fire'; id: number }
  /** picked up by hand and put down */
  | { type: 'dropStaff'; id: number; x: number; z: number }
  | { type: 'repair'; id: number }
  | { type: 'setCalm'; on: boolean }
  /** see src/core/powers.ts */
  | { type: 'power'; what: Power }
  | { type: 'party'; what: PartyKind }
  | { type: 'catchDuck'; id: number }
  /** buys land: the park grows by one strip on that side (see grown() in paths.ts). For good: undo does not bring the money back */
  | { type: 'expand'; side: GrowSide };
/** beside, or in front: there the gate moves along and the street becomes part of the park */
export type GrowSide = 'e' | 's';

/** noPath = its entrance touches no path that leads to the gate (allowed when building: it only stays closed; see reachable()) */
export type ParkProblem = 'outside' | 'overlapsAttraction' | 'overlapsPath' | 'overlapsScenery' | 'overlapsPerson' | 'gateBlocked' | 'badTrack' | 'notFound' | 'noMoney' | 'notNow' | 'full';
export type ParkCheck = { ok: true } | { ok: false; problem: ParkProblem; /** offending cells */ cells?: [number, number][] };
export type ParkEvent =
  | { type: 'arrived' | 'leftHappy' | 'leftSad' | 'hired' | 'dizzy'; personId: number }
  | { type: 'rideStart' | 'rideEnd'; id: number }
  | { type: 'built' | 'removed'; id: number }
  | { type: 'paid'; personId: number; id: number; amount: number }
  | { type: 'wages' | 'help'; amount: number }
  | { type: 'smoking' | 'broke' | 'repaired'; id: number }
  | { type: 'levelWon' | 'levelLost' }
  /** endless game: a new round begins, with a gift for the one just done */
  | { type: 'round'; round: number; amount: number }
  | { type: 'power'; what: Power; /** euros */ amount: number }
  | { type: 'happening'; what: 'started' | 'won' | 'lost'; kind: HappeningKind; amount: number }
  | { type: 'duck'; x: number; z: number; amount: number }
  | { type: 'party'; what: PartyKind };

export interface ParkApi {
  readonly state: ParkState;
  /** one step of 1 / TICKS_PER_SECOND s */ tick(): void;
  /** above 0 = costs, below 0 = gives back */ cost(c: ParkCommand): number;
  /** dry run, cheap enough for every pointer move */ check(c: ParkCommand): ParkCheck;
  do(c: ParkCommand): ParkCheck;
  /** is its entrance joined to the gate by paths? */ reachable(id: number): boolean;
  /** letters that bring the track of coaster `id` back into its station, or null: no way */ wayHome(id: number, track: string): string | null;
  undo(): boolean; redo(): boolean; readonly canUndo: boolean; readonly canRedo: boolean;
  drainEvents(): ParkEvent[];
  save(): string;
}
