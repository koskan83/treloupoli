import type { Door, GameMap, GameState, HappeningKind, Illness, ItemType, Rect, RoomType, StaffRole } from './types.ts';
import { ALL_ILLNESSES, ALL_ROOMS } from './catalog.ts';
import { CITY, ISLAND, MOUNTAIN, TOWN } from './levels-more.ts';

/** Something that must stand; `by` = and this person at work there. */
export interface Need { make: 'desk' | 'land' | RoomType | Cosy; by?: StaffRole }
/** things for the waiting corner */
export type Cosy = Extract<ItemType, 'bench' | 'water_cooler' | 'plant_big'>;
export const isCosy = (v: string): v is Cosy => v === 'bench' || v === 'water_cooler' || v === 'plant_big';
/** Every level has one goal. */
export type Goal = { kind: 'cured' | 'money' | 'reputation' | /** rooms found by research and built */ 'research' | /** emergencies, epidemics and visits that went well */ 'handled' | /** staff with three stars */ 'trained'; n: number } | { kind: 'look'; /** cured of this illness */ look: Illness; n: number } | { kind: 'build'; /** counted together: each thing, and each person in it */ n: number; say: string; what: Need[] };
const build = (say: string, ...what: Need[]): Goal => ({ kind: 'build', n: what.reduce((n, w) => n + (w.by ? 2 : 1), 0), say, what });
export interface Level { /** stays the same for ever, for saves and stars; the number the player sees is levelNo */ id: number; name: string; /** one or two short sentences for a child */ intro: string; money: number; /** patients per minute at reputation 50 */ arrivals: number; goal: Goal; /** lost when reputation falls to this */ loseAt: number;
  /** rooms open from the start / to be found by research, in order */ rooms: RoomType[]; research: RoomType[]; illnesses: Illness[]; happenings: HappeningKind[];
  /** machines wear out */ wear?: boolean; /** without it: the default map */ map?: GameMap; /** at the start; without it 50 */ reputation?: number; /** played by night */ evening?: boolean; /** a short first lesson */ lesson?: boolean;
  /** stands there from the start, with staff */ ready?: { desk: [number, number]; rooms: [RoomType, Rect, Door][]; staff: StaffRole[] };
  /** minutes for 3 and for 2 stars; slower = 1 */ stars: [number, number] }

/** Building of 44 x 32 cells for many rooms, entrance in the south wall. */
export const bigMap = (): GameMap => ({ w: 56, d: 46, building: { x: 6, z: 6, w: 44, d: 32 }, entrance: { side: 's', at: 28 } });

/** Small buildings for the first lessons: three small rooms in a row and the reception, or only two. */
const smallMap = (): GameMap => ({ w: 36, d: 30, building: { x: 6, z: 6, w: 24, d: 16 }, entrance: { side: 's', at: 18 } });
const tinyMap = (): GameMap => ({ w: 28, d: 28, building: { x: 6, z: 6, w: 16, d: 14 }, entrance: { side: 's', at: 14 } });
const plot = (type: RoomType, x: number): [RoomType, Rect, Door] => [type, { x, z: 6, w: 8, d: 6 }, { side: 's', at: x + 4 }];

const start: RoomType[] = ['gp', 'deflation', 'pharmacy'], second: RoomType[] = [...start, 'salon', 'wash', 'toilet'], third: RoomType[] = [...second, 'thaw', 'staffroom'], fourth: RoomType[] = [...third, 'scanner', 'training'];
const ill1: Illness[] = ['patient_balloon', 'patient_spaghetti', 'patient_rainbow'], ill2: Illness[] = [...ill1, 'patient_flower', 'patient_jam', 'patient_spots'], ill3: Illness[] = [...ill2, 'patient_nose', 'patient_ice', 'patient_cloud'], ill4: Illness[] = [...ill3, 'patient_bunny'];
const FIRST: Level[] = [
  { id: 11, name: 'Καλώς ήρθατε!', intro: 'Κάθε νοσοκομείο αρχίζει με μια ρεσεψιόν. Βάλε μία και πάρε κάποιον να χαιρετά τον κόσμο!', money: 2000, arrivals: 6, goal: build('Στήσε τη ρεσεψιόν', { make: 'desk', by: 'receptionist' }), loseAt: -1,
    rooms: [], research: [], illnesses: ['patient_balloon'], happenings: [], stars: [3, 6], lesson: true, map: tinyMap() },
  { id: 12, name: 'Το πρώτο ιατρείο', intro: 'Εδώ ο γιατρός βρίσκει τι έχει ο καθένας. Χτίσε ένα ιατρείο και πάρε έναν γιατρό!', money: 3500, arrivals: 6, goal: build('Χτίσε ιατρείο με γιατρό', { make: 'gp', by: 'doctor' }), loseAt: -1,
    rooms: ['gp'], research: [], illnesses: ['patient_balloon'], happenings: [], stars: [3, 6], lesson: true, map: tinyMap(), ready: { desk: [12, 14], rooms: [], staff: ['receptionist'] } },
  { id: 13, name: 'Φουσκωμένα κεφάλια', intro: 'Κεφάλια σαν μπαλόνια! Χτίσε την Αίθουσα Ξεφουσκώματος, πάρε μια νοσοκόμα και κάνε τους καλά.', money: 4000, arrivals: 7, goal: { kind: 'cured', n: 6 }, loseAt: -1,
    rooms: ['gp', 'deflation'], research: [], illnesses: ['patient_balloon'], happenings: [], stars: [5, 8], lesson: true, map: tinyMap(), ready: { desk: [12, 14], rooms: [plot('gp', 6)], staff: ['receptionist', 'doctor'] } },
  { id: 14, name: 'Ο κουμπαράς', intro: 'Κάθε ασθενής που γίνεται καλά αφήνει χρήματα. Χτίσε ένα φαρμακείο, πάρε μια νοσοκόμα και γέμισε τον κουμπαρά!', money: 5000, arrivals: 8, goal: { kind: 'money', n: 6000 }, loseAt: -1,
    rooms: start, research: [], illnesses: ill1, happenings: [], stars: [6, 9], lesson: true, map: smallMap(), ready: { desk: [16, 15], rooms: [plot('gp', 6)], staff: ['receptionist', 'doctor'] } },
  { id: 16, name: 'Μια ζεστή γωνιά', intro: 'Όποιος περιμένει, θέλει να κάθεται και να πίνει νερό. Βάλε πάγκο, ψύκτη νερού και ένα φυτό!', money: 1500, arrivals: 8, goal: build('Φτιάξε μια γωνιά για όσους περιμένουν', { make: 'bench' }, { make: 'water_cooler' }, { make: 'plant_big' }), loseAt: -1,
    rooms: start, research: [], illnesses: ill1, happenings: [], stars: [3, 6], lesson: true, map: smallMap(), ready: { desk: [16, 15], rooms: [plot('gp', 6), plot('deflation', 14), plot('pharmacy', 22)], staff: ['receptionist', 'doctor', 'nurse', 'nurse'] } },
  { id: 15, name: 'Δεν χωράμε!', intro: 'Το νοσοκομείο γέμισε. Αγόρασε χώρο δίπλα του και χτίσε εκεί ένα φαρμακείο!', money: 6000, arrivals: 7, goal: build('Μεγάλωσε το νοσοκομείο και χτίσε φαρμακείο', { make: 'land' }, { make: 'pharmacy', by: 'nurse' }), loseAt: -1,
    rooms: start, research: [], illnesses: ill1, happenings: [], stars: [4, 7], lesson: true, map: tinyMap(), ready: { desk: [12, 14], rooms: [plot('gp', 6), plot('deflation', 14)], staff: ['receptionist', 'doctor', 'nurse'] } },
  { id: 1, name: 'Η πρώτη μέρα', intro: 'Τα έμαθες όλα! Άνοιξε το δικό σου νοσοκομείο από την αρχή και κάνε τον κόσμο καλά.', money: 10000, arrivals: 7, goal: { kind: 'cured', n: 30 }, loseAt: 0,
    rooms: start, research: [], illnesses: ill1, happenings: [], stars: [11, 17] },
  { id: 2, name: 'Μακαρόνια με μαρμελάδα', intro: 'Μαλλιά από μακαρόνια και μαρμελάδα παντού! Φτιάξε κομμωτήριο και πλυντήριο. Και μην ξεχάσεις τις τουαλέτες!', money: 12000, arrivals: 7, goal: { kind: 'money', n: 13000 }, loseAt: 0,
    rooms: second, research: [], illnesses: ill2, happenings: [], stars: [17, 25] },
  { id: 3, name: 'Κρύο, καιρός για κακάο', intro: 'Ήρθαν παγάκια και συννεφάκια! Τα μηχανήματα χαλάνε, γι’ αυτό πάρε επιστάτη. Και άσε το προσωπικό να ξεκουράζεται.', money: 13000, arrivals: 7.5, goal: { kind: 'cured', n: 85 }, loseAt: 0,
    rooms: third, research: [], illnesses: ill3, happenings: [], wear: true, stars: [17, 26] },
  { id: 4, name: 'Νίνο νίνο, επείγον!', intro: 'Ο σαρωτής βλέπει ακόμα και τα γαργαλητά. Στη Σχολή το προσωπικό παίρνει αστέρια. Και άκου: έρχεται ασθενοφόρο!', money: 15000, arrivals: 8, goal: { kind: 'cured', n: 110 }, loseAt: 0,
    rooms: fourth, research: [], illnesses: ill4, happenings: ['emergency'], wear: true, map: bigMap(), stars: [18, 27] },
  { id: 5, name: 'Μπιπ μπιπ, μια ιδέα!', intro: 'Ένας ασθενής λέει μόνο «μπιπ». Βάλε γιατρό στο Εργαστήριο Ιδεών, για να βρει πώς φτιάχνεται το Συνεργείο Ρομπότ!', money: 13000, arrivals: 8, goal: { kind: 'research', n: 1 }, loseAt: 0,
    rooms: [...fourth, 'research'], research: ['workshop'], illnesses: ALL_ILLNESSES, happenings: ['epidemic', 'emergency'], wear: true, map: bigMap(), stars: [19, 28] },
  { id: 6, name: 'Το πιο τρελό νοσοκομείο', intro: 'Όλα μαζί, όλα ανοιχτά! Έρχεται και μια πολύ σπουδαία επίσκεψη, γι’ αυτό κράτα το λαμπερό!', money: 18000, arrivals: 9, goal: { kind: 'cured', n: 160 }, loseAt: 0,
    rooms: ALL_ROOMS, research: [], illnesses: ALL_ILLNESSES, happenings: ['vip', 'emergency', 'epidemic'], wear: true, map: bigMap(), stars: [22, 32] },
  { id: 7, name: 'Από λίγα, πολλά', intro: 'Ο κουμπαράς είναι σχεδόν άδειος και ο κόσμος πολύς. Διάλεξε με προσοχή τι θα χτίσεις πρώτο!', money: 9000, arrivals: 10, goal: { kind: 'cured', n: 180 }, loseAt: 0,
    rooms: ALL_ROOMS, research: [], illnesses: ALL_ILLNESSES, happenings: ['emergency', 'epidemic', 'vip'], wear: true, map: bigMap(), stars: [28, 38] },
  { id: 8, name: 'Ο μεγάλος χαμός', intro: 'Όλη η πόλη αρρώστησε μαζί! Χρειάζεσαι πολλά δωμάτια, πολύ προσωπικό και γρήγορα χέρια.', money: 20000, arrivals: 13, goal: { kind: 'cured', n: 300 }, loseAt: 0,
    rooms: ALL_ROOMS, research: [], illnesses: ALL_ILLNESSES, happenings: ['epidemic', 'emergency', 'vip'], wear: true, map: bigMap(), stars: [30, 42] },
];
/** Places on the map of levels, in the order they are played. */
export interface Chapter { name: string; about: string; levels: Level[] }
export const CHAPTERS: Chapter[] = [
  { name: 'Μαθαίνουμε', about: 'Μικρά μαθήματα, ένα πράγμα τη φορά', levels: FIRST.filter((l) => l.lesson) },
  { name: 'Το πρώτο νοσοκομείο', about: 'Τώρα εσύ! Κάθε πίστα και λίγο πιο δύσκολη', levels: FIRST.filter((l) => !l.lesson) },
  { name: 'Η μικρή πόλη', about: 'Γιορτές, τσίρκο και νυχτερινές βάρδιες', levels: TOWN },
  { name: 'Το νησί', about: 'Ήλιος, άμμος και πολλή μαρμελάδα', levels: ISLAND },
  { name: 'Το χιονισμένο βουνό', about: 'Φόρα σκουφάκι: εδώ όλοι παγώνουν', levels: MOUNTAIN },
  { name: 'Η μεγάλη πόλη', about: 'Για πολύ έμπειρους διευθυντές', levels: CITY },
];
/** In the order they are played. */
export const LEVELS: Level[] = CHAPTERS.flatMap((c) => c.levels);
/** The endless game: rounds instead of an end, each with its own goal, more patients and more kinds of illness. It is no part of LEVELS: no number, no stars, only a record. */
export const ENDLESS = 100;
/** in the order they turn up, one more every round */
const PARADE: Illness[] = [...ill4, ...ALL_ILLNESSES.filter((i) => !ill4.includes(i))];
const roundGoal = (r: number): Goal => {
  if (r % 4 === 2) return { kind: 'look', look: PARADE[(r + 1) % PARADE.length], n: 6 + Math.floor(r / 2) }; // the newest one, as long as there are new ones
  if (r % 4 === 0) return { kind: 'handled', n: Math.min(4, r / 4) };
  return { kind: 'cured', n: 10 + 10 * r };
};
const makeRound = (r: number): Level => ({ id: ENDLESS, name: `Γύρος ${r}`, intro: r === 1 ? 'Κάθε γύρος φέρνει περισσότερο κόσμο. Ως πού θα φτάσεις;' : '', money: 10000, arrivals: Math.min(26, 6 + r), goal: roundGoal(r), loseAt: 0,
  rooms: ALL_ROOMS, research: [], illnesses: PARADE.slice(0, r + 2), happenings: r < 3 ? [] : r < 6 ? ['emergency'] : ['emergency', 'epidemic', 'vip'], wear: r > 2, map: bigMap(), stars: [0, 0] });
let round: Level | null = null, roundNo = 0;
/** One round of the endless game. Asked for many times a second, so the last one is kept. */
export const endlessRound = (r: number): Level => { if (!round || roundNo !== r) { round = makeRound(r); roundNo = r; } return round; };
/** given at the start of round `r` for the one before it */
export const roundGift = (r: number): number => Math.min(5000, 750 + 250 * r);
/** Points of the endless game: 10 for everybody cured, 50 for every special moment that went well, and 100, 200, 300 … for the rounds done. */
export const points = (s: GameState): number => { const r = s.level?.round ?? 1; return 10 * s.stats.cured + 50 * (s.stats.handled ?? 0) + 50 * r * (r - 1); };
export const findLevel = (id: number | undefined, r = 1): Level | undefined => (id === ENDLESS ? endlessRound(r) : LEVELS.find((l) => l.id === id));
export const levelOf = (s: GameState): Level | null => findLevel(s.level?.id, s.level?.round) ?? null;
/** What has to be reached now. Without stress there are no emergencies to win, so patients count instead. */
export const goalOf = (s: GameState, l: Level): Goal => (s.calm && l.goal.kind === 'handled' ? { kind: 'cured', n: l.goal.n * 20 } : l.goal);
/** The number the player sees. */
export const levelNo = (id: number): number => LEVELS.findIndex((l) => l.id === id) + 1;
const stands = (s: GameState, { make }: Need): boolean => (make === 'desk' ? s.desks.length > 0 : isCosy(make) ? s.items.some((i) => i.type === make && i.roomId === null) : make === 'land' ? s.map.building.w * s.map.building.d > (levelOf(s)?.map ?? s.map).building.w * (levelOf(s)?.map ?? s.map).building.d : s.rooms.some((r) => r.type === make));
const manned = (s: GameState, { make }: Need): boolean => (make === 'desk' ? s.desks.some((d) => d.staffId !== null) : s.rooms.some((r) => r.type === make && r.staffId !== null));
/** Single steps of a building goal, in order. */
export const steps = (s: GameState, what: Need[]): { need: Need; person: boolean; ok: boolean }[] => what.flatMap((need) => [{ need, person: false, ok: stands(s, need) }, ...(need.by ? [{ need, person: true, ok: manned(s, need) }] : [])]);
/** How far a goal is; `now` may pass `n`. A round of the endless game counts from its own beginning. */
export const progress = (s: GameState, g: Goal): number => (g.kind === 'build' ? steps(s, g.what).filter((v) => v.ok).length : g.kind === 'cured' ? s.stats.cured - (s.level?.base?.cured ?? 0) : g.kind === 'money' ? s.money ?? 0 : g.kind === 'look' ? (s.stats.byIllness[g.look] ?? 0) - (s.level?.base?.byIllness[g.look] ?? 0) : g.kind === 'handled' ? (s.stats.handled ?? 0) - (s.level?.base?.handled ?? 0) : g.kind === 'trained' ? s.people.filter((p) => p.kind === 'staff' && p.skill === 3 && p.activity !== 'leaving').length : g.kind === 'research' ? levelOf(s)?.research.filter((t) => s.rooms.some((r) => r.type === t)).length ?? 0 : Math.floor(s.reputation));
