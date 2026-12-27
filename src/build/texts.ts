import { ITEMS, ROOMS, roomPrice, worst } from '../core/catalog';
import type { Check, GameState, Illness, ItemType, Look, Person, RoomType, StaffRole, Upset, Why } from '../core/types';

/** All words of the building tools. Short, friendly, for a child of 8 and a parent. */
export const ROOM_ABOUT: Record<RoomType, string> = {
  gp: 'Ο γιατρός εξετάζει και βρίσκει τι έχει ο καθένας.',
  deflation: 'Φσσσς! Εδώ ξεφουσκώνουν μπαλόνια και μύτες.',
  pharmacy: 'Σιρόπια με γεύση φράουλα για πολλές αρρώστιες.',
  scanner: 'Βλέπει μέσα σου και γελάει. Βρίσκει ό,τι δεν βρήκε ο γιατρός.',
  salon: 'Εδώ χτενίζουν μακαρόνια και κλαδεύουν λουλούδια.',
  wash: 'Ένα πλύσιμο και φεύγουν χρώματα και μαρμελάδες.',
  thaw: 'Ζεστός αέρας για παγωμένους και συννεφιασμένους.',
  workshop: 'Λίγο λαδάκι, μια βίδα και έτοιμος!',
  toilet: 'Όποιος περιμένει, κάποτε θέλει και τουαλέτα.',
  staffroom: 'Καναπές και κακάο για όποιον κουράστηκε.',
  training: 'Εδώ το προσωπικό μαθαίνει και κερδίζει αστέρια.',
  research: 'Ένας γιατρός σκέφτεται και βρίσκει καινούρια δωμάτια.',
};
export const STAFF: Record<StaffRole, { name: string; about: string; look: Look; need: string; one: string }> = {
  doctor: { name: 'Γιατρός', about: 'Βρίσκει τι έχει ο καθένας.', look: 'doctor', need: 'Θέλει έναν γιατρό', one: 'έναν γιατρό' },
  nurse: { name: 'Νοσοκόμα', about: 'Κάνει τις θεραπείες.', look: 'nurse', need: 'Θέλει μια νοσοκόμα', one: 'μια νοσοκόμα' },
  receptionist: { name: 'Ρεσεψιονίστ', about: 'Υποδέχεται τους ασθενείς.', look: 'receptionist', need: 'Θέλει ρεσεψιονίστ', one: 'ρεσεψιονίστ' },
  handyman: { name: 'Επιστάτης', about: 'Φτιάχνει ό,τι χαλάει.', look: 'handyman', need: 'Θέλει έναν επιστάτη', one: 'έναν επιστάτη' },
};
const NAMES: Record<Look, string[]> = {
  doctor: ['Δρ. Χαχανίδης', 'Δρ. Τσιρότος', 'Δρ. Βιταμίνης', 'Δρ. Γαργάρας'],
  nurse: ['Ροζαλία Γαζούλα', 'Μέλπω Σιροπίδου', 'Λίτσα Θερμομέτρου', 'Φανή Χαμογελίδου'],
  receptionist: ['Κική Κουδουνάκη', 'Σούλα Σημειωματάκη', 'Νίτσα Καλημέρα', 'Βάσω Ραντεβού'],
  handyman: ['Μάστρο-Βίδας', 'Μήτσος Κατσαβίδης', 'Λάκης Σφυράκης', 'Τάκης Μαστοράκης'],
  vip: ['Κύριος Σπουδαιόπουλος', 'Κόμης Διαμαντένιος', 'Βαρόνος Φραμπαλάς', 'Δούκας Νταντέλας'],
  patient_balloon: ['Μπαλονάκι', 'Πουπουλάκι', 'Στρογγυλούλης', 'Φουσκίτσι'],
  patient_spaghetti: ['Λίνα Λιγκουίνι', 'Ρίτα Ραβιόλι', 'Μπέλα Μπολονέζ', 'Τίνα Ταλιατέλα'],
  patient_rainbow: ['Χρωματάκι', 'Πινελάκι', 'Κομφετί', 'Καλειδοσκόπιο'],
  patient_ice: ['Παγάκης', 'Χιονούλης', 'Γρανίτας', 'Κρυστάλλης'],
  patient_robot: ['Βιδάκης', 'Μπιπ Μπιπόπουλος', 'Τενεκεδάκης', 'Γραναζούλης'],
  patient_flower: ['Μαργαρίτα Γλάστρα', 'Ανθούλα', 'Μπουμπούκα', 'Τουλίπα Ποτιστηράκη'],
  patient_bunny: ['Καροτούλης', 'Αυτιάς', 'Πηδηχτούλης', 'Χοπ Χοπ'],
  patient_spots: ['Πουά Πουαδάκη', 'Βούλα Βουλίτσα', 'Πιτσιλίτσα', 'Τελίτσα'],
  patient_nose: ['Μυταράς', 'Τομάτας', 'Κλόουν Κλοουνάκης', 'Αψούλης'],
  patient_magnet: ['Κουταλάκης', 'Κόλλιας', 'Πηρουνάκης', 'Τσακ Τσουκ'],
  patient_cloud: ['Ψιχάλας', 'Μπόρας', 'Βροχούλης', 'Ομπρέλας'],
  patient_jam: ['Βερίκοκκος', 'Φραουλίτσας', 'Κολλητσίδας', 'Βαζάκης'],
};
export const personName = (p: Person): string => { const l = NAMES[p.look] ?? ['Κάποιος']; return l[p.id % l.length]; };

/** The illness book. */
/** what the lab is good for when there is nothing left to find */
export const LAB_FAME = 'Όσο ένας γιατρός σκέφτεται εδώ, η φήμη σου ανεβαίνει λίγο κάθε λεπτό.';
export const BOOK: Record<Illness, { name: string; line: string }> = {
  patient_balloon: { name: 'Μπαλονίτιδα', line: 'Γέλασε τόσο που φούσκωσε. Κρατήστε τον από το κορδόνι!' },
  patient_nose: { name: 'Μυτοφουσκία', line: 'Η μύτη του μπαίνει στο δωμάτιο πριν από αυτόν.' },
  patient_spaghetti: { name: 'Σπαγγετομαλλίαση', line: 'Λούζεται με σάλτσα και στεγνώνει με τυρί.' },
  patient_flower: { name: 'Λουλουδίτιδα', line: 'Ξέχασε να λουστεί και φύτρωσε μπουκέτο.' },
  patient_rainbow: { name: 'Ουρανιοτοξίαση', line: 'Το πρωί ήταν μπλε, το μεσημέρι έγινε πορτοκαλί.' },
  patient_jam: { name: 'Μαρμελαδίτιδα', line: 'Όπου ακουμπάει, κολλάει. Μην τον αγκαλιάσετε!' },
  patient_ice: { name: 'Παγωνίτιδα', line: 'Έφαγε δέκα παγωτά και έγινε το ενδέκατο.' },
  patient_cloud: { name: 'Συννεφίτιδα', line: 'Βρέχει μόνο πάνω από το δικό του κεφάλι.' },
  patient_robot: { name: 'Ρομποτίαση', line: 'Λέει μπιπ αντί για καλημέρα.' },
  patient_magnet: { name: 'Μαγνητίτιδα', line: 'Πέρασε από την κουζίνα και του κόλλησαν όλα τα κουτάλια.' },
  patient_spots: { name: 'Πουαδίτιδα', line: 'Κρύφτηκε σε μια πιτζάμα και δεν τον βρήκε κανείς.' },
  patient_bunny: { name: 'Κουνελαυτίτιδα', line: 'Ακούει ένα καρότο από δύο δρόμους μακριά.' },
};
export const ILLNESSES = Object.keys(BOOK) as Illness[];
/** where a patient is in the visit, in one short line */
export const STAGE: Record<NonNullable<Person['stage']>, string> = {
  register: 'Πρώτα γράφεται στη ρεσεψιόν', diagnose: 'Ψάχνουμε τι έχει', scan: 'Πρέπει να τον δει και ο σαρωτής', treat: 'Βρέθηκε τι έχει. Ώρα για θεραπεία!', done: 'Έγινε καλά!',
};
export const VISIT: [NonNullable<Person['stage']>, string][] = [['register', 'Ρεσεψιόν'], ['diagnose', 'Ιατρείο'], ['treat', 'Θεραπεία']];
export const about = (l: Look): string => (l in BOOK ? `Έχει ${BOOK[l as Illness].name.toLowerCase()}` : l === 'vip' ? 'Σπουδαίος επισκέπτης' : STAFF[l as StaffRole]?.name ?? '');
export const MOOD = { happy: 'Χαρούμενη διάθεση', neutral: 'Μια χαρά', sad: 'Βαριέται και στενοχωριέται' } as const;

const place = (at: Upset['at']): string => (!at ? '' : `: ${at === 'desk' ? ITEMS.reception_desk.name : ROOMS[at].name}`);
const WHY: Record<Why, (at: Upset['at']) => string> = {
  noDesk: () => 'Δεν βρήκα ρεσεψιόν για να γραφτώ.',
  noRoom: (at) => `Δεν βρήκα το δωμάτιο που χρειάζομαι${place(at)}.`,
  noStaff: (at) => (at === 'desk' ? 'Στη ρεσεψιόν δεν ήταν κανείς να με γράψει.' : `Περίμενα και δεν ήταν κανείς εκεί να με δει${place(at)}.`),
  broken: (at) => `Χάλασε το μηχάνημα και περίμενα να φτιαχτεί${place(at)}.`,
  smoke: (at) => `Το μηχάνημα έβγαζε καπνούς${place(at)}.`,
  queue: (at) => `Περίμενα πάρα πολύ στην ουρά${place(at)}.`,
  noSeat: () => 'Δεν βρήκα καρέκλα να καθίσω.',
  noToilet: () => 'Ήθελα τουαλέτα και δεν υπήρχε πουθενά.',
  toiletFull: () => 'Ήθελα τουαλέτα και ήταν όλες πιασμένες.',
};
/** the vip only looks around */
const SEEN: Partial<typeof WHY> = {
  noStaff: (at) => `Ο κόσμος περίμενε και δεν ήταν κανείς εκεί${place(at)}.`,
  broken: (at) => `Είδα ένα χαλασμένο μηχάνημα${place(at)}.`,
  queue: (at) => `Είδα μια τεράστια ουρά${place(at)}.`,
};
/** what an unhappy person says when you tap them */
export const whyBubble = (l: string[]): string => (l.length ? `<div class="bt-gripe">${l.map((t) => `<p>${t}</p>`).join('')}</div>` : '');
/** In their own words: why somebody is unhappy. Nothing for everybody else. */
export function whySad(p: Person, s: GameState): string[] {
  if (p.mood !== 'sad') return [];
  if (p.kind === 'staff') return p.activity === 'leaving' ? [] : ['Κουράστηκα πολύ!', s.rooms.some((r) => r.type === 'staffroom') ? 'Θέλω να ξεκουραστώ λίγο.' : 'Δεν υπάρχει δωμάτιο για να ξεκουραστώ.'];
  const l = worst(p.upset).map((u) => ((p.kind === 'vip' && SEEN[u.why]) || WHY[u.why])(u.at));
  return l.length ? l : [p.kind === 'vip' ? 'Δεν πρόλαβα να δω το νοσοκομείο.' : 'Περίμενα πάρα πολύ.'];
}

export function doing(p: Person, s: GameState): string {
  const r = s.rooms.find((v) => v.id === p.roomId), room = r ? ROOMS[r.type].name : p.deskId != null ? ITEMS.reception_desk.name : null;
  switch (p.activity) {
    case 'arriving': return 'Μόλις ήρθε';
    case 'walking': return room ? `Πηγαίνει προς: ${room}` : p.kind === 'staff' ? 'Κάνει μια βόλτα' : 'Περπατάει στον διάδρομο';
    case 'queueing': return room ? `Περιμένει στην ουρά: ${room}` : 'Περιμένει στην ουρά';
    case 'sitting': return room ? `Κάθεται και περιμένει: ${room}` : 'Κάθεται και ξεκουράζεται';
    case 'treated': return p.stage === 'register' ? 'Λέει το όνομά του στη ρεσεψιόν' : p.stage === 'diagnose' ? 'Ο γιατρός κοιτάζει τι έχει' : p.stage === 'done' ? 'Χοροπηδάει από τη χαρά!' : 'Τώρα γίνεται καλά!';
    case 'resting': return room ? 'Ξεκουράζεται στον καναπέ' : 'Παίρνει μια ανάσα';
    case 'learning': return 'Μαθαίνει καινούρια πράγματα';
    case 'repairing': return room ? `Επισκευάζει: ${room}` : 'Επισκευάζει';
    case 'toilet': return 'Είναι στην τουαλέτα';
    case 'visiting': return room ? `Κοιτάζει με θαυμασμό: ${room}` : 'Κάνει βόλτα στο νοσοκομείο';
    case 'working': return room ? `Δουλεύει: ${room}` : 'Δουλεύει';
    case 'leaving': return p.mood === 'sad' ? 'Φεύγει θυμωμένα' : 'Φεύγει με χαμόγελο';
    default: return p.kind === 'staff' ? (room ? `Περιμένει ασθενή: ${room}` : p.role === 'receptionist' ? 'Δεν έχει ρεσεψιόν ακόμα' : p.role === 'handyman' ? 'Ψάχνει κάτι να φτιάξει' : 'Δεν έχει δωμάτιο ακόμα') : 'Σκέφτεται πού να πάει';
  }
}

/** 12500 -> 12.500 € */
export const euro = (n: number): string => `${String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, '.')} €`;
export const tiles = (r: { w: number; d: number }): string => `${r.w / 2} × ${r.d / 2}`;
export const minTiles = (t: RoomType): string => `${ROOMS[t].min[0] / 2} × ${ROOMS[t].min[1] / 2}`;

/** the cheapest room of this type that works */
export const fromPrice = (t: RoomType): number => roomPrice(t, { x: 0, z: 0, w: ROOMS[t].min[0], d: ROOMS[t].min[1] }, ROOMS[t].required.map((type) => ({ type })));
/** none at all: something stays closed; some: they take turns, one more is only advice */
export const missing = (have: number, want: number): string => { const n = want - have; return have ? (n === 1 ? 'Θα βοηθούσε 1 ακόμα' : `Θα βοηθούσαν ${n} ακόμα`) : n === 1 ? 'Λείπει 1' : `Λείπουν ${n}`; };
/** Plain words for every Problem. `item` = what is being placed, `room` = type being built. */
export function reason(c: Check | null, o: { item?: ItemType; room?: RoomType } = {}): string {
  if (!c || c.ok) return '';
  const other = c.item ? ITEMS[c.item].name : null;
  switch (c.problem) {
    case 'tooSmall': return o.room ? `Πιο μεγάλο! Τουλάχιστον ${minTiles(o.room)}` : 'Δεν χωράει εδώ';
    case 'outside': return 'Εδώ είναι έξω από το νοσοκομείο';
    case 'overlapsRoom': return 'Εδώ υπάρχει ήδη δωμάτιο ή τοίχος';
    case 'overlapsItem': return other && c.item !== o.item ? `Εδώ είναι ήδη: ${other}` : 'Εδώ υπάρχει ήδη κάτι';
    case 'overlapsPerson': return 'Κάποιος στέκεται εδώ. Περίμενε λίγο!';
    case 'doorBlocked': return 'Κλείνει την πόρτα';
    case 'doorInvalid': return 'Εδώ δεν χωράει πόρτα';
    case 'blocksPath': return 'Έτσι κλείνει ο δρόμος';
    case 'missingItem': return other ? `Λείπει: ${other}` : 'Κάτι λείπει ακόμα';
    case 'wrongPlace': {
      const w = o.item ? ITEMS[o.item].where : null;
      return w === 'corridor' ? 'Αυτό μπαίνει μόνο στον διάδρομο' : w === 'room' ? 'Αυτό μπαίνει μόνο μέσα στο δωμάτιό του' : 'Αυτό δεν μπαίνει εδώ';
    }
    case 'accessBlocked': return other && other !== (o.item && ITEMS[o.item].name) ? `Δεν μένει χώρος μπροστά: ${other}` : 'Άσε λίγο χώρο μπροστά του';
    case 'noMoney': return 'Δεν φτάνουν τα χρήματα';
    case 'notFound': return 'Αυτό δεν υπάρχει πια';
    case 'locked': return 'Αυτό το δωμάτιο δεν άνοιξε ακόμα';
    case 'wrongRole': return 'Εδώ κάνουν άλλη δουλειά';
    case 'full': return 'Εδώ δεν χωράει άλλος';
    case 'notNow': return 'Δεν γίνεται αυτή τη στιγμή';
  }
}
