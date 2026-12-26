/** What stays between games: stars per level and the calm switch. Without storage every level is open, so nobody gets locked out. */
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
/** a level opens when the one before it has been won */
export const levelOpen = (level: number): boolean => level <= 1 || starsOf(level) > 0 || starsOf(level - 1) > 0 || blocked;
export const keepStars = (level: number, stars: number): void => { if (starsOf(level) < stars) { kept.stars[level] = stars; write(); } };
export const calmWanted = (): boolean => read().calm;
export const keepCalm = (on: boolean): void => { read(); kept.calm = on; write(); };
