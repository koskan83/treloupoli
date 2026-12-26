/** Small questions about the state that several panels ask. */
import { ITEMS, MACHINES, ROOMS } from '../core/catalog';
import { LEVELS, levelNo, levelOf, type Level } from '../core/levels';
import { TICKS_PER_SECOND, type GameState, type Illness, type Look, type Person, type Room, type RoomType, type StaffRole } from '../core/types';

export const ALL_ROOMS = Object.keys(ROOMS) as RoomType[];
export const isOpen = (s: GameState, t: RoomType): boolean => !s.unlocked || s.unlocked.includes(t);
/** rooms that this level lets you find, found or not */
export const toFind = (s: GameState): RoomType[] => levelOf(s)?.research ?? [];
export type Lock = { by: 'research' } | { by: 'level'; level: number | null } | null;
export const lockOf = (s: GameState, t: RoomType): Lock => (isOpen(s, t) ? null : toFind(s).includes(t) ? { by: 'research' } : { by: 'level', level: levelNo(LEVELS.find((l) => l.rooms.includes(t) || l.research.includes(t))?.id ?? -1) || null });

/** name of the machine that wears out in this room */
export const machineOf = (t: RoomType): string | null => { const m = ROOMS[t].required.find((i) => MACHINES.includes(i)); return m ? ITEMS[m].name : null; };
/** do machines wear out in this game at all? */
export const wears = (s: GameState): boolean => !s.calm && (!s.level || !!levelOf(s)?.wear);
export const curing = (look: Look): RoomType[] => ALL_ROOMS.filter((t) => ROOMS[t].cures.includes(look));
/** what a level has that no level before it had */
export function newIn(l: Level): { rooms: RoomType[]; research: RoomType[]; illnesses: Illness[]; happenings: Level['happenings'] } {
  const old = LEVELS.slice(0, LEVELS.indexOf(l)), had = new Set<string>(old.flatMap((o) => [...o.rooms, ...o.research])), ill = new Set(old.flatMap((o) => o.illnesses)), hap = new Set(old.flatMap((o) => o.happenings));
  return { rooms: l.rooms.filter((r) => !had.has(r)), research: l.research.filter((r) => !had.has(r)), illnesses: l.illnesses.filter((i) => !ill.has(i)), happenings: l.happenings.filter((h) => !hap.has(h)) };
}
/** "Ιατρείο", or "Ιατρείο 2" when there are more of them */
export const roomLabel = (s: GameState, r: Room): string => { const same = s.rooms.filter((v) => v.type === r.type); return same.length > 1 ? `${ROOMS[r.type].name} ${same.indexOf(r) + 1}` : ROOMS[r.type].name; };
export const atWork = (p: Person): boolean => p.kind === 'staff' && p.activity !== 'leaving';
export const hasStaff = (s: GameState, role: StaffRole): boolean => s.people.some((p) => p.role === role && atWork(p));
/** 1:05 */
export const clockText = (ticks: number): string => { const v = Math.max(0, Math.ceil(ticks / TICKS_PER_SECOND)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
