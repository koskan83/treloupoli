import type { GameMap, GameState, HappeningKind, Illness, RoomType } from './types.ts';
import { ALL_ILLNESSES, ALL_ROOMS } from './catalog.ts';

/** Goals are all needed at the same moment. */
export type Goal = { kind: 'cured' | 'money' | 'reputation' | /** rooms found by research and built */ 'research'; n: number };
export interface Level { id: number; name: string; /** one or two short sentences for a child */ intro: string; money: number; /** patients per minute at reputation 50 */ arrivals: number; goals: Goal[]; /** lost when reputation falls to this */ loseAt: number;
  /** rooms open from the start / to be found by research, in order */ rooms: RoomType[]; research: RoomType[]; illnesses: Illness[]; happenings: HappeningKind[];
  /** machines wear out */ wear?: boolean; /** without it: the default map */ map?: GameMap;
  /** minutes for 3 and for 2 stars; slower = 1 */ stars: [number, number] }

/** Building of 44 x 32 cells for many rooms, entrance in the south wall. */
export const bigMap = (): GameMap => ({ w: 56, d: 46, building: { x: 6, z: 6, w: 44, d: 32 }, entrance: { side: 's', at: 28 } });

const start: RoomType[] = ['gp', 'deflation', 'pharmacy'], second: RoomType[] = [...start, 'salon', 'wash', 'toilet'], third: RoomType[] = [...second, 'thaw', 'staffroom'], fourth: RoomType[] = [...third, 'scanner', 'training'];
const ill1: Illness[] = ['patient_balloon', 'patient_spaghetti', 'patient_rainbow'], ill2: Illness[] = [...ill1, 'patient_flower', 'patient_jam', 'patient_spots'], ill3: Illness[] = [...ill2, 'patient_nose', 'patient_ice', 'patient_cloud'], ill4: Illness[] = [...ill3, 'patient_bunny'];
export const LEVELS: Level[] = [
  { id: 1, name: 'Η πρώτη μέρα', intro: 'Άνοιξε το πρώτο σου νοσοκομείο και κάνε τον κόσμο καλά!', money: 10000, arrivals: 7, goals: [{ kind: 'cured', n: 40 }, { kind: 'money', n: 12000 }, { kind: 'reputation', n: 60 }], loseAt: 0,
    rooms: start, research: [], illnesses: ill1, happenings: [], stars: [15, 22] },
  { id: 2, name: 'Μακαρόνια με μαρμελάδα', intro: 'Μαλλιά από μακαρόνια και μαρμελάδα παντού! Φτιάξε κομμωτήριο και πλυντήριο. Και μην ξεχάσεις τις τουαλέτες!', money: 12000, arrivals: 7, goals: [{ kind: 'cured', n: 60 }, { kind: 'money', n: 14000 }, { kind: 'reputation', n: 65 }], loseAt: 0,
    rooms: second, research: [], illnesses: ill2, happenings: [], stars: [17, 25] },
  { id: 3, name: 'Κρύο, καιρός για κακάο', intro: 'Ήρθαν παγάκια και συννεφάκια! Τα μηχανήματα χαλάνε, γι’ αυτό πάρε επιστάτη. Και άσε το προσωπικό να ξεκουράζεται.', money: 13000, arrivals: 7.5, goals: [{ kind: 'cured', n: 75 }, { kind: 'money', n: 15000 }, { kind: 'reputation', n: 65 }], loseAt: 0,
    rooms: third, research: [], illnesses: ill3, happenings: [], wear: true, stars: [18, 27] },
  { id: 4, name: 'Νίνο νίνο, επείγον!', intro: 'Ο σαρωτής βλέπει ακόμα και τα γαργαλητά. Στη Σχολή το προσωπικό παίρνει αστέρια. Και άκου: έρχεται ασθενοφόρο!', money: 15000, arrivals: 8, goals: [{ kind: 'cured', n: 90 }, { kind: 'money', n: 17000 }, { kind: 'reputation', n: 70 }], loseAt: 0,
    rooms: fourth, research: [], illnesses: ill4, happenings: ['emergency'], wear: true, map: bigMap(), stars: [19, 28] },
  { id: 5, name: 'Μπιπ μπιπ, μια ιδέα!', intro: 'Ένας ασθενής λέει μόνο «μπιπ». Βάλε γιατρό στο Εργαστήριο Ιδεών, για να βρει πώς φτιάχνεται το Συνεργείο Ρομπότ!', money: 16000, arrivals: 8, goals: [{ kind: 'cured', n: 110 }, { kind: 'money', n: 18000 }, { kind: 'reputation', n: 70 }, { kind: 'research', n: 1 }], loseAt: 0,
    rooms: [...fourth, 'research'], research: ['workshop'], illnesses: ALL_ILLNESSES, happenings: ['epidemic', 'emergency'], wear: true, map: bigMap(), stars: [20, 30] },
  { id: 6, name: 'Το πιο τρελό νοσοκομείο', intro: 'Όλα μαζί, όλα ανοιχτά! Έρχεται και μια πολύ σπουδαία επίσκεψη, γι’ αυτό κράτα το λαμπερό!', money: 18000, arrivals: 9, goals: [{ kind: 'cured', n: 120 }, { kind: 'money', n: 22000 }, { kind: 'reputation', n: 75 }], loseAt: 0,
    rooms: ALL_ROOMS, research: [], illnesses: ALL_ILLNESSES, happenings: ['vip', 'emergency', 'epidemic'], wear: true, map: bigMap(), stars: [21, 31] },
];
export const levelOf = (s: GameState): Level | null => LEVELS.find((l) => l.id === s.level?.id) ?? null;
/** How far a goal is; `now` may pass `n`. */
export const progress = (s: GameState, g: Goal): number => (g.kind === 'cured' ? s.stats.cured : g.kind === 'money' ? s.money ?? 0 : g.kind === 'research' ? levelOf(s)?.research.filter((t) => s.rooms.some((r) => r.type === t)).length ?? 0 : Math.floor(s.reputation));
