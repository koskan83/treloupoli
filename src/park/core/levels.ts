import type { AttractionType, ParkCommand, ParkMap, ParkState, Rot } from './types.ts';
import { SCENERY, START_MONEY, isRide } from './catalog.ts';

/** Every level has one goal. turns = rides that people had, happy = visitors who went home happy, rides / shops = different ones that somebody has used. */
export type ParkGoal = { kind: 'turns' | 'happy' | 'money' | /** taken for tickets and at the stands */ 'earned' | 'rating' | 'rides' | 'shops' | /** kinds of flowers, trees and so on */ 'pretty'; n: number };
/** what a lesson shows step by step; the words are in ui/hints.ts */
export type Lesson = 'ride' | 'shops' | 'tidy' | 'pretty' | 'money';
export interface ParkLevel { /** stays the same for ever, for saves and stars; the number the player sees is parkLevelNo */ id: number; name: string; /** one or two short sentences for a child */ intro: string; money: number; /** visitors per minute at rating 50 */ arrivals: number; goal: ParkGoal; /** lost when the rating falls to this */ loseAt: number;
  /** minutes for 3 and for 2 stars; slower = 1 */ stars: [number, number];
  lesson?: Lesson; /** without it: the whole park */ map?: ParkMap; /** stands there from the start */ ready?: ParkCommand[] }
/** Visitors per minute in the free park */
export const FREE_ARRIVALS = 14;
/** Small park of 36 x 26 cells for the first lessons. */
const smallPark = (): ParkMap => ({ w: 48, d: 42, area: { x: 6, z: 6, w: 36, d: 26 }, gate: { side: 's', at: 24 } });
const road = (x: number, z: number, w: number, d: number): ParkCommand => ({ type: 'buildPath', tiles: Array.from({ length: w * d / 4 }, (_, i): [number, number] => [x + (i % (w / 2)) * 2, z + Math.floor(i / (w / 2)) * 2]) });
const one = (what: AttractionType, x: number, z: number, rot: Rot = 0): ParkCommand => ({ type: 'buildAttraction', what, x, z, rot });
/** A street from the gate, a carousel at its end; with `shops` also three of them along the way. */
const street = (shops: boolean): ParkCommand[] => [road(24, 18, 2, 10), road(14, 18, 22, 2), one('carousel', 14, 8), ...(shops ? [one('popcorn', 14, 20, 2), one('lemonade', 18, 20, 2), one('toilets', 28, 20, 2)] : [])];

/** In the order they are played. */
export const PARK_LEVELS: ParkLevel[] = [
  { id: 11, name: 'Το πρώτο καρουζέλ', intro: 'Στρώσε ένα μονοπάτι από την πύλη, βάλε ένα καρουζέλ και άφησε τον κόσμο να ανέβει!', money: 5000, arrivals: 12, goal: { kind: 'turns', n: 12 }, loseAt: -1, stars: [4, 7], lesson: 'ride', map: smallPark() },
  { id: 12, name: 'Πεινάμε και διψάμε!', intro: 'Οι βόλτες ανοίγουν την όρεξη. Βάλε ποπ κορν, λεμονάδες και τουαλέτες δίπλα στο μονοπάτι!', money: 3500, arrivals: 14, goal: { kind: 'shops', n: 3 }, loseAt: -1, stars: [5, 8], lesson: 'shops', map: smallPark(), ready: street(false) },
  { id: 13, name: 'Λάμπει το πάρκο', intro: 'Πέφτουν χαρτάκια και τα παιχνίδια κουράζονται. Πάρε καθαριστή και μηχανικό, βάλε κάδους και κάνε τον κόσμο χαρούμενο!', money: 3000, arrivals: 14, goal: { kind: 'happy', n: 15 }, loseAt: -1, stars: [7, 10], lesson: 'tidy', map: smallPark(), ready: street(true) },
  { id: 15, name: 'Λουλούδια παντού', intro: 'Ένα όμορφο πάρκο κάνει τον κόσμο να χαμογελά. Στόλισέ το με λουλούδια, δέντρα και ό,τι άλλο σου αρέσει!', money: 2500, arrivals: 14, goal: { kind: 'pretty', n: 4 }, loseAt: -1, stars: [4, 7], lesson: 'pretty', map: smallPark(), ready: street(true) },
  { id: 14, name: 'Ο κουμπαράς του πάρκου', intro: 'Κάθε βόλτα και κάθε ποπ κορν φέρνει χρήματα. Διάλεξε όποιο παιχνίδι θέλεις, και γέμισε τον κουμπαρά!', money: 6500, arrivals: 16, goal: { kind: 'earned', n: 500 }, loseAt: -1, stars: [7, 11], lesson: 'money', map: smallPark(), ready: street(true).filter((c) => c.type !== 'buildAttraction' || c.what !== 'carousel') },
  { id: 1, name: 'Το πρώτο μας πάρκο', intro: 'Τα έμαθες όλα! Φτιάξε ένα μεγάλο πάρκο από την αρχή και κάνε τους επισκέπτες να γελάσουν.', money: START_MONEY, arrivals: 14,
    goal: { kind: 'happy', n: 70 }, loseAt: 5, stars: [13, 20] },
  { id: 3, name: 'Το πιο όμορφο πάρκο', intro: 'Λουλούδια, καθαρά μονοπάτια, πολλά παιχνίδια και χαρούμενα πρόσωπα. Φτάσε τον πιο ψηλό βαθμό!', money: 16000, arrivals: 15,
    goal: { kind: 'rating', n: 85 }, loseAt: 5, stars: [17, 25] },
  { id: 2, name: 'Απ’ όλα έχει το πάρκο', intro: 'Καρουζέλ, ρόδα, φλιτζανάκια, πειρατικό και συγκρουόμενα. Βάλε όσα περισσότερα μπορείς!', money: 15000, arrivals: 14,
    goal: { kind: 'rides', n: 4 }, loseAt: 5, stars: [19, 28] },
  { id: 4, name: 'Γιορτή στο πάρκο', intro: 'Όλοι έμαθαν για το πάρκο σου και έρχονται μαζί. Κράτα τις ουρές μικρές και τον κόσμο χαρούμενο!', money: 13000, arrivals: 17, goal: { kind: 'happy', n: 200 }, loseAt: 5, stars: [22, 31] },
  { id: 5, name: 'Και τα πέντε!', intro: 'Πέντε μεγάλα παιχνίδια θέλουν πολλά χρήματα. Μάζεψε, χτίσε και μην αφήσεις τίποτα χαλασμένο!', money: 16000, arrivals: 17, goal: { kind: 'rides', n: 5 }, loseAt: 5, stars: [26, 36] },
];
export const parkLevelOf = (s: ParkState): ParkLevel | null => PARK_LEVELS.find((l) => l.id === s.level?.id) ?? null;
/** The number the player sees. */
export const parkLevelNo = (id: number): number => PARK_LEVELS.findIndex((l) => l.id === id) + 1;
const used = (s: ParkState, ride: boolean): number => new Set(s.attractions.filter((a) => isRide(a.type) === ride && a.open && a.served > 0).map((a) => a.type)).size;
/** How far a goal is; `now` may pass `n`. */
export const parkProgress = (s: ParkState, g: ParkGoal): number => (g.kind === 'happy' ? s.stats.happyLeft : g.kind === 'money' ? s.money ?? 0 : g.kind === 'earned' ? s.attractions.reduce((n, a) => n + a.earned, 0) : g.kind === 'pretty' ? new Set(s.scenery.filter((i) => SCENERY[i.type].beauty >= 0.3).map((i) => i.type)).size : g.kind === 'turns' ? s.stats.rides : g.kind === 'rides' || g.kind === 'shops' ? used(s, g.kind === 'rides') : Math.floor(s.rating));

/** Park of 56 x 42 cells with a gate in the south fence and a small square with the way to the map edge outside it. */
export const parkMap = (): ParkMap => ({ w: 68, d: 58, area: { x: 6, z: 6, w: 56, d: 42 }, gate: { side: 's', at: 34 } });
