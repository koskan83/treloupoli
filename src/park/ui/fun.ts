/** Words and HTML for what makes one day in the park different: happenings, weather, parties. */
import { TICKS_PER_SECOND, type HappeningKind, type ParkApi, type ParkEvent, type ParkState, type PartyKind, type Season, type Weather } from '../core/types';
import { PARTY, lively, partyWait, seasonOf, weatherOf } from '../core/days';
import type { FunRow } from '../../build/fun-ui';
import type { Html } from './html';
import { I } from './icons';
import { euro, reason } from './texts';

const clock = (ticks: number): string => { const v = Math.max(0, Math.ceil(ticks / TICKS_PER_SECOND)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
const WORDS: Record<HappeningKind, { icon: string; name: string; say: string; start: string; won: string; lost: string }> = {
  trip: { icon: I.trip, name: 'Σχολική εκδρομή!', say: 'Μια βόλτα για κάθε παιδί', start: 'Έρχεται ένα ολόκληρο σχολείο!', won: 'Η τάξη πέρασε τέλεια!', lost: 'Το σχολικό έφυγε. Την άλλη φορά θα προλάβουν όλοι!' },
  birthday: { icon: I.cake, name: 'Γενέθλια!', say: 'Θέλουν κεράσματα από τα μαγαζιά', start: 'Κάποιος έχει γενέθλια στο πάρκο σου!', won: 'Τι ωραίο πάρτι!', lost: 'Το πάρτι τελείωσε. Χρόνια πολλά!' },
  star: { icon: I.famous, name: 'Μια διασημότητα!', say: 'Θέλει 3 διαφορετικά παιχνίδια', start: 'Μια διασημότητα ήρθε στο πάρκο σου!', won: 'Η διασημότητα το λέει παντού: τέλειο πάρκο!', lost: 'Η διασημότητα έφυγε. Θα ξανάρθει!' },
  ducks: { icon: I.duck, name: 'Το έσκασαν οι πάπιες!', say: 'Πάτα τες για να τις πιάσεις', start: 'Οι πάπιες το έσκασαν! Πάτα τες με το δάχτυλο', won: 'Όλες οι πάπιες γύρισαν σπίτι!', lost: 'Οι πάπιες γύρισαν μόνες τους στη λίμνη.' },
};
export function happeningPanel({ btn }: Html, s: ParkState): string {
  const h = s.fun?.now; if (!h) return '';
  const w = WORDS[h.kind], time = clock(h.until - s.tick), pc = Math.round(Math.min(1, h.done / Math.max(1, h.need)) * 100);
  return btn('happening', `${w.icon}<span class="bt-hapsay"><b>${w.name}</b><span>${w.say}</span><span class="bt-meter good" aria-hidden="true"><i style="width:${Math.max(pc, 3)}%"></i></span></span><span class="bt-hapnum"><b>${h.done}/${h.need}</b><small class="${h.until - s.tick < 200 ? 'want' : ''}">${time}</small></span>`,
    { cls: 'bt-panel bt-hap', label: `${w.name} ${w.say}. ${h.done} από ${h.need}. Απομένουν ${time}. Πάτα για να δεις πού είναι.` });
}
export function funNews(e: ParkEvent): { text: string; icon: string; tone: string; go?: string } | null {
  if (e.type === 'party') return e.what === 'parade' ? { text: 'Ξεκινά η παρέλαση! Όλοι στον δρόμο!', icon: I.parade, tone: 'good' } : { text: 'Κοιτάξτε ψηλά!', icon: I.firework, tone: 'good' };
  if (e.type !== 'happening') return null;
  const w = WORDS[e.kind], gift = e.amount > 0 ? ` Δώρο ${euro(e.amount)}!` : '';
  return e.what === 'started' ? { text: w.start, icon: w.icon, tone: 'good', go: 'happening' } : { text: e.what === 'won' ? w.won + gift : w.lost, icon: w.icon, tone: e.what === 'won' ? 'good' : '' };
}

const SKY: Record<Weather, { name: string; icon: string; say: string }> = {
  sun: { name: 'Λιακάδα', icon: I.sun, say: 'Βγήκε ο ήλιος!' }, rain: { name: 'Βροχή', icon: I.rain, say: 'Βρέχει! Όλοι ψάχνουν παιχνίδια με σκεπή' },
  heat: { name: 'Ζέστη', icon: I.heat, say: 'Τι ζέστη! Όλοι θέλουν παγωτό και λεμονάδα' }, snow: { name: 'Χιόνι', icon: I.snow, say: 'Χιονίζει! Κανείς δεν θέλει να βραχεί' },
};
const YEAR: Record<Season, string> = { spring: 'Άνοιξη', summer: 'Καλοκαίρι', autumn: 'Φθινόπωρο', winter: 'Χειμώνας' };
export const skyStat = (s: ParkState): string => { if (!lively(s)) return ''; const w = SKY[weatherOf(s)], y = YEAR[seasonOf(s)]; return `<span class="bt-stat pk-sky" data-tip="${y}, ${w.name.toLowerCase()}" role="img" aria-label="${y}, ${w.name.toLowerCase()}">${w.icon}<b>${y}</b></span>`; };
/** says once when the weather turns */
export function weatherNews(st: () => ParkState): () => { text: string; icon: string } | null {
  let was = weatherOf(st());
  return () => { const now = weatherOf(st()); if (now === was) return null; was = now; return { text: SKY[now].say, icon: SKY[now].icon }; };
}
export function partyRows({ tag }: Html, sim: ParkApi): FunRow[] {
  const s = sim.state, wait = partyWait(s), run = s.fun?.party?.what;
  return ([['parade', I.parade, 'Παρέλαση', 'Άρματα και μουσική σε όλο το πάρκο'], ['fireworks', I.firework, 'Πυροτεχνήματα', 'Όλοι σταματούν και κοιτούν ψηλά']] as [PartyKind, string, string, string][]).map(([what, icon, name, about]) => {
    const c = sim.check({ type: 'party', what }); // the reason it cannot be now, in words of its own
    const say = c.ok ? about : run ? (run === what ? 'Γίνεται τώρα!' : 'Μετά από τη γιορτή') : wait ? `Ξανά σε ${clock(wait)}` : c.problem === 'notNow' && what === 'parade' ? 'Θέλει πιο μακρύ μονοπάτι' : c.problem === 'notNow' ? 'Όχι σε αυτή την πίστα' : reason(c);
    return { act: `party:${what}`, icon, name, about: say, big: c.ok, off: !c.ok, price: tag(PARTY[what].price) };
  });
}
