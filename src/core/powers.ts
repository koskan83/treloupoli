/** Powers: one press helps for a moment, then they rest. The same four in both games. Which of them the player has is a matter of the menus (src/prizes.ts); the engines only look at the rest. */
export type Power = 'coins' | 'quick' | 'joy' | 'fix';
/** seconds */
export const POWERS: Record<Power, { /** until it works again */ rest: number; /** how long it helps; 0 = at once */ lasts: number }> = { coins: { rest: 240, lasts: 0 }, quick: { rest: 180, lasts: 30 }, joy: { rest: 180, lasts: 0 }, fix: { rest: 180, lasts: 0 } };
export const ALL_POWERS = Object.keys(POWERS) as Power[];
/** euros that rain down */
export const COINS = 600;
/** how much faster everybody walks and works */
export const HURRY = 1.7;
/** tick from which each one works again; missing = never used */
export type Resting = Partial<Record<Power, number>>;
/** ticks until it works again, 0 = ready */
export const restLeft = (s: { tick: number; resting?: Resting }, p: Power): number => Math.max(0, (s.resting?.[p] ?? 0) - s.tick);
/** ticks that everybody still hurries */
export const hurryLeft = (s: { tick: number; resting?: Resting }): number => Math.max(0, restLeft(s, 'quick') - (POWERS.quick.rest - POWERS.quick.lasts) * 10);
/** what a saved game may hold */
export const goodResting = (s: { tick: number; resting?: unknown }): boolean => s.resting === undefined || (!!s.resting && typeof s.resting === 'object' && Object.entries(s.resting).every(([k, v]) => Object.hasOwn(POWERS, k) && Number.isInteger(v) && (v as number) <= s.tick + POWERS[k as Power].rest * 10));
