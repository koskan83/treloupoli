import type { AttractionType, HappeningKind, ParkCommand, ParkMap, ParkState, Rot, Season } from './types.ts';
import { ATTRACTIONS, SCENERY, START_MONEY, isRide } from './catalog.ts';
import { BEACH, FESTIVAL, NIGHT, RAILS, SEASON, WOOD } from './levels-more.ts';

/** Every level has one goal. turns = rides that people had, happy = visitors who went home happy, rides / shops = different ones that somebody has used. */
export type ParkGoal = { kind: 'turns' | 'happy' | 'money' | /** taken for tickets and at the stands */ 'earned' | 'rating' | 'rides' | 'shops' | /** kinds of flowers, trees and so on */ 'pretty' | /** how many of them the player has put there */ 'decor' | /** things sold at the stands */ 'sold' | /** rides on coasters */ 'coaster' | /** visitors at one time */ 'crowd'; n: number };
/** what a lesson shows step by step; the words are in ui/hints.ts */
export type Lesson = 'ride' | 'shops' | 'tidy' | 'pretty' | 'money' | 'coaster';
export interface ParkLevel { /** stays the same for ever, for saves and stars; the number the player sees is parkLevelNo */ id: number; name: string; /** one or two short sentences for a child */ intro: string; money: number; /** visitors per minute at rating 50 */ arrivals: number; goal: ParkGoal; /** lost when the rating falls to this */ loseAt: number;
  /** minutes for 3 and for 2 stars; slower = 1 */ stars: [number, number];
  lesson?: Lesson; /** without it: the whole park */ map?: ParkMap; /** stands there from the start */ ready?: ParkCommand[];
  /** only these can be built */ only?: AttractionType[]; /** at the start; without it 40 */ rating?: number; /** so many wrappers and cups lie about */ litter?: number; /** played by night */ evening?: boolean;
  /** with the newer rides, weather and happenings (days.ts) */ fresh?: true; /** all the time; without it they follow each other */ season?: Season; happenings?: HappeningKind[] }
/** Visitors per minute in the free park */
export const FREE_ARRIVALS = 14;
/** Small park of 36 x 26 cells for the first lessons. */
const smallPark = (): ParkMap => ({ w: 48, d: 42, area: { x: 6, z: 6, w: 36, d: 26 }, gate: { side: 's', at: 24 } });
const road = (x: number, z: number, w: number, d: number): ParkCommand => ({ type: 'buildPath', tiles: Array.from({ length: w * d / 4 }, (_, i): [number, number] => [x + (i % (w / 2)) * 2, z + Math.floor(i / (w / 2)) * 2]) });
const one = (what: AttractionType, x: number, z: number, rot: Rot = 0): ParkCommand => ({ type: 'buildAttraction', what, x, z, rot });
/** A street from the gate, a carousel at its end; with `shops` also three of them along the way. */
const street = (shops: boolean): ParkCommand[] => [road(24, 18, 2, 10), road(14, 18, 22, 2), one('carousel', 14, 8), ...(shops ? [one('popcorn', 14, 20, 2), one('lemonade', 18, 20, 2), one('toilets', 28, 20, 2)] : [])];

const FIRST: ParkLevel[] = [
  { id: 11, name: 'Το πρώτο καρουζέλ', intro: 'Στρώσε ένα μονοπάτι από την πύλη, βάλε ένα καρουζέλ και άφησε τον κόσμο να ανέβει!', money: 5000, arrivals: 12, goal: { kind: 'turns', n: 12 }, loseAt: -1, stars: [4, 7], lesson: 'ride', map: smallPark() },
  { id: 12, name: 'Πεινάμε και διψάμε!', intro: 'Οι βόλτες ανοίγουν την όρεξη. Βάλε ποπ κορν, λεμονάδες και τουαλέτες δίπλα στο μονοπάτι!', money: 3500, arrivals: 14, goal: { kind: 'shops', n: 3 }, loseAt: -1, stars: [5, 8], lesson: 'shops', map: smallPark(), ready: street(false) },
  { id: 13, name: 'Λάμπει το πάρκο', intro: 'Πέφτουν χαρτάκια και τα παιχνίδια κουράζονται. Πάρε καθαριστή και μηχανικό, βάλε κάδους και κάνε τον κόσμο χαρούμενο!', money: 3000, arrivals: 14, goal: { kind: 'happy', n: 15 }, loseAt: -1, stars: [7, 10], lesson: 'tidy', map: smallPark(), ready: street(true) },
  { id: 15, name: 'Λουλούδια παντού', intro: 'Ένα όμορφο πάρκο κάνει τον κόσμο να χαμογελά. Στόλισέ το με λουλούδια, δέντρα και ό,τι άλλο σου αρέσει!', money: 2500, arrivals: 14, goal: { kind: 'pretty', n: 4 }, loseAt: -1, stars: [4, 7], lesson: 'pretty', map: smallPark(), ready: street(true) },
  { id: 14, name: 'Ο κουμπαράς του πάρκου', intro: 'Κάθε βόλτα και κάθε ποπ κορν φέρνει χρήματα. Διάλεξε όποιο παιχνίδι θέλεις, και γέμισε τον κουμπαρά!', money: 6500, arrivals: 16, goal: { kind: 'earned', n: 1000 }, loseAt: -1, stars: [7, 11], lesson: 'money', map: smallPark(), ready: street(true).filter((c) => c.type !== 'buildAttraction' || c.what !== 'carousel') },
  { id: 16, name: 'Το πρώτο τρενάκι', intro: 'Τσουφ τσουφ! Διάλεξε ένα έτοιμο τρενάκι, βάλε την είσοδό του δίπλα στο μονοπάτι και άκου τις χαρούμενες φωνές!', money: 9000, arrivals: 16, goal: { kind: 'coaster', n: 12 }, loseAt: -1, stars: [6, 9], lesson: 'coaster', ready: [road(34, 24, 2, 20), road(18, 24, 34, 2), one('carousel', 18, 14), one('popcorn', 24, 26, 2), one('lemonade', 42, 26, 2)] },
  { id: 1, name: 'Το πρώτο μας πάρκο', intro: 'Τα έμαθες όλα! Φτιάξε ένα μεγάλο πάρκο από την αρχή και κάνε τους επισκέπτες να γελάσουν.', money: START_MONEY, arrivals: 14,
    goal: { kind: 'happy', n: 70 }, loseAt: 5, stars: [13, 20] },
  { id: 3, name: 'Το πιο όμορφο πάρκο', intro: 'Λουλούδια, καθαρά μονοπάτια, πολλά παιχνίδια και χαρούμενα πρόσωπα. Φτάσε τον πιο ψηλό βαθμό!', money: 16000, arrivals: 15,
    goal: { kind: 'rating', n: 85 }, loseAt: 5, stars: [17, 25] },
  { id: 2, name: 'Απ’ όλα έχει το πάρκο', intro: 'Καρουζέλ, ρόδα, φλιτζανάκια, πειρατικό και συγκρουόμενα. Βάλε όσα περισσότερα μπορείς!', money: 11500, arrivals: 14,
    goal: { kind: 'rides', n: 4 }, loseAt: 5, stars: [19, 28] },
  { id: 4, name: 'Γιορτή στο πάρκο', intro: 'Όλοι έμαθαν για το πάρκο σου και έρχονται μαζί. Κράτα τις ουρές μικρές και τον κόσμο χαρούμενο!', money: 13000, arrivals: 17, goal: { kind: 'happy', n: 200 }, loseAt: 5, stars: [22, 31] },
  { id: 5, name: 'Και τα πέντε!', intro: 'Πέντε μεγάλα παιχνίδια θέλουν πολλά χρήματα. Μάζεψε, χτίσε και μην αφήσεις τίποτα χαλασμένο!', money: 10000, arrivals: 17, goal: { kind: 'rides', n: 5 }, loseAt: 5, stars: [26, 36] },
];
/** Places on the map of levels, in the order they are played. */
export interface ParkChapter { name: string; about: string; levels: ParkLevel[] }
export const PARK_CHAPTERS: ParkChapter[] = [
  { name: 'Μαθαίνουμε', about: 'Μικρά μαθήματα, ένα πράγμα τη φορά', levels: FIRST.filter((l) => l.lesson) },
  { name: 'Το πρώτο πάρκο', about: 'Τώρα εσύ! Κάθε πίστα και λίγο πιο δύσκολη', levels: FIRST.filter((l) => !l.lesson) },
  { name: 'Το δάσος', about: 'Παιχνίδια κρυμμένα ανάμεσα στα δέντρα', levels: WOOD },
  { name: 'Η παραλία', about: 'Παγωτά, πειρατές και κάστρα στην άμμο', levels: BEACH },
  { name: 'Οι ράγες', about: 'Τρενάκια για μικρούς και για τολμηρούς', levels: RAILS },
  { name: 'Τα φώτα της νύχτας', about: 'Όλα λάμπουν όταν βραδιάζει', levels: NIGHT },
  { name: 'Τέσσερις εποχές', about: 'Βροχή, ζέστη, χιόνι και καινούρια παιχνίδια', levels: SEASON },
  { name: 'Το μεγάλο φεστιβάλ', about: 'Για πολύ έμπειρους διευθυντές', levels: FESTIVAL },
];
/** In the order they are played. */
export const PARK_LEVELS: ParkLevel[] = PARK_CHAPTERS.flatMap((c) => c.levels);
/** The endless game: rounds instead of an end, each with its own goal and more visitors. It is no part of PARK_LEVELS: no number, no stars, only a record. */
export const PARK_ENDLESS = 100;
/** Only things that are counted and never go back, so that nothing the player takes down can spoil a round. */
const roundGoal = (r: number): ParkGoal => (r % 4 === 1 ? { kind: 'happy', n: 15 + 10 * r } : r % 4 === 2 ? { kind: 'turns', n: 30 + 15 * r } : r % 4 === 3 ? { kind: 'sold', n: 30 + 20 * r } : { kind: 'coaster', n: 20 + 10 * r });
const makeRound = (r: number): ParkLevel => ({ id: PARK_ENDLESS, name: `Γύρος ${r}`, intro: r === 1 ? 'Κάθε γύρος φέρνει περισσότερο κόσμο. Ως πού θα φτάσεις;' : '', money: START_MONEY, arrivals: Math.min(30, 13 + r), goal: roundGoal(r), loseAt: 5, stars: [0, 0] });
let round: ParkLevel | null = null, roundNo = 0;
/** One round of the endless game. Asked for many times a second, so the last one is kept. */
export const parkRound = (r: number): ParkLevel => { if (!round || roundNo !== r) { round = makeRound(r); roundNo = r; } return round; };
/** given at the start of round `r` for the one before it */
export const parkGift = (r: number): number => Math.min(5000, 750 + 250 * r);
/** Points of the endless game: 10 for everybody who goes home happy, 1 for every ride, and 100, 200, 300 … for the rounds done. */
export const parkPoints = (s: ParkState): number => { const r = s.level?.round ?? 1; return 10 * s.stats.happyLeft + s.stats.rides + 50 * r * (r - 1); };
export const findParkLevel = (id: number | undefined, r = 1): ParkLevel | undefined => (id === PARK_ENDLESS ? parkRound(r) : PARK_LEVELS.find((l) => l.id === id));
export const parkLevelOf = (s: ParkState): ParkLevel | null => findParkLevel(s.level?.id, s.level?.round) ?? null;
/** The number the player sees. */
export const parkLevelNo = (id: number): number => PARK_LEVELS.findIndex((l) => l.id === id) + 1;
/** May this be built in this level? */
export const allowed = (s: ParkState, t: AttractionType): boolean => { const l = parkLevelOf(s); return l?.only?.includes(t) ?? (!l || !!l.fresh || l.id === PARK_ENDLESS || !NEWER.includes(t)); };
/** Came later than most levels, whose goals and times count on the first six: there they are not for sale. */
export const NEWER: readonly AttractionType[] = ['drop_tower', 'flume', 'haunted', 'park_train'];
export const ridesHere = (s: ParkState): number => (Object.keys(ATTRACTIONS) as AttractionType[]).filter((t) => isRide(t) && allowed(s, t)).length;
const used = (s: ParkState, ride: boolean): number => new Set(s.attractions.filter((a) => isRide(a.type) === ride && a.open && a.served > 0).map((a) => a.type)).size;
/** How far a goal is; `now` may pass `n`. A round of the endless game counts from its own beginning. */
export const parkProgress = (s: ParkState, g: ParkGoal): number => (g.kind === 'happy' ? s.stats.happyLeft - (s.level?.base?.happy ?? 0) : g.kind === 'money' ? s.money ?? 0 : g.kind === 'earned' ? s.attractions.reduce((n, a) => n + a.earned, 0) : g.kind === 'pretty' ? new Set(s.scenery.filter((i) => SCENERY[i.type].beauty >= 0.3).map((i) => i.type)).size : g.kind === 'turns' ? s.stats.rides - (s.level?.base?.turns ?? 0) : g.kind === 'crowd' ? s.stats.peak : g.kind === 'sold' || g.kind === 'coaster' ? (s.stats[g.kind] ?? 0) - (s.level?.base?.[g.kind] ?? 0) : g.kind === 'decor' ? Math.max(0, s.scenery.filter((i) => SCENERY[i.type].beauty >= 0.3).length - (parkLevelOf(s)?.ready?.filter((c) => c.type === 'placeScenery').length ?? 0)) : g.kind === 'rides' || g.kind === 'shops' ? used(s, g.kind === 'rides') : Math.floor(s.rating));

/** Park of 56 x 42 cells with a gate in the south fence and a small square with the way to the map edge outside it. */
export const parkMap = (): ParkMap => ({ w: 68, d: 58, area: { x: 6, z: 6, w: 56, d: 42 }, gate: { side: 's', at: 34 } });
