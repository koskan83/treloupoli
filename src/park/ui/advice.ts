/** What to build next in the park, most useful first. Words and rules only, without the page, so that the tests can ask it too. Every advice names the tool that does it (an `act` of index.ts). */
import { ATTRACTIONS, SCENERY, isRide } from '../core/catalog.ts';
import { READY_TRACKS, trackPrice } from '../core/coaster.ts';
import { allowed } from '../core/levels.ts';
import { growPrice, grown } from '../core/paths.ts';
import type { AttractionType, ParkApi } from '../core/types.ts';

export interface Advice { key: string; text: string; act: string; /** euros it takes, when they are not there yet */ save?: number }
const ALL = Object.keys(ATTRACTIONS) as AttractionType[], SPARE = 500, FULL = 0.55;
/** a coaster is worth nothing without its rails */
export const least = (t: AttractionType): number => ATTRACTIONS[t].price + (t === 'coaster' ? Math.min(...READY_TRACKS.map((r) => trackPrice(r.track))) : 0);
/** people waiting from which one more is worth it. The engine lets no line grow past 20 */
export const longLine = (t: AttractionType): number => Math.min(15, Math.round(ATTRACTIONS[t].seats * 1.2 + 4));

/** `last` = key of the advice on the screen, so that it does not come and go with every visitor */
export function advice(sim: ParkApi, last = ''): Advice[] {
  const s = sim.state, out: Advice[] = [], A = s.map.area, has = (t: AttractionType): boolean => s.attractions.some((a) => a.type === t), can = (n: number): boolean => s.money === null || s.money >= n;
  const add = (key: string, text: string, act: string, price = 0): void => { out.push({ key, text, act, ...(can(price) ? {} : { save: price }) }); };
  const cheap = (l: AttractionType[]): AttractionType[] => l.filter((t) => allowed(s, t)).sort((a, b) => least(a) - least(b)), rides = cheap(ALL.filter(isRide)), fresh = rides.filter((t) => !has(t))[0];
  if (!s.attractions.some((a) => isRide(a.type))) { if (fresh) add(`take:${fresh}`, `Χτίσε το πρώτο σου παιχνίδι: ${ATTRACTIONS[fresh].name}!`, `take:${fresh}`, least(fresh)); return out; }
  const taken = s.attractions.reduce((v, a) => v + ATTRACTIONS[a.type].w * ATTRACTIONS[a.type].d, 0) + s.paths.reduce((v, p) => v + p, 0) * 4, full = taken > A.w * A.d * FULL;
  const more = (['e', 's'] as const).map((side) => grown(s.map, side)).filter((m) => m !== null).map((m) => growPrice(s.map, m)), land = (text: string): void => { if (more.length) add('land', text, 'tray:land', Math.min(...more)); };
  // the longest line, measured by what this kind can carry
  const lines = s.attractions.filter((a) => a.open && !a.broken && allowed(s, a.type)).map((a) => ({ t: a.type, k: a.queue.length / longLine(a.type) })).filter((l) => l.k >= (last === `more:${l.t}` ? 0.5 : 1)).sort((a, b) => b.k - a.k);
  if (lines.length) { const { t } = lines[0]; if (full && more.length) land('Μεγάλες ουρές και λίγος χώρος. Μεγάλωσε το πάρκο!'); else add(`more:${t}`, `Μεγάλη ουρά: ${ATTRACTIONS[t].name}. Χτίσε άλλο ένα!`, `take:${t}`, least(t)); }
  // before anybody has to ask for them
  if (s.stats.arrived > 5) {
    if (!has('toilets') && allowed(s, 'toilets')) add('take:toilets', 'Δεν έχεις τουαλέτες. Χτίσε μερικές!', 'take:toilets', least('toilets'));
    if (!has('lemonade') && allowed(s, 'lemonade')) add('take:lemonade', 'Βάλε λεμονάδες για όσους διψάνε', 'take:lemonade', least('lemonade'));
    const food = cheap(['popcorn', 'ice_cream']); if (food.length && !food.some(has)) add(`take:${food[0]}`, `Βάλε κάτι να τρώνε: ${ATTRACTIONS[food[0]].name}!`, `take:${food[0]}`, least(food[0]));
  }
  const beauty = s.scenery.reduce((v, i) => v + SCENERY[i.type].beauty, 0);
  if (beauty < s.attractions.length * 0.8) add('pretty', 'Λίγα λουλούδια και δέντρα θα το ομορφύνουν', 'tray:scenery');
  if (full && !out.some((a) => a.key === 'land')) land('Το πάρκο γέμισε. Μεγάλωσε τον χώρο!');
  if (fresh) add(`take:${fresh}`, `Κάτι καινούριο θα τους αρέσει: ${ATTRACTIONS[fresh].name}!`, `take:${fresh}`, least(fresh) + (s.money !== null ? SPARE : 0));
  else { const shop = cheap(ALL.filter((t) => !isRide(t))).find((t) => !has(t)); if (shop && !out.some((a) => a.act === `take:${shop}`)) add(`take:${shop}`, `Κάτι καινούριο θα τους αρέσει: ${ATTRACTIONS[shop].name}!`, `take:${shop}`, least(shop)); }
  // what can be done now comes before what has to wait for money, except the lines
  return [...out.filter((a) => !a.save || a.key.startsWith('more:')), ...out.filter((a) => a.save && !a.key.startsWith('more:'))];
}
