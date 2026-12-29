/** Park levels 12 to 50: five places with a twist in every level. `stars` come from test/tune.ts. */
import type { AttractionType, ParkCommand, ParkMap, Rot, SceneryType } from './types.ts';
import type { ParkLevel } from './levels.ts';

/** Park of w x d cells, gate in the south fence. */
const plot = (w: number, d: number, at = 6 + Math.floor(w / 4) * 2): ParkMap => ({ w: w + 12, d: d + 16, area: { x: 6, z: 6, w, d }, gate: { side: 's', at } });
const road = (x: number, z: number, w: number, d: number): ParkCommand => ({ type: 'buildPath', tiles: Array.from({ length: w * d / 4 }, (_, i): [number, number] => [x + (i % (w / 2)) * 2, z + Math.floor(i / (w / 2)) * 2]) });
const one = (what: AttractionType, x: number, z: number, rot: Rot = 0): ParkCommand => ({ type: 'buildAttraction', what, x, z, rot });
const put = (what: SceneryType, x: number, z: number): ParkCommand => ({ type: 'placeScenery', what, x, z, rot: 0 });
/** Trees along the fences of a park of this size: a clearing in the wood. */
const wood = (w: number, d: number): ParkCommand[] => {
  const out: ParkCommand[] = [];
  for (let x = 6; x + 2 <= 6 + w; x += 4) out.push(put('park_tree', x, 6 + ((x / 2) % 2 ? 0 : 1)));
  for (let z = 10; z + 2 <= 4 + d; z += 4) out.push(put('park_tree', 6, z), put('park_tree', 4 + w, z));
  return out;
};
/** An old park on the full plot: two rides and two stands that somebody left behind. */
const old: ParkCommand[] = [road(34, 24, 2, 20), road(18, 24, 34, 2), one('carousel', 18, 14), one('teacups', 40, 14), one('popcorn', 24, 26, 2), one('lemonade', 42, 26, 2)];
/** A street with a carousel and the first two stands, on a park of this size. */
const begun = (m: ParkMap): ParkCommand[] => { const g = m.gate.at, z = m.area.z + m.area.d - 14; return [road(g, z, 2, 14), road(g - 10, z, 22, 2), one('carousel', g - 10, z - 10), one('popcorn', g - 6, z + 2, 2), one('toilets', g + 4, z + 2, 2)]; };
const shops: AttractionType[] = ['popcorn', 'ice_cream', 'lemonade', 'balloons', 'toilets'];
const calm: AttractionType[] = ['carousel', 'ferris_wheel', 'teacups', ...shops], noRails: AttractionType[] = [...calm, 'pirate_ship', 'bumper_cars'];

export const WOOD: ParkLevel[] = [
  { id: 21, name: 'Ξέφωτο με καρουζέλ', intro: 'Ένα ξέφωτο μέσα στο δάσος! Εδώ ταιριάζουν μόνο ήσυχα παιχνίδια.', money: 9000, arrivals: 14, goal: { kind: 'happy', n: 50 }, loseAt: 5, only: calm, map: plot(44, 32), ready: wood(44, 32), stars: [16, 23] },
  { id: 22, name: 'Πικνίκ στα δέντρα', intro: 'Όλοι ήρθαν νηστικοί για πικνίκ. Βάλε μαγαζιά και πούλα νοστιμιές!', money: 9000, arrivals: 15, goal: { kind: 'sold', n: 170 }, loseAt: 5, only: calm, map: plot(44, 32), ready: wood(44, 32), stars: [12, 17] },
  { id: 23, name: 'Ο κήπος του δάσους', intro: 'Κάνε το ξέφωτο κήπο: παρτέρια, θαμνάκια, δέντρα και σημαίες όπου χωράνε!', money: 8500, arrivals: 13, goal: { kind: 'decor', n: 18 }, loseAt: 5, only: calm, map: plot(36, 26), stars: [16, 24] },
  { id: 24, name: 'Το ξεχασμένο πάρκο', intro: 'Χαρτάκια παντού και κανείς δεν γελάει. Καθάρισέ το και κάν’ το ξανά όμορφο!', money: 4500, arrivals: 14, goal: { kind: 'rating', n: 70 }, loseAt: 4, rating: 14, litter: 40, only: noRails, ready: old, stars: [10, 15] },
  { id: 25, name: 'Ρόδα πάνω από τα δέντρα', intro: 'Από ψηλά φαίνεται όλο το δάσος! Κάνε τον κόσμο να ανέβει ξανά και ξανά.', money: 10000, arrivals: 16, goal: { kind: 'turns', n: 190 }, loseAt: 5, only: calm, map: plot(44, 32), ready: wood(44, 32), stars: [21, 31] },
  { id: 26, name: 'Η κάμπια στο δάσος', intro: 'Βρες χώρο ανάμεσα στα δέντρα για ένα τρενάκι. Μπορείς να πάρεις έτοιμο ή να το φτιάξεις εσύ!', money: 14000, arrivals: 15, goal: { kind: 'coaster', n: 110 }, loseAt: 5, map: plot(52, 36), ready: wood(52, 36), stars: [29, 43] },
  { id: 27, name: 'Νύχτα στο δάσος', intro: 'Οι κουκουβάγιες βλέπουν τα φώτα σου. Κάνε τη νύχτα χαρούμενη!', money: 12000, arrivals: 16, goal: { kind: 'happy', n: 110 }, loseAt: 5, evening: true, only: noRails, map: plot(52, 36), ready: wood(52, 36), stars: [20, 30] },
  { id: 28, name: 'Γιορτή του δάσους', intro: 'Όσοι περισσότεροι, τόσο πιο καλά! Γέμισε το πάρκο με κόσμο την ίδια ώρα.', money: 14000, arrivals: 19, goal: { kind: 'crowd', n: 95 }, loseAt: 5, map: plot(56, 42), ready: wood(56, 42), stars: [17, 25] },
];
export const BEACH: ParkLevel[] = [
  { id: 29, name: 'Παγωτό στην παραλία', intro: 'Ζέστη! Όλοι θέλουν κάτι δροσερό. Στήσε πολλά μαγαζιά κοντά στα παιχνίδια.', money: 11000, arrivals: 17, goal: { kind: 'sold', n: 260 }, loseAt: 5, only: noRails, map: plot(56, 28), stars: [19, 28] },
  { id: 30, name: 'Λίγα ευρώ, πολύ γέλιο', intro: 'Ο κουμπαράς γέμισε άμμο αντί για κέρματα. Άρχισε με ένα παιχνίδι και μεγάλωσε σιγά σιγά!', money: 3500, arrivals: 15, goal: { kind: 'earned', n: 4000 }, loseAt: 5, only: noRails, map: plot(44, 28), ready: begun(plot(44, 28)), stars: [16, 24] },
  { id: 31, name: 'Πειρατές στην ακτή', intro: 'Οι πειρατές έφτασαν και έφεραν μόνο καράβια! Κάποιοι θα ζαλιστούν, γι’ αυτό πάρε καθαριστή.', money: 14000, arrivals: 18, goal: { kind: 'turns', n: 260 }, loseAt: 5, only: ['pirate_ship', 'carousel', ...shops], map: plot(56, 28), stars: [26, 39] },
  { id: 32, name: 'Στενό σαν προβλήτα', intro: 'Ένα πάρκο μακρόστενο, δίπλα στο κύμα. Πού θα χωρέσουν όλα;', money: 12000, arrivals: 16, goal: { kind: 'happy', n: 120 }, loseAt: 5, only: noRails, map: plot(60, 20), stars: [22, 33] },
  { id: 33, name: 'Κάστρα και σημαίες', intro: 'Η πιο στολισμένη παραλία κερδίζει βραβείο! Βγάλε χρήματα και στόλισε.', money: 10500, arrivals: 15, goal: { kind: 'decor', n: 26 }, loseAt: 5, only: noRails, map: plot(56, 28), stars: [17, 25] },
  { id: 34, name: 'Καθαρή παραλία', intro: 'Η παραλία γέμισε χαρτάκια. Κάδοι, καθαριστές και καλή παρέα!', money: 7500, arrivals: 17, goal: { kind: 'rating', n: 71 }, loseAt: 4, rating: 18, litter: 60, only: noRails, ready: old, stars: [14, 20] },
  { id: 35, name: 'Το σεντούκι του πειρατή', intro: 'Κάτω από την άμμο υπάρχει ένα άδειο σεντούκι. Γέμισέ το ως πάνω!', money: 3800, arrivals: 17, goal: { kind: 'earned', n: 5200 }, loseAt: 5, map: plot(56, 32), ready: begun(plot(56, 32)), stars: [19, 29] },
  { id: 36, name: 'Το καλοκαιρινό πάρτι', intro: 'Μουσική ως το πρωί! Χωράνε άραγε όλοι στην πίστα;', money: 15000, arrivals: 21, goal: { kind: 'crowd', n: 74 }, loseAt: 5, evening: true, map: plot(56, 36), stars: [19, 28] },
];
export const RAILS: ParkLevel[] = [
  { id: 37, name: 'Κρατηθείτε γερά!', intro: 'Εδώ όλοι ήρθαν για τρενάκι. Βάλε ένα κοντά στην πύλη και δες τις ουρές!', money: 15000, arrivals: 17, goal: { kind: 'coaster', n: 150 }, loseAt: 5, stars: [20, 30] },
  { id: 38, name: 'Μόνο ράγες', intro: 'Κανένα άλλο παιχνίδι! Φτιάξε τρενάκια για όλους, ήσυχα και άγρια.', money: 17000, arrivals: 20, goal: { kind: 'happy', n: 110 }, loseAt: 4, only: ['coaster', ...shops], stars: [20, 30] },
  { id: 39, name: 'Εισιτήρια, παρακαλώ!', intro: 'Ένα καλό τρενάκι αξίζει καλό εισιτήριο. Βρες τη σωστή τιμή!', money: 14000, arrivals: 18, goal: { kind: 'earned', n: 7000 }, loseAt: 5, stars: [24, 35] },
  { id: 40, name: 'Μηχανικοί σε δράση', intro: 'Οι ράγες δουλεύουν ασταμάτητα και κουράζονται. Μην αφήσεις τίποτα χαλασμένο!', money: 15000, arrivals: 19, goal: { kind: 'turns', n: 270 }, loseAt: 5, stars: [24, 36] },
  { id: 41, name: 'Τρενάκι στο σκοτάδι', intro: 'Στο σκοτάδι όλα μοιάζουν πιο γρήγορα. Ποιος τολμά να ανέβει;', money: 16000, arrivals: 19, goal: { kind: 'coaster', n: 220 }, loseAt: 5, evening: true, stars: [26, 39] },
  { id: 42, name: 'Από όλα, και ράγες', intro: 'Έξι είδη παιχνιδιών σε ένα πάρκο. Σχεδίασε καλά, για να χωρέσουν!', money: 20000, arrivals: 18, goal: { kind: 'rides', n: 6 }, loseAt: 5, stars: [21, 31] },
  { id: 43, name: 'Ο λογαριασμός του δράκου', intro: 'Ο δράκος φυλάει μόνο γεμάτους κουμπαράδες. Δείξε του τι μπορείς!', money: 4500, arrivals: 19, goal: { kind: 'earned', n: 8400 }, loseAt: 5, ready: begun(plot(56, 42)), stars: [34, 50] },
  { id: 44, name: 'Ο μεγάλος δράκος', intro: 'Το πιο γρήγορο τρενάκι της χώρας! Κράτα τον κόσμο χαρούμενο και τις ράγες γερές.', money: 18000, arrivals: 21, goal: { kind: 'coaster', n: 330 }, loseAt: 5, stars: [41, 60] },
];
export const NIGHT: ParkLevel[] = [
  { id: 45, name: 'Φανάρια και αστέρια', intro: 'Όταν βραδιάζει, το πάρκο γίνεται παραμύθι. Στόλισέ το παντού!', money: 13500, arrivals: 16, goal: { kind: 'decor', n: 40 }, loseAt: 5, evening: true, stars: [20, 30] },
  { id: 46, name: 'Μπαλόνια στο φεγγάρι', intro: 'Κάθε παιδί θέλει κι ένα μπαλόνι, και μετά ποπ κορν, και μετά λεμονάδα!', money: 13000, arrivals: 20, goal: { kind: 'sold', n: 450 }, loseAt: 5, evening: true, stars: [23, 34] },
  { id: 47, name: 'Συγκρουόμενα με φώτα', intro: 'Μπαμ, μπουμ! Λίγα παιχνίδια, πολλές βόλτες.', money: 14000, arrivals: 20, goal: { kind: 'turns', n: 230 }, loseAt: 5, evening: true, only: ['bumper_cars', 'ferris_wheel', 'carousel', ...shops], map: plot(52, 32), stars: [30, 44] },
  { id: 48, name: 'Το πάρκο που ξύπνησε', intro: 'Κοιμόταν χρόνια. Άναψε τα φώτα, μάζεψε τα χαρτάκια και φέρε πίσω τα γέλια!', money: 8000, arrivals: 18, goal: { kind: 'rating', n: 74 }, loseAt: 4, rating: 12, litter: 80, evening: true, ready: old, stars: [15, 22] },
  { id: 49, name: 'Μικρό αλλά φωτεινό', intro: 'Ένα τόσο δα πάρκο. Κάθε τετράγωνο μετράει!', money: 9000, arrivals: 18, goal: { kind: 'happy', n: 130 }, loseAt: 5, evening: true, only: noRails, map: plot(36, 28), stars: [24, 36] },
  { id: 50, name: 'Νυχτερινός κουμπαράς', intro: 'Τη νύχτα τα κέρματα λάμπουν πιο πολύ. Μάζεψε όσα μπορείς!', money: 5000, arrivals: 20, goal: { kind: 'earned', n: 6800 }, loseAt: 5, evening: true, ready: begun(plot(56, 42)), stars: [22, 33] },
  { id: 51, name: 'Ουρές ως την πύλη', intro: 'Όλη η πόλη θέλει να μπει μαζί. Φτιάξε χώρο για όλους!', money: 17000, arrivals: 24, goal: { kind: 'crowd', n: 100 }, loseAt: 5, evening: true, stars: [22, 33] },
  { id: 52, name: 'Η λάμψη', intro: 'Χίλια λαμπάκια και ένα γεμάτο ταμείο. Απόψε όλα είναι ανοιχτά!', money: 15000, arrivals: 22, goal: { kind: 'earned', n: 9000 }, loseAt: 5, evening: true, stars: [29, 42] },
];
export const SEASON: ParkLevel[] = [
  { id: 60, name: 'Ανοιξιάτικη μπόρα', intro: 'Ομπρέλες ανοιχτές! Όταν βρέχει, όλοι θέλουν παιχνίδια με σκεπή.', money: 15000, arrivals: 18, goal: { kind: 'happy', n: 110 }, loseAt: 5, fresh: true, season: 'spring', stars: [22, 32] },
  { id: 61, name: 'Σκάσαμε από τη ζέστη!', intro: 'Παγωτά, λεμονάδες και μια νεροτσουλήθρα. Δρόσισέ τους όλους!', money: 15000, arrivals: 20, goal: { kind: 'sold', n: 420 }, loseAt: 5, fresh: true, season: 'summer', stars: [19, 27] },
  { id: 62, name: 'Μπου!', intro: 'Φθινόπωρο, φύλλα και φαντασματάκια. Ποιος θα μπει στο σπίτι του τρόμου;', money: 15000, arrivals: 20, goal: { kind: 'turns', n: 330 }, loseAt: 5, fresh: true, season: 'autumn', evening: true, stars: [32, 47] },
  { id: 63, name: 'Χιονισμένο πάρκο', intro: 'Όλα άσπρα! Κράτα τον κόσμο χαρούμενο και το πάρκο καθαρό.', money: 16000, arrivals: 19, goal: { kind: 'rating', n: 80 }, loseAt: 5, fresh: true, season: 'winter', stars: [27, 40] },
  { id: 64, name: 'Δέκα παιχνίδια, τέσσερις εποχές', intro: 'Ο καιρός αλλάζει συνέχεια. Φτιάξε ένα πάρκο που έχει κάτι για κάθε μέρα!', money: 18000, arrivals: 21, goal: { kind: 'rides', n: 7 }, loseAt: 5, fresh: true, stars: [26, 38] },
];
export const FESTIVAL: ParkLevel[] = [
  { id: 53, name: 'Όλοι καλεσμένοι', intro: 'Το φεστιβάλ αρχίζει! Στείλε τον κόσμο σπίτι με ένα μεγάλο χαμόγελο.', money: 16000, arrivals: 21, goal: { kind: 'happy', n: 230 }, loseAt: 5, stars: [32, 47] },
  { id: 54, name: 'Χίλιες γεύσεις', intro: 'Οι καλύτεροι πάγκοι της χώρας σε ένα πάρκο. Μην αφήσεις κανέναν πεινασμένο!', money: 15000, arrivals: 22, goal: { kind: 'sold', n: 720 }, loseAt: 5, stars: [31, 46] },
  { id: 55, name: 'Από το τίποτα', intro: 'Ξεκινάς με ένα καρουζέλ στην τσέπη και ένα μεγάλο όνειρο.', money: 3500, arrivals: 20, goal: { kind: 'earned', n: 7600 }, loseAt: 5, ready: begun(plot(56, 42)), stars: [28, 41] },
  { id: 56, name: 'Ρεκόρ στις βόλτες', intro: 'Γύρω γύρω, πάνω κάτω, ξανά και ξανά. Ως πού μπορείς να φτάσεις;', money: 16000, arrivals: 22, goal: { kind: 'turns', n: 480 }, loseAt: 5, stars: [37, 55] },
  { id: 57, name: 'Το τέλειο πάρκο', intro: 'Χαρά, καθαριότητα, ποικιλία, ομορφιά. Όλα στο πιο ψηλό!', money: 17000, arrivals: 19, goal: { kind: 'rating', n: 79 }, loseAt: 5, stars: [29, 43] },
  { id: 58, name: 'Πλημμύρα από κόσμο', intro: 'Τόσο κόσμο δεν έχει ξαναδεί κανείς. Χρειάζεσαι πολλά, και όλα ανοιχτά!', money: 18000, arrivals: 27, goal: { kind: 'crowd', n: 108 }, loseAt: 5, stars: [23, 34] },
  { id: 59, name: 'Τρελούπολη για πάντα', intro: 'Η τελευταία πίστα. Κάνε όλη τη χώρα να γελάσει μαζί σου!', money: 20000, arrivals: 24, goal: { kind: 'happy', n: 350 }, loseAt: 5, stars: [39, 57] },
];
