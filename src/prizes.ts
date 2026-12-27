/**
 * What points are good for: every point of every endless game, in either game, goes into one purse on this device. It is never spent; it only opens prizes, for good and in every kind of game.
 * Decorations are for one of the two games, all else is for both.
 */
import type { ItemType } from './core/types.ts';
import type { SceneryType } from './park/core/types.ts';
import { ALL_POWERS, type Power } from './core/powers.ts';
import type { GameId } from './player.ts';

export type Outfit = 'party' | 'pirate' | 'wizard' | 'hero' | 'crown';
export const OUTFITS: readonly Outfit[] = ['party', 'pirate', 'wizard', 'hero', 'crown'];
export type HospitalDecor = Extract<ItemType, 'gumball' | 'aquarium' | 'rainbow' | 'gold_duck'>;
export type ParkDecor = Extract<SceneryType, 'rainbow' | 'rocket' | 'color_fountain' | 'gold_duck'>;
export type Prize = { /** points in the purse that open it */ at: number } & ({ kind: 'outfit'; id: Outfit } | { kind: 'power'; id: Power } | { kind: 'decor'; hospital: HospitalDecor; park: ParkDecor });
export const PRIZES: readonly Prize[] = [
  { at: 100, kind: 'outfit', id: 'party' }, { at: 300, kind: 'decor', hospital: 'gumball', park: 'rainbow' }, { at: 600, kind: 'power', id: 'coins' }, { at: 1000, kind: 'outfit', id: 'pirate' },
  { at: 1500, kind: 'decor', hospital: 'aquarium', park: 'rocket' }, { at: 2200, kind: 'power', id: 'quick' }, { at: 3000, kind: 'outfit', id: 'wizard' }, { at: 4000, kind: 'decor', hospital: 'rainbow', park: 'color_fountain' },
  { at: 5500, kind: 'power', id: 'joy' }, { at: 7000, kind: 'outfit', id: 'hero' }, { at: 9000, kind: 'decor', hospital: 'gold_duck', park: 'gold_duck' }, { at: 12000, kind: 'power', id: 'fix' }, { at: 15000, kind: 'outfit', id: 'crown' },
];
export const isPrize = (id: string): boolean => PRIZES.some((p) => (p.kind === 'decor' ? p.hospital === id || p.park === id : p.id === id));

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'themehospital.prizes.v1', RUNS = 60;
interface Purse { points: number; /** points already taken from each endless game, newest last: a saved game that is opened again pays only what is new */ runs: [string, number][]; wear: Partial<Record<GameId, Outfit>> }
const local = (): Store | null => { try { return localStorage; } catch { return null; } };
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
/** without storage the prizes last until the page closes */
let memory: Purse = { points: 0, runs: [], wear: {} };
function read(store: Store | null): Purse {
  if (!store) return memory;
  try {
    const d = JSON.parse(store.getItem(KEY) ?? 'null') as Partial<Purse> | null, wear: Purse['wear'] = {};
    for (const g of ['hospital', 'park'] as const) { const o = d?.wear?.[g]; if (o && OUTFITS.includes(o)) wear[g] = o; }
    return { points: count(d?.points) ? d.points : 0, runs: Array.isArray(d?.runs) ? d.runs.filter((r) => Array.isArray(r) && typeof r[0] === 'string' && count(r[1])) : [], wear };
  } catch { return { points: 0, runs: [], wear: {} }; }
}
const write = (store: Store | null, p: Purse): void => { memory = p; try { store?.setItem(KEY, JSON.stringify(p)); } catch { /* full or blocked */ } };

export const purse = (store = local()): number => read(store).points;
export const hasPoints = (at: number, store = local()): boolean => purse(store) >= at;
/** points that open it, null = open already or not a prize at all */
export function lockedAt(id: string, store = local()): number | null {
  const p = PRIZES.find((v) => (v.kind === 'decor' ? v.hospital === id || v.park === id : v.id === id));
  return p && !hasPoints(p.at, store) ? p.at : null;
}
export const nextPrize = (store = local()): Prize | null => { const n = purse(store); return PRIZES.find((p) => p.at > n) ?? null; };
/** `points` = all that this endless game has given so far. Returns the prizes that have just opened. */
export function collect(game: GameId, seed: number, points: number, store = local()): Prize[] {
  const p = read(store), key = `${game}.${seed}`, had = p.runs.find((r) => r[0] === key)?.[1] ?? 0;
  if (!count(points) || points <= had) return [];
  const before = p.points; p.points += points - had;
  p.runs = [...p.runs.filter((r) => r[0] !== key), [key, points] as [string, number]].slice(-RUNS);
  write(store, p);
  return PRIZES.filter((v) => v.at > before && v.at <= p.points);
}
export const wearing = (game: GameId, store = local()): Outfit | null => { const o = read(store).wear[game]; return o && lockedAt(o, store) === null ? o : null; };
export function wear(game: GameId, o: Outfit | null, store = local()): void { const p = read(store); if (o) p.wear[game] = o; else delete p.wear[game]; write(store, p); }
export const openPowers = (store = local()): Power[] => ALL_POWERS.filter((p) => lockedAt(p, store) === null);
