/**
 * Shared contract between simulation (src/core), rendering (src/render) and building tools (src/build).
 * Pure data, no Three.js. Phase 3; the rules behind the fields are in docs/ENGINE.md.
 *
 * Grid: 1 cell = 1 world unit. Cell (x, z) covers world x..x+1, z..z+1; y = 0 is the floor.
 * Rooms snap to TILES of 2 x 2 cells. Items and walking use single cells.
 * Rot is in quarter turns: 0 faces +Z, 1 faces +X, 2 faces -Z, 3 faces -X.
 */
import type { Power, Resting } from './powers.ts';
export const TILE = 2;
export const TICKS_PER_SECOND = 10;

export type Rot = 0 | 1 | 2 | 3;
export type Side = 'n' | 'e' | 's' | 'w'; // n = -Z, s = +Z, e = +X, w = -X
/** In cells. Always aligned to TILE for rooms. */
export interface Rect { x: number; z: number; w: number; d: number }
/** A door sits in a wall of its room and is one tile (2 cells) wide. `at` = first cell along that wall, in map cells (x for n/s, z for e/w), tile aligned. */
export interface Door { side: Side; at: number }

/** Every patient: reception desk -> gp (diagnosis) -> the room that treats the illness. */
export type RoomType = 'gp' | 'deflation' | 'pharmacy'
  | 'scanner' | 'salon' | 'wash' | 'thaw' | 'workshop'      // patients
  | 'toilet' | 'staffroom' | 'training' | 'research';     // support
export type StaffRole = 'doctor' | 'nurse' | 'receptionist' | 'handyman';
export type ItemType =
  | 'desk_set' | 'chair_patient' | 'deflator' | 'deflator_pad' | 'pharmacy_counter'            // required somewhere
  | 'exam_bed' | 'cabinet' | 'sink' | 'screen_fold' | 'scale_height' | 'skeleton_model' | 'plant_small' | 'trash_bin' | 'rug_round'
  | 'reception_desk' | 'bench' | 'water_cooler' | 'plant_big' | 'gumball' | 'aquarium' | 'rainbow' | 'gold_duck'                                // corridor
  | 'scanner' | 'fork_machine' | 'color_washer' | 'giant_dryer' | 'robot_bench' | 'idea_machine'  // machines, phase 3
  | 'toilet_stall' | 'sofa' | 'coffee_corner' | 'blackboard' | 'school_desk';

export interface Item { id: number; type: ItemType; /** min cell of the rotated footprint */ x: number; z: number; rot: Rot; /** null = corridor */ roomId: number | null }
export interface Room { id: number; type: RoomType; rect: Rect; door: Door; /** people waiting, first in line first */ queue: number[]; patientId: number | null; staffId: number | null;
  /** support rooms: everybody using it now (toilet, staff room, training) */ users: number[];
  /** rooms with a machine: 0 = like new .. 1 = breaks down; others stay at 0 */ wear: number;
  /** closed until a handyman has repaired it */ broken: boolean }

/** The look of a patient is the illness. */
export type Illness = 'patient_balloon' | 'patient_spaghetti' | 'patient_rainbow'
  | 'patient_ice' | 'patient_robot' | 'patient_flower' | 'patient_bunny' | 'patient_spots' | 'patient_nose' | 'patient_magnet' | 'patient_cloud' | 'patient_jam';
export type Look = StaffRole | 'vip' | Illness;
export type Clip = 'Idle' | 'Walking_A' | 'Sit_Chair_Idle' | 'Interact' | 'Use_Item' | 'Cheer' | 'Hit_A';
export type Mood = 'happy' | 'neutral' | 'sad';
export type Thought = 'heart' | 'spaghetti' | 'pin' | 'rainbow' | 'pill' | 'star' | 'clock' | 'question'
  | 'ice' | 'bolt' | 'flower' | 'carrot' | 'spots' | 'nose' | 'magnet' | 'cloud' | 'jam' | 'scan' | 'toilet' | 'sleep' | 'wrench' | 'book' | 'idea';
export type Activity = 'arriving' | 'walking' | 'queueing' | 'sitting' | 'treated' | 'working' | 'idle' | 'leaving' | 'resting' | 'learning' | 'repairing' | 'toilet' | 'visiting';

/** What makes somebody cross. smoke = a machine about to break (only the vip minds) */
export type Why = 'noDesk' | 'noRoom' | 'noStaff' | 'broken' | 'smoke' | 'queue' | 'noSeat' | 'noToilet' | 'toiletFull';
/** One reason, where it was, and how much of the bad mood comes from it */
export interface Upset<W = Why, P = RoomType | 'desk'> { why: W; at: P | null; much: number }

export interface Person {
  id: number; kind: 'patient' | 'staff' | 'vip'; role: StaffRole | null; look: Look;
  /** World position and heading now, and one tick ago; the renderer interpolates between them. yaw in radians, 0 = +Z. */
  x: number; y: number; z: number; yaw: number;
  px: number; py: number; pz: number; pyaw: number;
  clip: Clip; mood: Mood; thought: Thought | null; activity: Activity;
  /** Room being used, queued for or worked in */
  roomId: number | null; /** reception desk being used, queued for or worked at */ deskId: number | null;
  /** patients only: where they are in their visit */ stage: 'register' | 'diagnose' | 'scan' | 'treat' | 'done' | null; /** 0..1 */ patience: number;
  /** staff: stars; 1 for everybody else */ skill: 1 | 2 | 3; /** staff: progress to the next star, 0..1 */ learned: number;
  /** staff: 1 = fresh, 0 = exhausted; others 1 */ energy: number;
  /** patient of the emergency or epidemic going on */ urgent: boolean;
  /** patients only: was in a machine that broke, sooty and laughing until cured */ sooty?: boolean;
  /** patients: what cost them patience since the last step of the visit; vip: what was not nice */ upset?: Upset[];
}

/** A reception desk at work; one entry per item of type reception_desk. */
export interface Desk { itemId: number; queue: number[]; patientId: number | null; staffId: number | null }

export type HappeningKind = 'emergency' | 'epidemic' | 'vip';
/** Something special. offered = waits for the player's answer (emergency); running = going on. */
export interface Happening { kind: HappeningKind; phase: 'offered' | 'running'; illness: Illness | null; /** people to be cured, and cured so far; vip: rooms to see, and seen */ need: number; done: number; /** tick when it ends (an offer: when it lapses) */ until: number; reward: number }

export interface GameMap { w: number; d: number; /** hospital interior, tile aligned; everything in it that is no room is corridor */ building: Rect; /** opening in the building's outer wall */ entrance: Door }

export interface GameState {
  version: 2; tick: number; seed: number; nextId: number; map: GameMap;
  rooms: Room[]; items: Item[]; people: Person[];
  desks: Desk[];
  /** 0..100. Cured people raise it, angry ones lower it; more people come to a well-known hospital */
  reputation: number;
  /** null = free play */
  level: { id: number; /** tick of the start */ since: number; result: 'playing' | 'won' | 'lost'; /** 0 until won */ stars: 0 | 1 | 2 | 3; /** endless game only: the round being played, from 1 */ round?: number; /** endless game only: totals when this round began */ base?: { cured: number; handled: number; byIllness: Partial<Record<Illness, number>> }; /** endless game only: was played without stress for a while */ eased?: true } | null;
  /** rooms that can be built now */ unlocked: RoomType[];
  /** progress 0..1 to `current`; null = nothing chosen or nothing left */ research: { current: RoomType | null; progress: number };
  happening: Happening | null;
  /** rooms the player asked to have repaired, first first */ repairs?: number[];
  /** powers that have been used */ resting?: Resting;
  /** no wear, no happenings, nobody loses patience, no level can be lost */ calm: boolean;
  /** goes up whenever rooms, doors or items change: the renderer rebuilds when it differs */
  layoutRev: number;
  stats: { arrived: number; cured: number; leftAngry: number; /** cured per illness */ byIllness: Partial<Record<Illness, number>>; /** happenings that went well */ handled?: number };
  /** whole euros, never below 0; null = everything is free (tests, test pages) */
  money: number | null;
  /** patients per minute; 0 = nobody comes */
  arrivalRate: number;
  /** state of the simulation's own random generator (engine only) */
  rng?: number;
}

export interface NewItem { type: ItemType; x: number; z: number; rot: Rot }
export type Command =
  | { type: 'buildRoom'; room: RoomType; rect: Rect; door: Door; items: NewItem[] }  // all or nothing
  /** other walls, door and furniture for a room that stands: staff, queue and wear stay. `items` = all that is in it afterwards; what matches keeps its id. Only the difference is paid */
  | { type: 'resizeRoom'; id: number; rect: Rect; door: Door; items: NewItem[] }
  | { type: 'removeRoom'; id: number }
  | { type: 'placeItem'; item: NewItem; roomId: number | null }
  | { type: 'moveItem'; id: number; x: number; z: number; rot: Rot }
  | { type: 'removeItem'; id: number }
  | { type: 'hire'; role: StaffRole }
  | { type: 'fire'; id: number }
  | { type: 'setArrivalRate'; perMinute: number }
  /** picked up by hand and put down at a point; inside a room = sendStaff there */
  | { type: 'dropStaff'; id: number; x: number; z: number }
  /** works there from now on, rests (staffroom), learns (training) or repairs (handyman) */
  | { type: 'sendStaff'; id: number; roomId: number }
  /** new place in the queue of a room or desk, 0 = first */
  | { type: 'moveInQueue'; stationId: number; personId: number; to: number }
  | { type: 'research'; room: RoomType }
  | { type: 'repair'; roomId: number }
  | { type: 'answer'; accept: boolean }
  | { type: 'setCalm'; on: boolean }
  /** see powers.ts */
  | { type: 'power'; what: Power }
  /** buys land: the building grows by one strip on that side (see grown() in layout.ts). For good: undo does not bring the money back */
  | { type: 'expand'; side: GrowSide };
/** Away from the origin only, so nothing that stands already has to move. */
export type GrowSide = 'e' | 's';

export type Problem =
  | 'tooSmall' | 'outside' | 'overlapsRoom' | 'overlapsItem' | 'overlapsPerson' | 'doorBlocked' | 'doorInvalid'
  | 'blocksPath' | 'missingItem' | 'wrongPlace' | 'accessBlocked' | 'notFound' | 'noMoney'
  | 'locked' | 'wrongRole' | 'full' | 'notNow';
export type Check = { ok: true } | { ok: false; problem: Problem; /** offending cells, for red highlighting */ cells?: [number, number][]; item?: ItemType };

export type SimEvent =
  | { type: 'arrived' | 'cured' | 'leftAngry' | 'hired'; personId: number }
  | { type: 'treatmentStart' | 'treatmentEnd'; roomId: number; personId: number }
  | { type: 'roomBuilt' | 'roomRemoved'; roomId: number }
  /** paid = a room's fee, at the end of a visit to it; wages = once a minute; help = a gift, so that nobody gets stuck without money */
  | { type: 'paid'; personId: number; amount: number }
  | { type: 'wages' | 'help'; amount: number }
  | { type: 'registered' | 'diagnosed'; personId: number }
  | { type: 'levelWon' | 'levelLost' }
  /** endless game: a new round begins, with a gift for the one just done */
  | { type: 'round'; round: number; amount: number }
  | { type: 'power'; what: Power; /** euros */ amount: number }
  /** smoking = wear passed 0.75; broke = bang, soot, closed */
  | { type: 'smoking' | 'broke' | 'repaired'; roomId: number }
  | { type: 'researched'; room: RoomType }
  | { type: 'trained' | 'tired'; personId: number }
  | { type: 'happening'; what: 'offered' | 'started' | 'won' | 'lost'; kind: HappeningKind; amount: number };

export interface SimApi {
  readonly state: GameState;
  /** advances exactly one fixed step of 1 / TICKS_PER_SECOND s */
  tick(): void;
  /** what a command takes from the money (above 0) or gives back (below 0) */
  cost(c: Command): number;
  /** dry run, cheap enough to call on every pointer move */
  check(c: Command): Check;
  /** room rectangle on its own, before door and items are chosen; `id` = the standing room that would get it */
  checkRect(room: RoomType, rect: Rect, id?: number): Check;
  /** item inside a room still being planned; `placed` = items already planned */
  checkPlanItem(room: RoomType, rect: Rect, door: Door, placed: NewItem[], item: NewItem): Check;
  /** a valid ready-made furnishing for a planned room, or null */
  autoFurnish(room: RoomType, rect: Rect, door: Door): NewItem[] | null;
  do(c: Command): Check;
  /** undoes / redoes the last building command (not hiring or time) */
  undo(): boolean; redo(): boolean; readonly canUndo: boolean; readonly canRedo: boolean;
  /** events since the last call */
  drainEvents(): SimEvent[];
  save(): string;
}
