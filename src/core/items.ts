import type { Clip, ItemType } from './types.ts';

/** Items: models, footprints and the places where people use them. */
/** Where a person stands or sits when using an item, in the item's own frame (origin = footprint centre, front = +Z, rot 0). */
export interface Spot { who: 'patient' | 'staff'; x: number; y: number; z: number; /** quarter turns relative to the item */ rot: 0 | 1 | 2 | 3; clip: Clip; /** inside the footprint but entered from the front (arch, tub, cubicle) */ front?: boolean }
/** A model of props.glb that makes up the item, in the item's frame. rot in quarter turns. */
export interface Part { prop: string; x: number; y: number; z: number; rot?: 0 | 1 | 2 | 3; scale?: number }
export interface ItemDef {
  name: string;
  /** euros */ price: number;
  /** footprint in cells at rot 0 */ w: number; d: number;
  where: 'room' | 'corridor' | 'both';
  /** false = people walk over it (rug, pad) */ solid: boolean;
  parts: Part[]; spots: Spot[];
}

const one = (prop: string, scale = 1, z = 0): Part[] => [{ prop, x: 0, y: 0, z, scale }];
/** Models keep about 0.15 clear of the footprint edge, because walls are 0.3 thick and centred on cell lines. */
export const ITEMS: Record<ItemType, ItemDef> = {
  desk_set: { name: 'Γραφείο γιατρού', price: 400, w: 4, d: 3, where: 'room', solid: true,
    parts: [{ prop: 'desk', x: 0, y: 0, z: 0.62 }, { prop: 'chair_doctor', x: 0, y: 0, z: -0.75 }],
    spots: [{ who: 'staff', x: 0, y: 0.24, z: -0.13, rot: 0, clip: 'Sit_Chair_Idle' }] },
  chair_patient: { name: 'Καρέκλα ασθενή', price: 60, w: 1, d: 1, where: 'room', solid: true, parts: one('chair_patient', 0.95), spots: [{ who: 'patient', x: 0, y: 0, z: 0.6, rot: 0, clip: 'Sit_Chair_Idle' }] },
  deflator: { name: 'Ξεφουσκωτήρι', price: 1500, w: 3, d: 3, where: 'room', solid: true, parts: one('deflator', 0.95, -0.25), spots: [{ who: 'staff', x: 0.9, y: 0, z: 1.75, rot: 2, clip: 'Interact' }] },
  deflator_pad: { name: 'Βάση ξεφουσκώματος', price: 200, w: 2, d: 2, where: 'room', solid: false, parts: one('deflator_pad', 0.85), spots: [{ who: 'patient', x: 0, y: 0.3, z: 0, rot: 0, clip: 'Idle' }] },
  pharmacy_counter: { name: 'Πάγκος φαρμακείου', price: 600, w: 4, d: 3, where: 'room', solid: true,
    parts: one('pharmacy_counter'),
    spots: [{ who: 'staff', x: 0, y: 0, z: -0.25, rot: 0, clip: 'Interact' }, { who: 'patient', x: 0, y: 0, z: 2, rot: 2, clip: 'Idle' }] },
  reception_desk: { name: 'Ρεσεψιόν', price: 400, w: 4, d: 3, where: 'corridor', solid: true,
    parts: [{ prop: 'reception_desk', x: 0, y: 0, z: 0 }, { prop: 'chair_doctor', x: 0, y: 0, z: -0.54 }],
    spots: [{ who: 'staff', x: 0, y: 0.24, z: 0.08, rot: 0, clip: 'Sit_Chair_Idle' }, { who: 'patient', x: 0, y: 0, z: 2, rot: 2, clip: 'Idle' }] },
  exam_bed: { name: 'Κρεβάτι εξέτασης', price: 350, w: 2, d: 4, where: 'room', solid: true, parts: one('exam_bed', 0.88, 0.14), spots: [] },
  cabinet: { name: 'Ντουλάπα φαρμάκων', price: 200, w: 2, d: 1, where: 'room', solid: true, parts: one('cabinet', 0.85, 0.05), spots: [] },
  sink: { name: 'Νιπτήρας', price: 150, w: 2, d: 1, where: 'room', solid: true, parts: one('sink', 0.85, 0.05), spots: [] },
  screen_fold: { name: 'Παραβάν', price: 100, w: 3, d: 1, where: 'room', solid: true, parts: one('screen_fold', 0.88), spots: [] },
  scale_height: { name: 'Ζυγαριά', price: 120, w: 1, d: 1, where: 'room', solid: true, parts: one('scale_height', 0.72, 0.1), spots: [] },
  skeleton_model: { name: 'Κύριος Κοκαλάκης', price: 150, w: 1, d: 1, where: 'room', solid: true, parts: one('skeleton_model', 0.75), spots: [] },
  plant_small: { name: 'Κακτούλης', price: 30, w: 1, d: 1, where: 'both', solid: true, parts: one('plant_small'), spots: [] },
  trash_bin: { name: 'Καδάκι', price: 20, w: 1, d: 1, where: 'both', solid: true, parts: one('trash_bin', 0.8), spots: [] },
  rug_round: { name: 'Χαλί', price: 120, w: 4, d: 4, where: 'room', solid: false, parts: one('rug_round'), spots: [] },
  bench: { name: 'Πάγκος αναμονής', price: 150, w: 4, d: 1, where: 'corridor', solid: true, parts: one('bench', 0.9, 0.2),
    spots: [-1.14, 0, 1.14].map((x) => ({ who: 'patient' as const, x, y: 0, z: 0.76, rot: 0 as const, clip: 'Sit_Chair_Idle' as const })) },
  water_cooler: { name: 'Ψύκτης νερού', price: 120, w: 1, d: 1, where: 'corridor', solid: true, parts: one('water_cooler', 0.8), spots: [] },
  plant_big: { name: 'Φυτό', price: 80, w: 2, d: 2, where: 'both', solid: true, parts: one('plant_big', 0.85), spots: [] },
  // ---- opened with points (src/prizes.ts), models from src/render/prize-models.ts
  gumball: { name: 'Μηχανή με τσίχλες', price: 150, w: 1, d: 1, where: 'corridor', solid: true, parts: one('gumball'), spots: [] },
  aquarium: { name: 'Ενυδρείο', price: 400, w: 4, d: 2, where: 'corridor', solid: true, parts: one('aquarium'), spots: [] },
  rainbow: { name: 'Ουράνιο τόξο', price: 300, w: 4, d: 1, where: 'corridor', solid: true, parts: one('rainbow'), spots: [] },
  gold_duck: { name: 'Χρυσό παπάκι', price: 800, w: 2, d: 2, where: 'corridor', solid: true, parts: one('gold_duck'), spots: [] },
  // ---- phase 3: models from art/blender/machines.py, made for these footprints and spots
  scanner: { name: 'Σαρωτής Χαχά', price: 1800, w: 4, d: 3, where: 'room', solid: true, parts: one('scanner'),
    spots: [{ who: 'staff', x: 1, y: 0.1, z: 1.12, rot: 2, clip: 'Interact', front: true }, { who: 'patient', x: -0.88, y: 0.13, z: 0.6, rot: 0, clip: 'Idle', front: true }] },
  fork_machine: { name: 'Γιγάντιο Πιρούνι', price: 1300, w: 4, d: 3, where: 'room', solid: true, parts: one('fork_machine'),
    spots: [{ who: 'staff', x: 0.8, y: 0.09, z: 1.2, rot: 2, clip: 'Interact', front: true }, { who: 'patient', x: -0.85, y: 0.09, z: 0.5, rot: 0, clip: 'Sit_Chair_Idle', front: true }] },
  color_washer: { name: 'Πλυντήριο Χρωμάτων', price: 1600, w: 4, d: 3, where: 'room', solid: true, parts: one('color_washer'),
    spots: [{ who: 'staff', x: 0.9, y: 0, z: 1.65, rot: 2, clip: 'Interact' }, { who: 'patient', x: -0.95, y: 0.13, z: 0.5, rot: 0, clip: 'Idle', front: true }] },
  giant_dryer: { name: 'Γιγάντιο Πιστολάκι', price: 1700, w: 4, d: 3, where: 'room', solid: true, parts: one('giant_dryer'),
    spots: [{ who: 'staff', x: 1, y: 0, z: 1.65, rot: 2, clip: 'Interact' }, { who: 'patient', x: -1.22, y: 0.11, z: 0.5, rot: 1, clip: 'Idle', front: true }] },
  robot_bench: { name: 'Συνεργείο με Λαδάκι', price: 1900, w: 4, d: 3, where: 'room', solid: true, parts: one('robot_bench'),
    spots: [{ who: 'staff', x: 1, y: 0.09, z: 0.95, rot: 2, clip: 'Interact', front: true }, { who: 'patient', x: -0.95, y: 0.22, z: 0.5, rot: 0, clip: 'Idle', front: true }] },
  toilet_stall: { name: 'Τουαλέτα', price: 250, w: 2, d: 2, where: 'room', solid: true, parts: one('toilet_stall'), spots: [{ who: 'patient', x: 0, y: 0.05, z: 0.28, rot: 0, clip: 'Sit_Chair_Idle', front: true }] },
  sofa: { name: 'Καναπές', price: 300, w: 4, d: 2, where: 'both', solid: true, parts: one('sofa'), spots: [-0.72, 0.72].map((x) => ({ who: 'staff' as const, x, y: 0, z: 0.57, rot: 0 as const, clip: 'Sit_Chair_Idle' as const, front: true })) },
  coffee_corner: { name: 'Γωνιά με Κακάο', price: 200, w: 2, d: 1, where: 'room', solid: true, parts: one('coffee_corner', 0.88), spots: [] },
  blackboard: { name: 'Μαυροπίνακας', price: 250, w: 4, d: 1, where: 'room', solid: true, parts: one('blackboard', 0.97), spots: [] },
  school_desk: { name: 'Θρανίο', price: 200, w: 2, d: 2, where: 'room', solid: true, parts: one('school_desk', 0.95), spots: [{ who: 'staff', x: 0, y: 0, z: 0, rot: 2, clip: 'Sit_Chair_Idle', front: true }] },
  idea_machine: { name: 'Μηχανή Ιδεών', price: 2000, w: 4, d: 3, where: 'room', solid: true, parts: one('idea_machine'), spots: [{ who: 'staff', x: -0.3, y: 0, z: 1.7, rot: 2, clip: 'Interact' }] },
};
