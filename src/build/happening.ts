/** Offer and banner of whatever special is going on. */
import type { GameState, HappeningKind, SimEvent } from '../core/types';
import { ROOMS } from '../core/catalog';
import { clockText, curing } from './facts';
import { I } from './icons';
import type { Html } from './screens';
import { BOOK, euro, personName } from './texts';

const ICON: Record<HappeningKind, string> = { emergency: I.siren, epidemic: I.germ, vip: I.crown };
export function happeningPanel({ btn, pic }: Html, s: GameState): string {
  const h = s.happening; if (!h) return '';
  const ill = h.illness ? BOOK[h.illness].name.toLowerCase() : '', left = Math.max(0, h.until - s.tick), time = clockText(left), prize = h.reward > 0 && s.money !== null ? `<em class="bt-price">+${euro(h.reward)}</em>` : '';
  const face = h.illness ? pic(`look:${h.illness}`, 'bt-mini') : pic('look:vip', 'bt-mini');
  if (h.phase === 'offered') {
    const rooms = h.illness ? curing(h.illness) : [], none = rooms.length > 0 && !s.rooms.some((r) => rooms.includes(r.type));
    return `<div class="bt-panel bt-hap offer" role="group" aria-label="Επείγον"><div class="bt-haptop">${face}<div><b>Επείγον!</b><p>${h.need === 1 ? 'Ένας άρρωστος' : `${h.need} άρρωστοι`} με ${ill}. Να έρθουν εδώ;</p>${none ? `<small class="want">Δεν έχεις ακόμα: ${ROOMS[rooms[0]].name}</small>` : ''}</div><span class="bt-count${left < 100 ? ' soon' : ''}" role="timer" aria-label="Απομένουν ${time}">${I.clock}<b>${time}</b></span></div>
      <div class="bt-row">${btn('answer:yes', `${I.ok}<span>Ναι, ας έρθουν!</span>${prize}`, { cls: 'bt-wide bt-go' })}${btn('answer:no', '<span>Όχι τώρα</span>', { cls: 'bt-wide' })}</div></div>`;
  }
  const vip = s.people.find((p) => p.kind === 'vip');
  const [name, say] = h.kind === 'vip' ? [vip ? personName(vip) : 'Σπουδαίος επισκέπτης', 'Βλέπει το νοσοκομείο'] : [h.kind === 'epidemic' ? 'Επιδημία!' : 'Επείγον!', `Κάνε τους καλά: ${ill}`];
  const pc = Math.round(Math.min(1, h.done / Math.max(1, h.need)) * 100);
  return btn('happening', `${ICON[h.kind]}${face}<span class="bt-hapsay"><b>${name}</b><span>${say}</span><span class="bt-meter good" aria-hidden="true"><i style="width:${Math.max(pc, 3)}%"></i></span></span><span class="bt-hapnum"><b>${h.done}/${h.need}</b><small class="${left < 200 ? 'want' : ''}">${time}</small></span>`,
    { cls: `bt-panel bt-hap ${h.kind}`, label: `${name} ${say}. ${h.done} από ${h.need}. Απομένουν ${time}. Πάτα για να δεις πού είναι.` });
}
type Hap = Extract<SimEvent, { type: 'happening' }>;
/** what to say when something begins or ends; null = the banner says it all */
export function happeningWords(e: Hap): { text: string; icon: string; tone: string } | null {
  const icon = ICON[e.kind], prize = e.amount > 0 ? ` Δώρο ${euro(e.amount)}!` : '';
  if (e.what === 'won') return { icon, tone: 'good', text: (e.kind === 'vip' ? 'Ο επισκέπτης έφυγε ενθουσιασμένος!' : e.kind === 'epidemic' ? 'Η επιδημία πέρασε. Μπράβο!' : 'Το επείγον πήγε τέλεια!') + prize };
  if (e.what === 'lost') return { icon, tone: '', text: e.kind === 'vip' ? 'Ο επισκέπτης έφυγε. Την άλλη φορά θα του αρέσει πιο πολύ!' : 'Δεν προλάβαμε όλους. Δεν πειράζει, την άλλη φορά!' };
  return null;
}
