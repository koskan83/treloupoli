/** Stars of the park's levels. The calm switch is shared with the hospital. */
export { calmWanted, keepCalm } from '../../build/progress';
import { PARK_ENDLESS, PARK_LEVELS, parkPoints } from '../core/levels';
import type { ParkState } from '../core/types';
import { keepScore } from '../../scores';
const KEY = 'themehospital.park.progress.v1';
let kept: Record<string, number> = {}, blocked = false;
const read = (): Record<string, number> => {
  try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { stars?: Record<string, number> } | null; if (d?.stars && typeof d.stars === 'object') kept = d.stars; } catch (e) { if (!(e instanceof SyntaxError)) blocked = true; }
  return kept;
};
export const starsOf = (level: number): number => Math.min(3, Math.max(0, Math.floor(Number(read()[level]) || 0)));
/** a level opens when the one before it has been won; whoever has won a later one may play them all up to there */
export const levelOpen = (id: number): boolean => { const n = PARK_LEVELS.findIndex((l) => l.id === id); return blocked || n === 0 || id === PARK_ENDLESS || PARK_LEVELS.slice(Math.max(0, n - 1)).some((l) => starsOf(l.id) > 0); };
/** an endless game writes its points into the list of the best players */
export const noteScore = (s: ParkState): void => { if (s.level?.round) keepScore('park', { points: parkPoints(s), round: s.level.round, calm: !!s.level.eased }); };
export const keepStars = (level: number, stars: number): void => {
  if (starsOf(level) >= stars) return;
  kept[level] = stars;
  try { localStorage.setItem(KEY, JSON.stringify({ stars: kept })); } catch { /* blocked */ }
};
