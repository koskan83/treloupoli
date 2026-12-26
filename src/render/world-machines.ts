import * as THREE from 'three/webgpu';
import type { ItemType } from '../core/types';

/** What moves on a machine, and where it smokes. Parts are the named child nodes of props.glb; at rest every motion is the identity. */

/** Moving parts: baked apart from the body so that they can turn. */
export const MOVING = /^(deflator_(needle|lever|bellows|bulb_\d)|door_leaf|mv_[a-z]+_[a-z]+\d?)$/;

/** Items that wear out: smoke comes from here (item frame), hot air or bubbles while working. */
export interface Wear { smoke: [number, number, number]; /** little clouds or stars while somebody is treated */ work?: { at: [number, number, number]; to: [number, number, number]; rate: number; size: number; star?: boolean } }
export const WEARS: Partial<Record<ItemType, Wear>> = {
  deflator: { smoke: [-0.2, 2.1, -0.3] },
  scanner: { smoke: [1, 2.9, -0.4] },
  fork_machine: { smoke: [0.95, 2.4, -0.3] },
  color_washer: { smoke: [0.8, 2.3, -0.4], work: { at: [-0.95, 0.8, 0.5], to: [0, 1.1, 0], rate: 3, size: 0.2 } },
  giant_dryer: { smoke: [1.3, 2.6, 0.4], work: { at: [-0.3, 1.88, 0.45], to: [-2.6, -0.3, 0.1], rate: 6, size: 0.24 } },
  robot_bench: { smoke: [0.9, 2.1, -0.4], work: { at: [-0.95, 2.45, 0.6], to: [0, 1.6, 0.6], rate: 2.2, size: 0.26, star: true } },
  idea_machine: { smoke: [-0.3, 2.9, -0.2], work: { at: [-0.3, 3.1, 0], to: [0, 1.4, 0.2], rate: 0.8, size: 0.3, star: true } },
};

/** t = clock, ph = the machine's own clock (faster while working, stopped when broken), a = 0 idle .. 1 working. Writes the turn into `m`; returns a glow factor for lamps. */
type Motion = (m: THREE.Matrix4, ph: number, a: number, t: number) => number | void;
const wave = (x: number): number => 0.5 - 0.5 * Math.cos(x);
const two = new THREE.Matrix4();
const MOTIONS: Record<string, Motion> = {
  deflator_needle: (m, ph, a, t) => { m.makeRotationZ(-0.55 * a + Math.sin(ph * 0.5 - 0.6) * (0.12 + 1.43 * a) + Math.sin(t * 7.1) * 0.05 * a); },
  deflator_lever: (m, ph, a) => { m.makeRotationX(wave(ph) * (0.16 + 0.84 * a) * 0.95); },
  deflator_bellows: (m, ph, a) => { m.makeScale(1, 1 - wave(ph) * (0.16 + 0.84 * a) * 0.42, 1); },
  // the ring sweeps the visitor from head to toe while the skeleton dances
  mv_scan_ring: (m, ph, a) => { m.makeTranslation(0, -1.95 * a * wave(ph * 1.1) - 0.05 * (1 - a) * wave(ph), 0); return 1 + 0.7 * a; },
  mv_scan_skel: (m, ph, a) => { m.makeRotationZ(Math.sin(ph * 2.4) * (0.05 + 0.2 * a)).setPosition(Math.sin(ph * 1.2) * 0.1 * a, Math.abs(Math.sin(ph * 2.4)) * 0.09 * a, 0); return 0.8 + 0.5 * a; },
  mv_fork_spin: (m, ph) => { const f = ph * 1.5; m.makeRotationY(0.42 * Math.sin(2 * f) - f); }, // lingers where the fork is seen flat
  mv_wash_drum: (m, ph) => { m.makeRotationZ(-ph * 1.7); },
  mv_wash_foam: (m, ph, a) => { const k = Math.sin(ph * 2.2) * (0.02 + 0.09 * a); m.makeScale(1 - k * 0.35, 1 + k, 1 - k * 0.35); },
  mv_dry_fan: (m, ph, a) => { m.makeRotationY(ph * (0.6 + 4 * a)); },
  mv_dry_coil: (m, _ph, a, t) => { m.identity(); return 0.25 + a * (2.1 + 0.3 * Math.sin(t * 9)); },
  mv_rob_gear: (m, ph) => { m.makeRotationZ(-ph * 0.9); },
  mv_rob_can: (m, ph, a) => { m.makeRotationZ(wave(ph * 1.3) * 0.34 * a); },
  mv_rob_driver: (m, ph, a) => { m.makeRotationY(ph * 5 * a).setPosition(0, 0.09 * a * Math.sin(ph * 2.2), 0); },
  mv_idea_bulb: (m, ph, a, t) => { const k = 0.02 * Math.sin(ph * 2) * a; m.makeScale(1 + k, 1 - k, 1 + k); return 0.55 + 0.15 * Math.sin(t * 1.3) + a * (0.8 + 0.5 * Math.sin(ph * 2)); },
  mv_idea_gear1: (m, ph) => { m.makeRotationZ(ph * 0.9); },
  mv_idea_gear2: (m, ph) => { m.makeRotationZ(-ph * 0.9 * 9 / 7); },
  mv_idea_gear3: (m, ph) => { m.makeRotationZ(ph * 0.9 * 9 / 8); },
  mv_idea_bubble: (m, ph, a) => { m.makeRotationY(ph * 0.7).multiply(two.makeTranslation(0, Math.sin(ph) * (0.04 + 0.13 * a), 0)); },
};
const bulb = (n: number): Motion => (m, _ph, a, t) => { // in turn while working, a slow breath when idle
  m.identity();
  const run = Math.max(0, Math.sin(t * 3 - n * 1.05)) ** 2, idle = 0.3 + 0.12 * Math.sin(t * 1.1 + n);
  return (0.12 + (idle * (1 - a) + run * a) * 0.95) / 0.45;
};
export const motionOf = (part: string): Motion | null => MOTIONS[part] ?? (part.startsWith('deflator_bulb') ? bulb(Number(part.slice(-1)) - 1) : null);
