/**
 * The sticker album: one for both games and the main menu, on this device. Which stickers there are, how each one is found, and which are here already.
 * Finding them only reads a game. A sticker once found is never lost.
 */
import { ILLNESSES } from './core/catalog.ts';
import type { GameState, Illness, SimEvent } from './core/types.ts';
import { complete } from './park/core/catalog.ts';
import { weatherOf } from './park/core/days.ts';
import type { ParkEvent, ParkLook, ParkState } from './park/core/types.ts';

export const ALBUM = 'themehospital.album.v1';
export type Where = 'hospital' | 'park' | 'both';
export interface Sticker { id: string; name: string; /** what to do for it */ how: string; where: Where }
export interface Pages { name: string; list: Sticker[] }

const ill = Object.entries(ILLNESSES).map(([id, v]): Sticker => ({ id, name: v.name, how: 'Κάνε έναν ασθενή καλά', where: 'hospital' }));
const met = (id: ParkLook, name: string, how: string): Sticker => ({ id, name, how, where: 'park' });
export const PAGES: Pages[] = [
  { name: 'Οι αρρώστιες', list: ill },
  { name: 'Οι φίλοι μας', list: [
    met('visitor_girl', 'Το κορίτσι', 'Πάτα το μέσα στο πάρκο'), met('visitor_boy', 'Το αγόρι', 'Πάτα το μέσα στο πάρκο'), met('visitor_dad', 'Ο μπαμπάς', 'Πάτα τον μέσα στο πάρκο'), met('visitor_grandma', 'Η γιαγιά', 'Πάτα την μέσα στο πάρκο'),
    met('mascot', 'Η μασκότ', 'Πάρε έναν διασκεδαστή στο πάρκο και πάτα τον'), met('cleaner', 'Ο καθαριστής', 'Πάρε έναν καθαριστή στο πάρκο και πάτα τον'), met('handyman', 'Ο μηχανικός', 'Πάρε έναν μηχανικό στο πάρκο και πάτα τον'),
    { id: 'vip', name: 'Ο σπουδαίος επισκέπτης', how: 'Κάνε τον να φύγει ευχαριστημένος', where: 'hospital' },
  ] },
  { name: 'Σπάνιες στιγμές', list: [
    { id: 'tenballoons', name: 'Μέρα με μπαλόνια', how: '10 μπαλονίτιδες σε μία μέρα (6 λεπτά)', where: 'hospital' },
    { id: 'sooty', name: 'Μαύρος σαν κάρβουνο', how: 'Κάνε καλά κάποιον που μουτζουρώθηκε', where: 'hospital' },
    { id: 'epidemic', name: 'Τέλος η επιδημία', how: 'Πέρασε μια επιδημία', where: 'hospital' },
    { id: 'emergency', name: 'Επείγον!', how: 'Βοήθησέ τους όλους σε ένα επείγον', where: 'hospital' },
    { id: 'topdoctor', name: 'Σοφός γιατρός', how: 'Ένας γιατρός με 3 αστέρια', where: 'hospital' },
    { id: 'hundred', name: 'Εκατό χαμόγελα', how: '100 έγιναν καλά στο ίδιο νοσοκομείο', where: 'hospital' },
    { id: 'trip', name: 'Σχολική εκδρομή', how: 'Βγάλε όλη την τάξη βόλτα', where: 'park' },
    { id: 'birthday', name: 'Χρόνια πολλά!', how: 'Κέρασε όλη την παρέα των γενεθλίων', where: 'park' },
    { id: 'star', name: 'Μια διασημότητα', how: 'Δείξε της τα παιχνίδια που θέλει', where: 'park' },
    { id: 'ducks', name: 'Δέκα παπάκια', how: 'Πιάσε όλες τις πάπιες που το έσκασαν', where: 'park' },
    { id: 'parade', name: 'Η παρέλαση', how: 'Κάνε μια παρέλαση', where: 'park' },
    { id: 'fireworks', name: 'Πυροτεχνήματα', how: 'Γέμισε τον ουρανό χρώματα', where: 'park' },
    { id: 'snow', name: 'Χιόνι στο πάρκο', how: 'Παίξε ως τον χειμώνα', where: 'park' },
    { id: 'looping', name: 'Ανάποδα!', how: 'Φτιάξε τρενάκι με λούπινγκ', where: 'park' },
    { id: 'frontcar', name: 'Πρώτο βαγόνι', how: 'Μπες σε τρενάκι και βγες φωτογραφία', where: 'park' },
    { id: 'code', name: 'Τρενάκι από φίλο', how: 'Φτιάξε ένα με κωδικό', where: 'park' },
    { id: 'crowd', name: 'Κοσμοπλημμύρα', how: '100 επισκέπτες μαζί στο πάρκο', where: 'park' },
    { id: 'photo', name: 'Φωτογράφος', how: 'Βγάλε μια φωτογραφία', where: 'both' },
    { id: 'threestars', name: 'Τρία αστέρια', how: 'Κέρδισε μια πίστα με 3 αστέρια', where: 'both' },
    { id: 'round5', name: 'Πέμπτος γύρος', how: 'Φτάσε εκεί στο ατελείωτο παιχνίδι', where: 'both' },
  ] },
];
export const STICKERS: Sticker[] = PAGES.flatMap((p) => p.list);
const byId = new Map(STICKERS.map((s) => [s.id, s]));

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const shelf = (): Store | null => { try { return localStorage; } catch { return null; } };
/** id -> when it was found (ms) */
export function found(store = shelf()): Record<string, number> {
  try { const d = JSON.parse(store?.getItem(ALBUM) ?? '{}') as Record<string, unknown>; return Object.fromEntries(Object.entries(d ?? {}).filter((e): e is [string, number] => byId.has(e[0]) && Number.isFinite(e[1]))); } catch { return {}; }
}
/** Puts these in the album; gives back only the new ones. */
export function stick(ids: Iterable<string>, store = shelf(), now = Date.now()): Sticker[] {
  const have = found(store), fresh: Sticker[] = [];
  for (const id of ids) { const s = byId.get(id); if (s && have[id] === undefined) { have[id] = now; fresh.push(s); } }
  if (fresh.length) try { store?.setItem(ALBUM, JSON.stringify(have)); } catch { return []; /* full or blocked: it will be found again */ }
  return fresh;
}

/** ticks of a "day" */ const DAY = 3600;
/** Remembers between events what a state does not tell. */
export interface Memory { balloons: number[] }
export const newMemory = (): Memory => ({ balloons: [] });
const common = (level: { result: string; stars: number; round?: number } | null, out: string[]): void => { if (level?.result === 'won' && level.stars === 3) out.push('threestars'); if ((level?.round ?? 0) >= 5) out.push('round5'); };
/** What a hospital shows by itself; `e` = what has just happened. */
export function hospitalFinds(s: GameState, e: SimEvent | null, m: Memory): string[] {
  const out = Object.entries(s.stats.byIllness).filter(([, n]) => n! > 0).map(([k]) => k as Illness as string);
  if (s.stats.cured >= 100) out.push('hundred');
  if (s.people.some((p) => p.role === 'doctor' && p.skill === 3)) out.push('topdoctor');
  common(s.level, out);
  if (e?.type === 'cured') {
    const p = s.people.find((v) => v.id === e.personId); if (p?.sooty) out.push('sooty');
    if (p?.look === 'patient_balloon') { m.balloons = m.balloons.filter((t) => s.tick - t < DAY); m.balloons.push(s.tick); if (m.balloons.length >= 10) out.push('tenballoons'); }
  }
  if (e?.type === 'happening' && e.what === 'won') out.push(e.kind);
  return out;
}
export function parkFinds(s: ParkState, e: ParkEvent | null): string[] {
  const out: string[] = []; common(s.level, out);
  if (s.stats.peak >= 100) out.push('crowd');
  if (weatherOf(s) === 'snow') out.push('snow');
  if (s.attractions.some((a) => a.type === 'coaster' && /o/i.test(a.track ?? '') && complete(a))) out.push('looping');
  if (e?.type === 'happening' && e.what === 'won') out.push(e.kind);
  if (e?.type === 'party') out.push(e.what);
  return out;
}
