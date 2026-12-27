/** What the park is missing right now, most urgent first. Every hint names the tool that helps (an `act` of index.ts). */
import { ATTRACTIONS, SCENERY, STAFF, complete, isRide, statsOf } from '../core/catalog';
import { allowed, parkLevelOf } from '../core/levels';
import type { Attraction, AttractionType, ParkApi, ParkPerson, ParkState, StaffRole } from '../core/types';
import { I } from './icons';
import { placeName } from './texts';

export interface Hint { key: string; icon: string; text: string; act: string }
export const working = (p: ParkPerson): boolean => p.kind === 'staff' && p.activity !== 'leaving';
export const hasStaff = (s: ParkState, r: StaffRole): number => s.people.reduce((n, p) => n + (p.role === r && working(p) ? 1 : 0), 0);
export const visitors = (s: ParkState): ParkPerson[] => s.people.filter((p) => p.kind === 'visitor');

export type Worth = 'cheap' | 'fair' | 'dear';
/** The engine lets everybody pay up to 1..2 times the usual price, a little more in a good park. Too dear = three in ten turn away. */
export const worth = (s: ParkState, a: Attraction): Worth => {
  const usual = statsOf(a).ticket;
  return a.price < usual * 0.75 ? 'cheap' : a.price - 0.5 <= usual * (0.85 + s.rating / 250) * 1.3 ? 'fair' : 'dear';
};

export function hints(sim: ParkApi): Hint[] {
  const s = sim.state, out: Hint[] = [], all = visitors(s).filter((p) => p.activity !== 'leaving'), n = Math.max(1, all.length);
  const add = (key: string, icon: string, text: string, act: string): void => { out.push({ key, icon, text, act }); };
  const count = (...t: AttractionType[]): number => s.attractions.filter((a) => t.includes(a.type) && a.open && !a.broken && sim.reachable(a.id)).length;
  const want = (f: (p: ParkPerson) => boolean): boolean => all.filter(f).length / n > 0.12 && all.length > 5;
  const cut = s.attractions.find((a) => !sim.reachable(a.id));
  if (cut) add('cut', I.path, `Φέρε μονοπάτι ως την είσοδο: ${placeName(s, cut)}`, `see:${cut.id}`);
  const rails = s.attractions.find((a) => !complete(a));
  if (rails) add('rails', I.train, `Τελείωσε τις ράγες: ${placeName(s, rails)}`, `rails:${rails.id}`);
  const broken = s.attractions.find((a) => a.broken || (a.wear > 0.75 && isRide(a.type)));
  if (broken && !hasStaff(s, 'mechanic')) add('mechanic', I.wrench, `Χρειάζεται μηχανικός: ${placeName(s, broken)}`, 'tray:staff');
  if (!count('toilets') && want((p) => p.visitor!.toilet > 0.6)) add('toilets', I.toilet, 'Κάποιοι ψάχνουν τουαλέτες. Χτίσε μερικές!', 'take:toilets');
  if (!count('lemonade') && want((p) => p.visitor!.thirst > 0.6)) add('thirst', I.thirsty, 'Διψάνε! Βάλε έναν πάγκο με λεμονάδες', 'take:lemonade');
  if (!count('popcorn', 'ice_cream') && want((p) => p.visitor!.hunger > 0.6)) add('hunger', I.hungry, 'Πεινάνε! Βάλε ποπ κορν ή παγωτά', 'tray:shops');
  const bins = s.scenery.filter((i) => i.type === 'park_bin');
  if (s.litter.length > 5) {
    if (!hasStaff(s, 'cleaner')) add('cleaner', I.broom, 'Μαζεύτηκαν σκουπίδια. Πάρε έναν καθαριστή!', 'tray:staff');
    else if (bins.length < 1 + s.attractions.filter((a) => !isRide(a.type)).length) add('bins', I.trash, 'Βάλε κάδους κοντά στα μαγαζιά', 'take:park_bin');
    else if (s.litter.length > 14) add('cleaner', I.broom, 'Τα σκουπίδια είναι πολλά για έναν. Πάρε κι άλλον καθαριστή!', 'tray:staff');
  }
  const dear = s.attractions.find((a) => a.open && ATTRACTIONS[a.type].ticket > 0 && worth(s, a) === 'dear');
  if (dear) add('dear', I.coin, `Λένε πως είναι ακριβό: ${placeName(s, dear)}`, `see:${dear.id}`);
  if (!s.scenery.some((i) => i.type === 'park_bench') && want((p) => p.visitor!.tired > 0.6)) add('bench', I.tired, 'Κουράστηκαν. Βάλε μερικά παγκάκια!', 'take:park_bench');
  const line = s.attractions.find((a) => a.queue.length > ATTRACTIONS[a.type].seats * 1.6 + 3);
  if (line) { if (isRide(line.type) && !hasStaff(s, 'entertainer')) add('fun', I.fun, 'Μεγάλες ουρές! Ένας διασκεδαστής θα τις κάνει πιο χαρούμενες', 'tray:staff'); else add('more', I.queue, `Μεγάλη ουρά: ${placeName(s, line)}. Χτίσε άλλο ένα!`, isRide(line.type) ? 'tray:rides' : 'tray:shops'); }
  const rides = Object.keys(ATTRACTIONS).filter((t) => isRide(t as AttractionType) && allowed(s, t as AttractionType)) as AttractionType[], fresh = rides.filter((t) => !s.attractions.some((a) => a.type === t)).sort((a, b) => ATTRACTIONS[a].price - ATTRACTIONS[b].price)[0];
  const beauty = s.scenery.reduce((v, i) => v + SCENERY[i.type].beauty, 0);
  if (s.attractions.length && beauty < s.attractions.length * 0.8) add('pretty', I.scenery, 'Λίγα λουλούδια και δέντρα θα το ομορφύνουν', 'tray:scenery');
  if (fresh && s.attractions.length && (s.money === null || s.money >= ATTRACTIONS[fresh].price + 500)) add('variety', I.rides, `Κάτι καινούριο θα τους αρέσει: ${ATTRACTIONS[fresh].name}!`, `take:${fresh}`);
  if (s.calm) return out.filter((h) => h.key !== 'mechanic');
  return out;
}

export interface First { text: string; ok: boolean; act: string }
/** The first steps: path, ride, its entrance on the path, shop, staff. */
export function firstSteps(sim: ParkApi, laid: number): First[] {
  const s = sim.state, rides = s.attractions.filter((a) => isRide(a.type)), lesson = parkLevelOf(s)?.lesson;
  const shop = (type: AttractionType, text: string): First => ({ text, ok: s.attractions.some((a) => a.type === type && sim.reachable(a.id)), act: `take:${type}` });
  if (lesson === 'shops') return [shop('popcorn', 'Βάλε ποπ κορν'), shop('lemonade', 'Βάλε λεμονάδες'), shop('toilets', 'Βάλε τουαλέτες')];
  if (lesson === 'tidy') return [
    { text: 'Πάρε έναν καθαριστή', ok: hasStaff(s, 'cleaner') > 0, act: 'tray:staff' }, { text: 'Πάρε έναν μηχανικό', ok: hasStaff(s, 'mechanic') > 0, act: 'tray:staff' },
    { text: 'Βάλε έναν κάδο κοντά στα μαγαζιά', ok: s.scenery.some((i) => i.type === 'park_bin'), act: 'take:park_bin' }, { text: 'Βάλε ένα παγκάκι', ok: s.scenery.some((i) => i.type === 'park_bench'), act: 'take:park_bench' },
  ];
  if (lesson === 'pretty') return (['flower_bed', 'park_tree', 'topiary'] as const).map((t) => ({ text: `Βάλε: ${SCENERY[t].name}`, ok: s.scenery.some((i) => i.type === t), act: `take:${t}` })).concat({ text: 'Διάλεξε κι ένα στολίδι δικό σου', ok: s.scenery.some((i) => i.type === 'fountain' || i.type === 'flag_pole'), act: 'tray:scenery' });
  if (lesson === 'money') return [{ text: 'Διάλεξε ένα παιχνίδι', ok: rides.length > 0, act: 'tray:rides' }, { text: 'Ένωσε την είσοδό του με το μονοπάτι', ok: rides.some((a) => sim.reachable(a.id)), act: 'path' }, { text: 'Πάρε έναν μηχανικό', ok: hasStaff(s, 'mechanic') > 0, act: 'tray:staff' }];
  if (lesson === 'coaster') { const c = s.attractions.find((a) => a.type === 'coaster'); return [
    { text: 'Διάλεξε ένα έτοιμο τρενάκι', ok: !!c && complete(c), act: 'take:coaster' }, { text: 'Ένωσε την είσοδό του με το μονοπάτι', ok: !!c && sim.reachable(c.id), act: 'path' }, { text: 'Πάρε έναν μηχανικό', ok: hasStaff(s, 'mechanic') > 0, act: 'tray:staff' },
  ]; }
  if (lesson === 'ride') return [
    { text: 'Στρώσε μονοπάτι από την πύλη', ok: laid >= 3 || rides.some((a) => sim.reachable(a.id)), act: 'path' }, { text: 'Βάλε ένα καρουζέλ', ok: rides.length > 0, act: 'take:carousel' },
    { text: 'Ένωσε την είσοδό του με το μονοπάτι', ok: rides.some((a) => sim.reachable(a.id)), act: 'path' },
  ];
  return [
    { text: 'Στρώσε μονοπάτι από την πύλη', ok: laid >= 3 || rides.some((a) => sim.reachable(a.id)), act: 'path' },
    { text: 'Βάλε ένα παιχνίδι', ok: rides.length > 0, act: 'tray:rides' },
    { text: 'Ένωσε την είσοδό του με το μονοπάτι', ok: rides.some((a) => sim.reachable(a.id)), act: 'path' },
    { text: 'Βάλε ένα μαγαζί', ok: s.attractions.some((a) => !isRide(a.type) && sim.reachable(a.id)), act: 'tray:shops' },
    { text: `Πάρε ${hasStaff(s, 'mechanic') ? 'έναν καθαριστή' : 'κάποιον για βοήθεια'}`, ok: (Object.keys(STAFF) as StaffRole[]).some((r) => hasStaff(s, r) > 0), act: 'tray:staff' },
  ];
}
