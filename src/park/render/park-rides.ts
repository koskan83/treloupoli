import * as THREE from 'three/webgpu';
import type { AttractionType, RideType } from '../core/types.ts';
import { LOOPS, type RidePart } from '../core/motion.ts';

/** Which nodes of park.glb a ride is made of besides its still body; where they are comes from partPose() of core/motion.ts. */
export interface RigPart { node: string; part: RidePart; index: number; variant: number }
const many = (n: number, f: (i: number) => RigPart): RigPart[] => Array.from({ length: n }, (_, i) => f(i));
export const BEASTS = ['unicorn', 'duck', 'pig', 'frog', 'snail', 'lion'];
export const RIGS: Record<RideType, RigPart[]> = {
  carousel: [{ node: 'mv_car_deck', part: 'deck', index: 0, variant: 0 }, ...many(12, (i) => ({ node: `mv_car_${BEASTS[i % 6]}`, part: 'beast', index: i, variant: 0 }))],
  ferris_wheel: [{ node: 'mv_wheel_rim', part: 'wheel', index: 0, variant: 0 }, ...many(8, (i) => ({ node: 'mv_wheel_gondola', part: 'gondola', index: i, variant: i % 4 }))],
  teacups: [{ node: 'mv_cup_plate', part: 'plate', index: 0, variant: 0 }, ...many(4, (i) => ({ node: 'mv_cup_cup', part: 'cup', index: i, variant: i }))],
  pirate_ship: [{ node: 'mv_ship_hull', part: 'ship', index: 0, variant: 0 }],
  coaster: ['mv_train_lead', 'mv_train_car', 'mv_train_car'].map((node, index) => ({ node, part: 'train', index, variant: 0 })), // the rails: park-coaster.ts
  bumper_cars: many(8, (i) => ({ node: 'mv_bump_car', part: 'car', index: i, variant: i % 4 })),
  // made in new-rides.ts
  drop_tower: [{ node: 'mv_tower_ring', part: 'ring', index: 0, variant: 0 }],
  flume: many(LOOPS.flume.cars, (i) => ({ node: 'mv_flume_boat', part: 'boat', index: i, variant: 0 })),
  haunted: many(LOOPS.haunted.cars, (i) => ({ node: 'mv_haunt_cart', part: 'cart', index: i, variant: 0 })),
  park_train: many(LOOPS.park_train.cars, (i) => ({ node: i ? 'mv_rail_car' : 'mv_rail_loco', part: 'wagon', index: i, variant: i })),
};
/** where smoke comes out when it is worn or broken, and where the sign stands (item frame) */
export const SMOKE: Partial<Record<AttractionType, [number, number, number]>> = { carousel: [0, 6.2, 0], ferris_wheel: [0, 7.6, 1.3], teacups: [0, 2.6, 0], pirate_ship: [0, 7.2, 1.6], bumper_cars: [4, 3.2, -3.4], coaster: [0, 4.7, -0.4], drop_tower: [0, 3, 1], flume: [0.3, 4.6, -0.6], haunted: [0, 7.4, -0.2], park_train: [-0.6, 2.4, 0.2] };
/** evening halos: x, y, z, size */
export const HALOS: Partial<Record<AttractionType | 'park_lamp' | 'park_gate', [number, number, number, number][]>> = {
  carousel: [[0, 4.2, 0, 11]], ferris_wheel: [[0, 7.5, 0, 12.5]], teacups: [[0, 2, 0, 9]], pirate_ship: [[0, 6.8, 0, 7]], bumper_cars: [[-3.5, 3.4, 0, 8], [3.5, 3.4, 0, 8]], coaster: [[-2.6, 3.4, 0.6, 6.5], [2.6, 3.4, 0.6, 6.5]],
  drop_tower: [[0, 1.4, 0, 6], [0, 13.6, 0, 6]], flume: [[0, 2, 1, 9]], haunted: [[0, 4.9, 1, 8], [-4.4, 5, -0.6, 4], [4.4, 5, -0.6, 4]], park_train: [[-7.2, 2.5, 5.4, 3.4], [7.2, 2.5, 5.4, 3.4], [-0.6, 1, 1, 5]],
  popcorn: [[0, 2.6, 0.6, 4]], ice_cream: [[0, 2.6, 0.6, 4]], lemonade: [[0, 2.6, 0.6, 4]], balloons: [[0, 2.6, 0.4, 4]], toilets: [[0, 2.4, 1, 4]], park_lamp: [[0, 3.15, 0, 2.8]], park_gate: [[0, 4.6, 0.4, 7]],
};
/** warm light on the ground in the evening: radius, strength */
export const POOLS: Partial<Record<AttractionType | 'park_lamp' | 'fountain', [number, number]>> = { carousel: [8, 0.9], ferris_wheel: [8, 0.7], teacups: [7.5, 0.8], pirate_ship: [8, 0.6], bumper_cars: [9, 0.9], coaster: [7.5, 0.85], drop_tower: [6, 0.9], flume: [8.5, 0.6], haunted: [8, 0.7], park_train: [9, 0.75], popcorn: [4.5, 0.8], ice_cream: [4.5, 0.8], lemonade: [4.5, 0.8], balloons: [4.5, 0.8], toilets: [4.5, 0.7], park_lamp: [4.6, 1], fountain: [5, 0.5] };

/** Parts that move by themselves, in their own frame (identity = as modelled). t = clock, a = 0 idle .. 1 somebody is served or it runs. May return a glow factor. */
export type Idle = (m: THREE.Matrix4, t: number, a: number) => number | void;
const IDLES: Record<string, Idle> = {
  mv_bin_fill: (m) => { m.identity(); },
  mv_pop_heap: (m, t, a) => { const k = 0.02 * Math.sin(t * 5) + 0.05 * a * Math.sin(t * 17); m.makeScale(1 - k * 0.5, 1 + k, 1 - k * 0.5); },
  mv_ice_cone: (m, t, a) => { m.makeRotationZ(Math.sin(t * 1.3) * (0.03 + 0.05 * a)); },
  mv_lem_press: (m, t, a) => { m.makeRotationY(t * (0.25 + 2.5 * a)); },
  mv_ball_bunch: (m, t) => { m.makeRotationZ(Math.sin(t * 0.9) * 0.06).multiply(two.makeRotationX(Math.sin(t * 0.7 + 1) * 0.05)); },
  mv_wc_paper: (m, t, a) => { m.makeRotationZ(Math.sin(t * 1.1) * (0.03 + 0.08 * a)); },
  mv_flag_cloth: (m, t) => { m.makeRotationY(0.35 * Math.sin(t * 0.5) + 0.1 * Math.sin(t * 2.3)); },
  mv_fount_top: (m, t) => { const k = 0.05 * Math.sin(t * 6) + 0.03 * Math.sin(t * 9.7); m.makeScale(1 - k * 0.4, 1 + k, 1 - k * 0.4); },
  mv_fount_pool: (m, t) => { m.makeRotationY(t * 0.25); },
  mv_ghost_a: (m, t, a) => { m.makeTranslation(Math.sin(t * 0.8) * 0.5, Math.sin(t * 1.3) * 0.25 + 0.5 * a * Math.sin(t * 2.1), 0); },
  mv_ghost_b: (m, t, a) => { m.makeTranslation(Math.sin(t * 0.7 + 2) * 0.5, Math.sin(t * 1.5 + 1) * 0.25 + 0.5 * a * Math.sin(t * 1.9 + 1), 0); },
  mv_ghost_c: (m, t, a) => { const q = t * (0.5 + 0.6 * a); m.makeRotationY(q + Math.PI / 2).setPosition(Math.sin(q) * 1.9, Math.sin(t * 1.1) * 0.3, Math.cos(q) * 1.5); },
  mv_puddle_stars: (m, t) => { m.makeRotationY(t * 1.6).setPosition(0, 0.05 * Math.sin(t * 3), 0); },
};
const two = new THREE.Matrix4();
export const idleOf = (name: string): Idle | null => IDLES[name] ?? null;
