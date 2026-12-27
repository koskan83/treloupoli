/** Which events are worth a message, and what it says. The calm rule: one message per thing, and only if the player can do something about it. */
import { ILLNESSES, ROOMS } from '../core/catalog';
import { endlessRound } from '../core/levels';
import type { GameState, Illness, RoomType, SimEvent } from '../core/types';
import { curing, hasStaff, isOpen, lockOf, roomLabel } from './facts';
import { happeningWords } from './happening';
import { I } from './icons';
import { BOOK, euro, personName } from './texts';
import type { Toast } from './toasts';

export interface News { event(e: SimEvent): void; /** a few times a second: somebody waits for a room that does not exist */ look(): void }
export function buildNews(st: () => GameState, toast: Toast): News {
  const name = (id: number): string => { const s = st(), r = s.rooms.find((v) => v.id === id); return r ? roomLabel(s, r) : 'Ένα δωμάτιο'; };
  return {
    event(e) {
      const s = st();
      switch (e.type) {
        case 'wages': toast(`Πλήρωσες μισθούς: ${euro(e.amount)}`, I.staff, '', { key: 'wages', cool: 50 }); break;
        case 'help': toast(`Ο δήμαρχος σου έστειλε δώρο ${euro(e.amount)} για να συνεχίσεις!`, I.coin, 'good'); break;
        case 'round': { // what came along with it is worth a word too
          const old = endlessRound(e.round - 1).illnesses, fresh = endlessRound(e.round).illnesses.find((i) => !old.includes(i));
          toast(`Γύρος ${e.round}!${e.amount ? ` Δώρο ${euro(e.amount)}.` : ''}${fresh ? ` Έρχεται και: ${ILLNESSES[fresh].name}` : ''}`, I.star, 'good'); break;
        }
        case 'smoking': if (!hasStaff(s, 'handyman')) toast(`Καπνίζει: ${name(e.roomId)}. Ένας επιστάτης θα το έφτιαχνε!`, I.smoke, 'warn', { go: 'hands', key: 'smoking', cool: 60 }); break;
        case 'broke': toast(`Μπουμ! Χάλασε: ${name(e.roomId)}`, I.smoke, 'bad', { go: `goto:${e.roomId}`, key: `broke${e.roomId}`, cool: 5 }); break;
        case 'repaired': toast(`Σαν καινούριο: ${name(e.roomId)}`, I.wrench, 'good', { key: `fix${e.roomId}`, cool: 30 }); break;
        case 'researched': toast(`Βρήκαμε κάτι καινούριο: ${ROOMS[e.room].name}!`, I.idea, 'good', { go: `room:${e.room}` }); break;
        case 'trained': { const p = s.people.find((v) => v.id === e.personId); if (p) toast(`Νέο αστέρι! ${personName(p)}`, I.star, 'good', { go: `who:${p.id}` }); break; }
        case 'tired': { // with a staff room they go there on their own
          const p = s.people.find((v) => v.id === e.personId);
          if (p && !s.rooms.some((r) => r.type === 'staffroom')) toast(`Κουράστηκε: ${personName(p)}${isOpen(s, 'staffroom') ? '. Χτίσε ένα δωμάτιο ξεκούρασης!' : ''}`, I.energy, '', { go: isOpen(s, 'staffroom') ? 'room:staffroom' : `who:${p.id}`, key: 'tired', cool: 90 });
          break;
        }
        case 'happening': { const w = happeningWords(e); if (w) toast(w.text, w.icon, w.tone); break; }
      }
    },
    look() {
      const s = st(), has = (t: RoomType): boolean => s.rooms.some((r) => r.type === t);
      for (const p of s.people) {
        if (p.kind !== 'patient' || p.activity === 'leaving') continue;
        const want: RoomType[] = p.stage === 'treat' ? curing(p.look) : p.stage === 'scan' ? ['scanner'] : [];
        if (!want.length || want.some(has)) continue;
        const t = want.find((v) => isOpen(s, v)) ?? want.find((v) => lockOf(s, v)?.by === 'research'); if (!t) continue;
        const open = isOpen(s, t);
        toast(p.stage === 'scan' ? `Κάποιοι χρειάζονται σαρωτή${open ? '. Χτίσε έναν!' : ''}` : `${BOOK[p.look as Illness].name}: ${open ? `θέλει ${ROOMS[t].name}` : 'ψάξε τη θεραπεία με έρευνα'}`, I.rooms, 'warn', { go: open ? `room:${t}` : 'lab', key: `need${t}`, cool: 75 });
        return;
      }
    },
  };
}
