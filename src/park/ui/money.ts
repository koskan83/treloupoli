/** Where the money went in the last minutes. */
import { TICKS_PER_SECOND, type ParkState } from '../core/types';
import { btn } from './dom';
import { I } from './icons';
import { euro } from './texts';

type Entry = 'ride' | 'shop' | 'help' | 'back' | 'wages' | 'buy';
const MINUTES = 5;
export interface Ledger { event(kind: Exclude<Entry, 'buy' | 'back'>, amount: number, tick: number): void; /** whatever changed without an event was bought or given back */ watch(s: ParkState): void; html(s: ParkState): string }
export function buildLedger(start: number | null): Ledger {
  let known = start, list: { t: number; k: Entry; n: number }[] = [];
  const add = (k: Entry, n: number, t: number): void => { const l = list.at(-1); if (l && l.k === k && l.t === t) l.n += n; else list.push({ t, k, n }); };
  return {
    event(k, n, t) { if (known !== null) known += k === 'wages' ? -n : n; add(k, n, t); },
    watch(s) {
      if (s.money === null || known === null) { known = s.money; return; }
      const d = s.money - known; known = s.money;
      if (d) add(d < 0 ? 'buy' : 'back', Math.abs(d), s.tick);
      const old = s.tick - MINUTES * 60 * TICKS_PER_SECOND;
      if (list.length && list[0].t < old) list = list.filter((e) => e.t >= old);
    },
    html(s) {
      const sum = (k: Entry): number => list.reduce((n, e) => n + (e.k === k ? e.n : 0), 0);
      const rows = ([['ride', 'Εισιτήρια στα παιχνίδια', 1], ['shop', 'Μαγαζιά', 1], ['help', 'Δώρο του δημάρχου', 1], ['back', 'Πήρες πίσω', 1], ['wages', 'Μισθοί', -1], ['buy', 'Αγορές', -1]] as const).map(([k, name, sign]) => ({ k, name, sign, n: sum(k) })).filter((r) => r.n || (r.k !== 'help' && r.k !== 'back'));
      const top = Math.max(1, ...rows.map((r) => r.n)), all = rows.reduce((n, r) => n + r.n * r.sign, 0);
      const signed = (n: number): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${euro(n)}`;
      return `<div class="bt-panel bt-fin" role="region" aria-label="Τα χρήματά μας">${btn('purse', I.x, { cls: 'bt-close', label: 'Κλείσιμο' })}<h2>Τα χρήματά μας</h2><b class="bt-now">${euro(s.money ?? 0)}</b><small>Τα τελευταία ${MINUTES} λεπτά</small>
        <ul>${rows.map((r) => `<li class="${r.sign > 0 ? 'in' : 'out'}"><span>${r.name}</span><b>${signed(r.n * r.sign)}</b><div aria-hidden="true"><i style="width:${r.n ? Math.max(4, Math.round((r.n / top) * 100)) : 0}%"></i></div></li>`).join('')}</ul>
        <p class="bt-total"><span>Όλα μαζί</span><b class="${all < 0 ? 'out' : 'in'}">${signed(all)}</b></p></div>`;
    },
  };
}
