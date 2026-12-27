import type { Illness, ItemType, Look, Rect, RoomType, StaffRole, Thought, Upset } from './types.ts';
import { ITEMS } from './items.ts';

export { ITEMS };
export type { ItemDef, Part, Spot } from './items.ts';

export interface RoomDef { name: string; /** diagnose = everybody comes here first; scan = some need it after the gp; treat = cures `cures`; support = no patient pays here */ stage: 'diagnose' | 'scan' | 'treat' | 'support'; /** minimum size in cells, either orientation */ min: [number, number]; /** null = nobody works here */ staff: StaffRole | null; required: ItemType[]; optional: ItemType[]; /** seconds */ treat: number; /** which looks it cures (none in a diagnosis room) */ cures: Look[]; /** euros for the empty room; the floor comes on top */ price: number; /** euros a patient pays at the end of a visit to this room */ fee: number }

export const ROOMS: Record<RoomType, RoomDef> = {
  gp: { name: 'Ιατρείο', stage: 'diagnose', min: [8, 6], staff: 'doctor', required: ['desk_set', 'chair_patient'], optional: ['exam_bed', 'cabinet', 'sink', 'screen_fold', 'scale_height', 'skeleton_model', 'plant_small', 'trash_bin', 'rug_round', 'plant_big'], treat: 8, cures: [], price: 500, fee: 90 },
  deflation: { name: 'Αίθουσα Ξεφουσκώματος', stage: 'treat', min: [8, 6], staff: 'nurse', required: ['deflator', 'deflator_pad'], optional: ['cabinet', 'sink', 'scale_height', 'plant_small', 'trash_bin', 'plant_big'], treat: 10, cures: ['patient_balloon', 'patient_nose'], price: 500, fee: 230 },
  pharmacy: { name: 'Φαρμακείο', stage: 'treat', min: [8, 6], staff: 'nurse', required: ['pharmacy_counter'], optional: ['cabinet', 'sink', 'scale_height', 'plant_small', 'trash_bin', 'plant_big'], treat: 6, cures: ['patient_spaghetti', 'patient_rainbow', 'patient_spots', 'patient_bunny'], price: 500, fee: 190 },
  scanner: { name: 'Σαρωτής', stage: 'scan', min: [8, 6], staff: 'doctor', required: ['scanner'], optional: ['cabinet', 'sink', 'scale_height', 'plant_small', 'trash_bin', 'plant_big'], treat: 7, cures: [], price: 700, fee: 120 },
  salon: { name: 'Κομμωτήριο Μακαρονιών', stage: 'treat', min: [8, 6], staff: 'nurse', required: ['fork_machine'], optional: ['cabinet', 'sink', 'scale_height', 'plant_small', 'trash_bin', 'plant_big'], treat: 9, cures: ['patient_spaghetti', 'patient_flower'], price: 600, fee: 260 },
  wash: { name: 'Πλυντήριο Χρωμάτων', stage: 'treat', min: [8, 6], staff: 'nurse', required: ['color_washer'], optional: ['cabinet', 'sink', 'scale_height', 'plant_small', 'trash_bin', 'plant_big'], treat: 9, cures: ['patient_rainbow', 'patient_jam'], price: 600, fee: 270 },
  thaw: { name: 'Ζεστή Αίθουσα', stage: 'treat', min: [8, 6], staff: 'nurse', required: ['giant_dryer'], optional: ['cabinet', 'sink', 'scale_height', 'plant_small', 'trash_bin', 'plant_big'], treat: 10, cures: ['patient_ice', 'patient_cloud'], price: 600, fee: 290 },
  workshop: { name: 'Συνεργείο Ρομπότ', stage: 'treat', min: [8, 6], staff: 'doctor', required: ['robot_bench'], optional: ['cabinet', 'sink', 'scale_height', 'plant_small', 'trash_bin', 'plant_big'], treat: 11, cures: ['patient_robot', 'patient_magnet'], price: 700, fee: 340 },
  toilet: { name: 'Τουαλέτες', stage: 'support', min: [4, 4], staff: null, required: ['toilet_stall'], optional: ['toilet_stall', 'sink', 'plant_small', 'trash_bin'], treat: 5, cures: [], price: 300, fee: 0 },
  staffroom: { name: 'Δωμάτιο Ξεκούρασης', stage: 'support', min: [6, 6], staff: null, required: ['sofa'], optional: ['sofa', 'coffee_corner', 'plant_small', 'plant_big', 'rug_round', 'trash_bin'], treat: 20, cures: [], price: 400, fee: 0 },
  training: { name: 'Σχολή', stage: 'support', min: [8, 6], staff: null, required: ['blackboard', 'school_desk'], optional: ['school_desk', 'skeleton_model', 'plant_small', 'plant_big', 'trash_bin'], treat: 60, cures: [], price: 600, fee: 0 },
  research: { name: 'Εργαστήριο Ιδεών', stage: 'support', min: [8, 6], staff: 'doctor', required: ['idea_machine'], optional: ['cabinet', 'skeleton_model', 'plant_small', 'plant_big', 'trash_bin'], treat: 0, cures: [], price: 900, fee: 0 },
};
/** What people come with, and the thought that shows it. The rooms that cure it are in ROOMS. */
export const ILLNESSES: Record<Illness, { name: string; thought: Thought }> = {
  patient_balloon: { name: 'Μπαλονίτιδα', thought: 'pin' }, patient_spaghetti: { name: 'Σπαγγετομαλλίαση', thought: 'spaghetti' }, patient_rainbow: { name: 'Ουρανιοτοξίαση', thought: 'rainbow' },
  patient_nose: { name: 'Μυτοφουσκία', thought: 'nose' }, patient_flower: { name: 'Λουλουδίτιδα', thought: 'flower' }, patient_jam: { name: 'Μαρμελαδίτιδα', thought: 'jam' },
  patient_ice: { name: 'Παγωνίτιδα', thought: 'ice' }, patient_cloud: { name: 'Συννεφίτιδα', thought: 'cloud' }, patient_robot: { name: 'Ρομποτίαση', thought: 'bolt' },
  patient_magnet: { name: 'Μαγνητίτιδα', thought: 'magnet' }, patient_spots: { name: 'Πουαδίτιδα', thought: 'spots' }, patient_bunny: { name: 'Κουνελαυτίτιδα', thought: 'carrot' },
};
export const ALL_ROOMS = Object.keys(ROOMS) as RoomType[];
export const ALL_ILLNESSES = Object.keys(ILLNESSES) as Illness[];
/** Machines wear out. The idea machine and the furniture do not. */
export const MACHINES: ItemType[] = ['deflator', 'scanner', 'fork_machine', 'color_washer', 'giant_dryer', 'robot_bench'];
export const wearsOut = (t: RoomType): boolean => ROOMS[t].required.some((i) => MACHINES.includes(i));
/** Per star: how fast somebody works, how much a machine wears per patient, how often a doctor still wants the scanner. */
export const SKILL = { pace: [1, 1.25, 1.5], wear: [0.03, 0.024, 0.018], scan: [0.45, 0.3, 0.15] };
/** Below this somebody is tired: works at `slow` pace and goes to rest. */
export const TIRED = { at: 0.25, slow: 0.7 };
/** Wear from which a machine smokes, and from which a handyman comes by himself. */
export const WEAR = { smokes: 0.75, repairAt: 0.5 };
/** seconds of work for a new room, for a doctor with one star */
export const RESEARCH_TIME = 90;
/** seconds to repair a broken machine; a worn one takes less */
export const REPAIR_TIME = 14;
/** Footprint size after rotation. */
export const footprint = (t: ItemType, rot: number): [number, number] => (rot % 2 ? [ITEMS[t].d, ITEMS[t].w] : [ITEMS[t].w, ITEMS[t].d]);

// ---- money, in euros
export const START_MONEY = 10000;
const FLOOR_PRICE = 10; // per cell, 40 per tile
export const HIRE: Record<StaffRole, { price: number; /** per minute */ wage: number }> = { doctor: { price: 300, wage: 100 }, nurse: { price: 200, wage: 70 }, receptionist: { price: 150, wage: 50 }, handyman: { price: 150, wage: 50 } };
/** Buying land: one strip of so many cells at a time, up to this size. Price per new cell. */
export const GROW = { step: 8, maxW: 60, maxD: 48, price: 10 };
/** seconds a patient spends at the reception desk */
export const REGISTER_TIME = 3;
export const itemsPrice = (items: readonly { type: ItemType }[]): number => items.reduce((n, i) => n + ITEMS[i.type].price, 0);
export const roomPrice = (type: RoomType, rect: Rect | null, items: readonly { type: ItemType }[] = []): number => ROOMS[type].price + (rect ? rect.w * rect.d * FLOOR_PRICE : 0) + itemsPrice(items);
/** Things given back bring half their price. */
export const resale = (price: number): number => Math.floor(price / 2);
/** What new walls and furniture cost a standing room: the full price for what is added, half back for what goes. */
export function resizePrice(was: Rect, now: Rect, had: readonly { type: ItemType }[], has: readonly { type: ItemType }[]): number {
  const floor = (now.w * now.d - was.w * was.d) * FLOOR_PRICE, gone = had.map((i) => i.type), added: { type: ItemType }[] = [];
  for (const i of has) { const n = gone.indexOf(i.type); if (n < 0) added.push(i); else gone.splice(n, 1); }
  return Math.max(0, floor) + itemsPrice(added) - resale(Math.max(0, -floor) + itemsPrice(gone.map((type) => ({ type }))));
}
/** What one patient changes in the reputation (0..100). */
/** Adds to a list of reasons for a bad mood. */
export function blame<W, P>(list: Upset<W, P>[], why: W, at: P | null, much: number): void {
  const u = list.find((v) => v.why === why && v.at === at);
  if (u) u.much += much; else list.push({ why, at, much });
}
/** The main reason, and the next one if it weighs nearly as much. */
export function worst<W, P>(list: Upset<W, P>[] | undefined): Upset<W, P>[] {
  const l = [...(list ?? [])].sort((a, b) => b.much - a.much);
  return l.filter((u, i) => i < 2 && u.much >= l[0].much * 0.4);
}
export const REPUTATION = { cured: 1, angry: -2, happeningWon: 5, happeningLost: -3 };
/** A smallest room with the ready-made furnishing, extras and all. */
const smallRoom = (t: RoomType): number => roomPrice(t, { x: 0, z: 0, w: ROOMS[t].min[0], d: ROOMS[t].min[1] }, ROOMS[t].required.map((type) => ({ type }))) + 800;
const cheapest = (stage: RoomDef['stage'], have: ReadonlySet<RoomType>, unlocked: readonly RoomType[]): number => {
  const all = ALL_ROOMS.filter((t) => ROOMS[t].stage === stage);
  const can = all.filter((t) => unlocked.includes(t)); // the first lessons have none
  return !can.length || all.some((t) => have.has(t)) ? 0 : Math.min(...can.map(smallRoom));
};
/** Money for what is still missing until somebody can be cured: reception, diagnosis, one treatment room (of those that can be built) and a person in each. Nobody ever has less. */
export function helpFor(desk: boolean, rooms: ReadonlySet<RoomType>, staff: ReadonlySet<StaffRole>, unlocked: readonly RoomType[] = ALL_ROOMS): number {
  const cures = [...rooms].filter((t) => ROOMS[t].stage === 'treat').map((t) => ROOMS[t].staff!), roles = new Set<StaffRole>(['receptionist', 'doctor', ...(cures.some((r) => staff.has(r)) ? [] : [cures[0] ?? 'nurse'])]);
  const hire = [...roles].reduce((n, r) => n + (staff.has(r) ? 0 : HIRE[r].price), 0);
  return (desk ? 0 : ITEMS.reception_desk.price) + cheapest('diagnose', rooms, unlocked) + cheapest('treat', rooms, unlocked) + hire;
}
export const HELP_UP_TO = helpFor(false, new Set(), new Set());
