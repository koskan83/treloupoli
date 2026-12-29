/** Which events are worth a message. One message per thing, and mostly when the player can do something about it. */
import type { ParkEvent, ParkState } from '../core/types';
import type { Toast } from '../../build/toasts';
import { hasStaff } from './hints';
import { funNews } from './fun';
import { I } from './icons';
import { euro, placeName } from './texts';

export function buildNews(st: () => ParkState, toast: Toast): (e: ParkEvent) => void {
  const name = (id: number): string => { const s = st(), a = s.attractions.find((v) => v.id === id); return a ? placeName(s, a) : 'Ένα παιχνίδι'; };
  let sad: number[] = [];
  return (e) => {
    const s = st();
    const w = funNews(e); if (w) { toast(w.text, w.icon, w.tone, w.go ? { go: w.go } : {}); return; }
    switch (e.type) {
      case 'wages': toast(`Πλήρωσες μισθούς: ${euro(e.amount)}`, I.staff, '', { key: 'wages', cool: 90 }); break;
      case 'help': toast(`Ο δήμαρχος σου έστειλε δώρο ${euro(e.amount)} για να συνεχίσεις!`, I.coin, 'good'); break;
      case 'round': toast(`Γύρος ${e.round}!${e.amount ? ` Δώρο ${euro(e.amount)}.` : ''} Έρχεται κι άλλος κόσμος`, I.star, 'good'); break;
      case 'smoking': if (!hasStaff(s, 'mechanic')) toast(`Καπνίζει: ${name(e.id)}. Ένας μηχανικός θα το έφτιαχνε!`, I.smoke, 'warn', { go: 'hands', key: 'smoking', cool: 60 }); break;
      case 'broke': toast(`Σταμάτησε: ${name(e.id)}. ${hasStaff(s, 'mechanic') ? 'Όλοι κατέβηκαν με ασφάλεια' : 'Πάρε έναν μηχανικό να το φτιάξει!'}`, I.smoke, 'bad', { go: hasStaff(s, 'mechanic') ? `see:${e.id}` : 'hands', key: `broke${e.id}`, cool: 10 }); break;
      case 'repaired': toast(`Σαν καινούριο: ${name(e.id)}`, I.wrench, 'good', { key: `fix${e.id}`, cool: 30 }); break;
      case 'dizzy': if (!hasStaff(s, 'cleaner')) toast('Κάποιος ζαλίστηκε. Ένας καθαριστής θα βοηθούσε!', I.dizzy, '', { go: 'hands', key: 'dizzy', cool: 120 }); break;
      case 'leftSad': { // one is nothing, several in a short time are worth a word
        sad = sad.filter((t) => s.tick - t < 600); sad.push(s.tick);
        if (sad.length >= 4) { toast('Μερικοί φεύγουν στενοχωρημένοι. Δες τι λείπει!', I.sad, 'warn', { go: 'rating', key: 'sad', cool: 120 }); sad = []; }
      }
    }
  };
}
