/** All words of the park. Short and friendly, for a child of 8 and a parent. */
import { I } from './icons';
import { ATTRACTIONS, SAD_LEAVE } from '../core/catalog';
import { worst } from '../../core/catalog';
import type { Attraction, AttractionType, Carry, ParkCheck, ParkLook, ParkPerson, ParkProblem, ParkState, ParkThought, ParkWhy, SceneryType, StaffRole } from '../core/types';
export { euro, whyBubble } from '../../build/texts';

export const ABOUT: Record<AttractionType, string> = {
  carousel: 'Αλογάκια που ανεβοκατεβαίνουν. Αρέσει σε όλους.',
  ferris_wheel: 'Από ψηλά βλέπεις όλο το πάρκο!',
  teacups: 'Γύρω γύρω, ώσπου να ζαλιστεί και το τσάι.',
  pirate_ship: 'Για γενναίους! Κουνάει σαν φουρτούνα.',
  bumper_cars: 'Μπαμ και μπουμ, και όλοι γελάνε.',
  coaster: 'Χτίσε τις ράγες όπως θέλεις εσύ!',
  drop_tower: 'Πάνω αργά αργά… και κάτω μονομιάς!',
  flume: 'Κατεβαίνεις με κορμό και γίνεσαι μούσκεμα!',
  haunted: 'Φαντάσματα που κάνουν μπου και γελάνε.',
  park_train: 'Μια ήσυχη βόλτα με τσαφ τσουφ, για όλους.',
  popcorn: 'Ζεστό και τραγανό, για όποιον πείνασε.',
  ice_cream: 'Τρεις μπάλες, παρακαλώ!',
  lemonade: 'Δροσιά για όποιον διψάει.',
  balloons: 'Ένα μπαλόνι φτιάχνει τη διάθεση.',
  toilets: 'Δωρεάν για όλους, και πολύ χρήσιμες.',
};
export const SCENERY_ABOUT: Record<SceneryType, string> = {
  park_bench: 'Για όσους κουράστηκαν.', park_bin: 'Για να μένει καθαρό το πάρκο.', park_lamp: 'Ανάβει το βράδυ.', flower_bed: 'Ομορφαίνει το πάρκο.',
  park_tree: 'Λίγη δροσιά και σκιά.', fountain: 'Όλοι σταματούν να το δουν!', topiary: 'Ένα ελεφαντάκι από φύλλα.', flag_pole: 'Κυματίζει χαρούμενα.', rainbow: 'Λάμπει ακόμα κι όταν δεν βρέχει!', rocket: 'Έτοιμος για το φεγγάρι!', color_fountain: 'Νερά σε όλα τα χρώματα!', gold_duck: 'Κουάκ! Το πιο σπουδαίο παπάκι.',
};
export const STAFF_WORDS: Record<StaffRole, { about: string; look: ParkLook; one: string }> = {
  cleaner: { about: 'Μαζεύει σκουπίδια και αδειάζει κάδους.', look: 'cleaner', one: 'έναν καθαριστή' },
  mechanic: { about: 'Φτιάχνει ό,τι χαλάει.', look: 'handyman', one: 'έναν μηχανικό' },
  entertainer: { about: 'Κάνει τον κόσμο να γελάει, ακόμα και στην ουρά.', look: 'mascot', one: 'έναν διασκεδαστή' },
};
const NAMES: Record<ParkLook, string[]> = {
  visitor_boy: ['Πετράκης', 'Νικόλας', 'Θανασάκης', 'Μάρκος', 'Στρατής', 'Ορέστης'],
  visitor_girl: ['Ελενίτσα', 'Δάφνη', 'Μυρτώ', 'Κατερίνα', 'Ιόλη', 'Ζωή'],
  visitor_dad: ['Κύριος Μπάμπης', 'Κύριος Λευτέρης', 'Κύριος Στέλιος', 'Κύριος Αντώνης'],
  visitor_grandma: ['Γιαγιά Ευτυχία', 'Γιαγιά Μαριγώ', 'Γιαγιά Κούλα', 'Γιαγιά Φρόσω'],
  cleaner: ['Λαμπίκος', 'Πάστρας', 'Σκουπίδας', 'Φρεσκούλης'],
  handyman: ['Μάστρο-Βίδας', 'Μήτσος Κατσαβίδης', 'Λάκης Σφυράκης', 'Τάκης Μαστοράκης'],
  mascot: ['Χαχανούλης', 'Τρελούλης', 'Ζουζούνης', 'Πομπόμ'],
};
export const personName = (p: ParkPerson): string => { const l = NAMES[p.look] ?? ['Κάποιος']; return l[p.id % l.length]; };
/** "Ρόδα", or "Ρόδα 2" when there are more of them */
export const placeName = (s: ParkState, a: Attraction): string => {
  const same = s.attractions.filter((v) => v.type === a.type), n = ATTRACTIONS[a.type].name;
  return same.length > 1 ? `${n} ${same.findIndex((v) => v.id === a.id) + 1}` : n;
};
export const MOOD = { happy: 'Περνάει υπέροχα!', neutral: 'Καλά είναι', sad: 'Στενοχωρήθηκε λίγο' } as const;
export const CARRY: Record<Carry, string> = { popcorn: 'Κρατάει ποπ κορν', ice_cream: 'Κρατάει παγωτό', lemonade: 'Κρατάει λεμονάδα', balloon: 'Κρατάει μπαλόνι' };

const THINKS: Partial<Record<ParkThought, string>> = {
  heart: 'Τέλειο πάρκο!', star: 'Αυτό ήταν φανταστικό!', question: 'Τι να κάνω τώρα;', clock: 'Πόσο ακόμα θα περιμένω;', sleep: 'Θέλω να καθίσω λίγο.', wrench: 'Κάτι θέλει φτιάξιμο.',
  toilet: 'Πού είναι οι τουαλέτες;', hungry: 'Πεινάω!', thirsty: 'Διψάω πολύ!', dizzy: 'Όλα γυρίζουν…', expensive: 'Αυτό είναι ακριβό.', litter: 'Μα τι σκουπίδια είναι αυτά;',
  balloon: 'Θέλω ένα μπαλόνι!', broom: 'Ώρα για σκούπισμα!', home: 'Ώρα για το σπίτι.', scared: 'Αυτό είναι πολύ τρομακτικό για μένα.', bored: 'Βαριέμαι λίγο.',
};
export const thinks = (t: ParkThought | null): string | null => (!t ? null : THINKS[t] ?? (t in ATTRACTIONS ? `Θέλω να πάω εκεί: ${ATTRACTIONS[t as AttractionType].name}!` : null));
const WHY_SAD: Record<ParkWhy, (at: string) => string> = {
  dear: (at) => `Ήταν πολύ ακριβό${at}.`,
  nothing: () => 'Δεν βρήκα κάτι που να μου αρέσει.',
  full: () => 'Όπου κι αν πήγα, οι ουρές ήταν γεμάτες.',
  wait: (at) => `Περίμενα πάρα πολύ στην ουρά${at}.`,
  broken: (at) => `Χάλασε την ώρα που περίμενα${at}.`,
  shut: (at) => `Έκλεισε την ώρα που περίμενα${at}.`,
  hungry: () => 'Πείνασα πολύ και δεν έφαγα τίποτα.',
  thirsty: () => 'Δίψασα πολύ και δεν ήπια τίποτα.',
  toilet: () => 'Ήθελα τουαλέτα και δεν πρόλαβα να πάω.',
  tired: () => 'Κουράστηκα πολύ και δεν ξεκουράστηκα.',
  dizzy: () => 'Ζαλίστηκα πολύ!',
  litter: () => 'Είδα πολλά σκουπίδια στα μονοπάτια.',
};
/** In their own words: why a visitor is unhappy, or goes home so. Nothing for everybody else. */
export function whySad(p: ParkPerson, s: ParkState): string[] {
  const v = p.visitor;
  if (!v || (p.mood !== 'sad' && !(p.activity === 'leaving' && v.happiness < SAD_LEAVE && !s.calm))) return [];
  if (p.activity === 'dizzy' || v.nausea > 0.6) return [WHY_SAD.dizzy('')];
  // prices count together, under the name of the place that hurt most
  const all = v.upset ?? [], dear = all.filter((u) => u.why === 'dear').sort((a, b) => b.much - a.much), tooDear = (need: 'hunger' | 'thirst') => dear.some((u) => u.at && ATTRACTIONS[u.at].need === need);
  const list = all.filter((u) => u.why !== 'dear').concat(dear.length ? [{ ...dear[0], much: dear.reduce((n, u) => n + u.much, 0) }] : []);
  const l = worst(list).map((u) => (u.why === 'hungry' && tooDear('hunger') ? 'Πείνασα, αλλά το φαγητό ήταν πολύ ακριβό.' : u.why === 'thirsty' && tooDear('thirst') ? 'Δίψασα, αλλά η λεμονάδα ήταν πολύ ακριβή.' : WHY_SAD[u.why](u.at ? `: ${ATTRACTIONS[u.at].name}` : '')));
  return l.length ? l : ['Δεν πέρασα και τόσο καλά.'];
}
export function doing(p: ParkPerson, s: ParkState): string {
  const a = s.attractions.find((v) => v.id === p.attractionId), at = a ? placeName(s, a) : '';
  switch (p.activity) {
    case 'arriving': return 'Μόλις ήρθε';
    case 'walking': return at ? `Πηγαίνει: ${at}` : p.kind === 'staff' ? 'Κάνει βόλτα στο πάρκο' : 'Κάνει βόλτα';
    case 'queueing': return at ? `Στην ουρά: ${at}` : 'Περιμένει στην ουρά';
    case 'boarding': return at ? `Ανεβαίνει: ${at}` : 'Ανεβαίνει';
    case 'riding': return at ? `Γιούπι! ${at}` : 'Γιούπι!';
    case 'buying': return at ? `Ψωνίζει: ${at}` : 'Ψωνίζει';
    case 'eating': return p.visitor?.carry === 'lemonade' ? 'Πίνει λεμονάδα' : 'Τρώει με όρεξη';
    case 'sitting': return 'Ξεκουράζεται στο παγκάκι';
    case 'dizzy': return 'Ζαλάδα! Θα περάσει σε λίγο';
    case 'toilet': return 'Στις τουαλέτες';
    case 'leaving': return p.kind === 'staff' ? 'Φεύγει' : p.mood === 'sad' ? 'Φεύγει λίγο στενοχωρημένα' : 'Γυρίζει σπίτι';
    case 'idle': return 'Έτοιμος για δουλειά';
    case 'sweeping': return 'Σκουπίζει';
    case 'repairing': return at ? `Επισκευάζει: ${at}` : 'Επισκευάζει';
    case 'entertaining': return 'Κάνει τον κόσμο να γελάει';
    case 'watching': return 'Χαζεύει τη γιορτή!';
  }
}
const WHY: Record<ParkProblem, string> = {
  outside: 'Έξω από το πάρκο δεν γίνεται', overlapsAttraction: 'Εδώ υπάρχει ήδη κάτι', overlapsPath: 'Εδώ περνάει μονοπάτι', overlapsScenery: 'Εδώ υπάρχει στολίδι',
  overlapsPerson: 'Κάποιος στέκεται εδώ', gateBlocked: 'Η είσοδος του πάρκου πρέπει να μείνει ελεύθερη', badTrack: 'Οι ράγες δεν χωράνε έτσι', notFound: 'Δεν βρίσκω τίποτα εδώ', noMoney: 'Δεν φτάνουν τα χρήματα', full: 'Δεν μεγαλώνει άλλο', notNow: 'Όχι τώρα, δοκίμασε σε λίγο',
};
export const reason = (c: ParkCheck): string => (c.ok ? '' : WHY[c.problem]);
/** how strong a feeling is, 0..10, in words */
export const strong = (v: number): string => (v <= 0 ? 'Καθόλου' : v <= 2 ? 'Λίγο' : v <= 5 ? 'Αρκετά' : v <= 7 ? 'Πολύ' : 'Πάρα πολύ');
/** three little signs with dots: how much fun, how wild, how dizzy */
export const feelings = (d: { excitement: number; intensity: number; nausea: number }): string => `<div class="pk-feels">${([[I.fun, 'Χαρά', d.excitement, 'a'], [I.thrill, 'Ένταση', d.intensity, 'b'], [I.dizzy, 'Ζαλάδα', d.nausea, 'c']] as const).map(([icon, name, v, cls]) => `<div class="pk-pipline ${cls}" role="img" aria-label="${name}: ${strong(v)}">${icon}<i class="pk-pips">${[1, 3, 5, 7, 9].map((n) => `<u class="${v >= n ? 'on' : ''}"></u>`).join('')}</i><span>${name}</span></div>`).join('')}</div>`;
