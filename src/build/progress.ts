/** What stays between games: stars per level and the calm switch. Without storage every level is open, so nobody gets locked out. */
import { ENDLESS, LEVELS, points } from '../core/levels';
import type { GameState } from '../core/types';
import { keepScore } from '../scores';
const KEY = 'themehospital.progress.v1';
interface Kept { stars: Record<string, number>; calm: boolean }
let kept: Kept = { stars: {}, calm: false }, blocked = false;
const read = (): Kept => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Kept> | null;
    if (d && typeof d === 'object') kept = { stars: d.stars && typeof d.stars === 'object' ? d.stars : {}, calm: d.calm === true };
  } catch (e) { if (!(e instanceof SyntaxError)) blocked = true; }
  return kept;
};
const write = (): void => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { blocked = true; } };

export const starsOf = (level: number): number => Math.min(3, Math.max(0, Math.floor(Number(read().stars[level]) || 0)));
/** a level opens when the one before it has been won; whoever has won a later one may play them all up to there */
export const levelOpen = (id: number): boolean => { const n = LEVELS.findIndex((l) => l.id === id); return blocked || n === 0 || id === ENDLESS || LEVELS.slice(Math.max(0, n - 1)).some((l) => starsOf(l.id) > 0); };
export const keepStars = (level: number, stars: number): void => { if (starsOf(level) < stars) { kept.stars[level] = stars; write(); } };
/** an endless game writes its points into the list of the best players */
export const noteScore = (s: GameState): void => { if (s.level?.round) keepScore('hospital', { points: points(s), round: s.level.round, calm: !!s.level.eased }); };
export const calmWanted = (): boolean => read().calm;
export const keepCalm = (on: boolean): void => { read(); kept.calm = on; write(); };
