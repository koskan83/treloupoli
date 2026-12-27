/**
 * The best players of the endless games, on this device only: names never leave it (see player.ts).
 * Everybody is in the list once, with the best game. A game that goes on writes its points again and again, so nothing is lost when the page closes.
 */
import { cleanName, readName, type GameId } from './player.ts';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
export interface Score { /** '' = plays without a name */ name: string; points: number; round: number; /** played without stress */ calm: boolean }
const KEY = 'themehospital.top.v1';
export const TOP = 10;
const local = (): Store | null => { try { return localStorage; } catch { return null; } };
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
/** best first; of two with the same points the one who was there first */
const tidy = (v: unknown): Score[] => {
  if (!Array.isArray(v)) return [];
  const all = v.filter((e) => e && typeof e.name === 'string' && count(e.points) && e.points > 0 && count(e.round) && e.round > 0).map((e): Score => ({ name: cleanName(e.name), points: e.points, round: e.round, calm: e.calm === true })).sort((a, b) => b.points - a.points);
  return all.filter((e, i) => all.findIndex((o) => o.name === e.name) === i).slice(0, TOP);
};
function read(store: Store | null): Record<GameId, Score[]> {
  try { const d = JSON.parse(store?.getItem(KEY) ?? 'null') as Partial<Record<GameId, unknown>> | null; return { hospital: tidy(d?.hospital), park: tidy(d?.park) }; } catch { return { hospital: [], park: [] }; }
}
export const topScores = (id: GameId, store = local()): Score[] => read(store)[id];
/** Keeps it when it is this player's best so far. */
export function keepScore(id: GameId, s: Omit<Score, 'name'>, store = local(), name = readName(store) ?? ''): void {
  const all = read(store), mine = all[id].find((e) => e.name === cleanName(name));
  if (mine && mine.points >= s.points) return;
  all[id] = tidy([...all[id].filter((e) => e !== mine), { ...s, name }]);
  try { store?.setItem(KEY, JSON.stringify(all)); } catch { /* full or blocked */ }
}
