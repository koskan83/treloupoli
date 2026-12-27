/** The card with everything that points open, the same in both games: words and HTML only. The clicks live in the index.ts of each game, the rules in src/prizes.ts. */
import { ITEMS } from '../core/items';
import { ALL_POWERS, COINS, POWERS, hurryLeft, restLeft, type Power, type Resting } from '../core/powers';
import { SCENERY } from '../park/core/catalog';
import type { GameId } from '../player';
import { OUTFITS, PRIZES, lockedAt, nextPrize, purse, wearing, type HospitalDecor, type Outfit, type ParkDecor, type Prize } from '../prizes';
import { I } from './icons';
import { innerPage, pointsText, type Button } from './home';
import type { Toast } from './toasts';

export const OUTFIT_NAMES: Record<Outfit, string> = { party: 'Καπέλα για πάρτι', pirate: 'Πειρατές', wizard: 'Μάγοι', hero: 'Σούπερ ήρωες', crown: 'Βασιλικές κορόνες' };
const POWER_WORDS: Record<Power, { name: string; about: string; icon: string; done: string }> = {
  coins: { name: 'Βροχή από νομίσματα', about: `Σου δίνει ${COINS} €`, icon: I.coin, done: `Βρέχει νομίσματα! +${COINS} €` },
  quick: { name: 'Όλοι τρέχουν', about: `Όλοι πάνε πιο γρήγορα για ${POWERS.quick.lasts} δευτερόλεπτα`, icon: I.energy, done: 'Φύγαμε! Όλοι τρέχουν!' },
  joy: { name: 'Χαρά για όλους', about: 'Όλοι γίνονται χαρούμενοι', icon: I.happy, done: 'Όλοι χαμογελάνε!' },
  fix: { name: 'Μαγική επισκευή', about: 'Ό,τι χάλασε φτιάχνει αμέσως', icon: I.wrench, done: 'Όλα σαν καινούρια!' },
};
const n = (v: number): string => v.toLocaleString('el-GR');
const nameOf = (p: Prize, game?: GameId): string => (p.kind === 'outfit' ? `Στολή: ${OUTFIT_NAMES[p.id]}` : p.kind === 'power' ? `Δύναμη: ${POWER_WORDS[p.id].name}` : game ? `Στολίδι: ${game === 'park' ? SCENERY[p.park].name : ITEMS[p.hospital].name}` : 'Καινούριο στολίδι');
/** says once what has just opened; several at once share one message */
export const tellPrizes = (got: Prize[], game: GameId, toast: Toast): void => { if (got.length) toast(got.length === 1 ? `Ξεκλείδωσες! ${nameOf(got[0], game)}` : `Ξεκλείδωσες ${got.length} βραβεία!`, I.gift, 'good', { go: 'prizes' }); };
export const powerDone = (p: Power): [string, string] => [POWER_WORDS[p].done, POWER_WORDS[p].icon];
/** under a card that is still shut */
export const lockLine = (at: number): string => `<small class="bt-at">${n(at)} πόντοι</small>`;
/** the prize that comes next, with a bar */
export function nextLine(): string {
  const p = nextPrize(), have = purse(); if (!p) return `<p class="bt-nextprize">${I.gift}<span><b>Τα ξεκλείδωσες όλα!</b></span></p>`;
  const from = PRIZES[PRIZES.indexOf(p) - 1]?.at ?? 0, left = p.at - have;
  return `<div class="bt-nextprize">${I.gift}<span><small>Επόμενο βραβείο</small><b>${nameOf(p)}</b><span class="bt-meter good" role="meter" aria-label="Επόμενο βραβείο: ${nameOf(p)}" aria-valuemin="0" aria-valuemax="${p.at}" aria-valuenow="${have}"><i style="width:${Math.round(((have - from) / (p.at - from)) * 100)}%"></i></span><small>${left === 1 ? 'Θέλεις ακόμα έναν πόντο' : `Θέλεις ακόμα ${n(left)} πόντους`}</small></span></div>`;
}

export interface PrizeView {
  game: GameId;
  pic(k: `item:${HospitalDecor | ParkDecor}` | `wear:${Outfit}`): string;
  /** the running game; null in front of the start menu */
  now: { tick: number; money: number | null; resting?: Resting; /** the engine says yes */ can(p: Power): boolean } | null;
  /** opened from the menu: the arrow leads back there */
  page: boolean;
}
export function prizesCard(btn: Button, o: PrizeView): string {
  const worn = wearing(o.game), shut = (inner: string, at: number): string => `<span class="bt-shut">${inner}<i>${I.lock}</i></span>|${lockLine(at)}`;
  const powers = ALL_POWERS.map((p) => {
    const w = POWER_WORDS[p], at = lockedAt(p), rest = o.now ? Math.ceil(restLeft(o.now, p) / 10) : 0, busy = !!o.now && p === 'quick' && hurryLeft(o.now) > 0;
    const say = at !== null ? `${n(at)} πόντοι` : !o.now ? 'Τη βρίσκεις μέσα στο παιχνίδι' : busy ? 'Τώρα τρέχουν!' : rest ? `Ξεκουράζεται: ${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}` : p === 'coins' && o.now.money === null ? 'Εδώ όλα είναι δωρεάν' : !o.now.can(p) ? (p === 'fix' ? 'Τίποτα δεν χάλασε' : 'Δεν είναι κανείς εδώ ακόμα') : 'Πάτα με!';
    const ready = at === null && !!o.now && !rest && o.now.can(p);
    return btn(`power:${p}`, `<i class="bt-powericon">${at === null ? w.icon : I.lock}</i><span><b>${w.name}</b><span>${w.about}</span><small>${say}</small></span>`, { cls: `bt-power${ready ? ' ready' : ''}${at === null ? '' : ' locked'}`, off: !ready, label: `${w.name}. ${w.about}. ${say}` });
  }).join('');
  const outfits = [btn('wear:none', `<span class="bt-shut bare">${I.x}</span><b>Τα δικά τους</b>`, { cls: 'bt-card', on: !worn, label: 'Χωρίς στολή' }), ...OUTFITS.map((v) => {
    const at = lockedAt(v), [art, line] = at === null ? [o.pic(`wear:${v}`), ''] : shut(o.pic(`wear:${v}`), at).split('|');
    return btn(`wear:${v}`, `${art}<b>${OUTFIT_NAMES[v]}</b>${line}`, { cls: `bt-card${at === null ? '' : ' locked'}`, on: worn === v, off: at !== null, label: `Στολή: ${OUTFIT_NAMES[v]}${at === null ? '' : `, ${n(at)} πόντοι`}` });
  })].join('');
  const decor = PRIZES.filter((p) => p.kind === 'decor').map((p) => {
    const id = o.game === 'park' ? p.park : p.hospital, name = o.game === 'park' ? SCENERY[p.park].name : ITEMS[p.hospital].name, at = lockedAt(id), [art, line] = at === null ? [o.pic(`item:${id}`), o.now ? '<small class="bt-at">Βάλ’ το!</small>' : ''] : shut(o.pic(`item:${id}`), at).split('|');
    return btn(`take:${id}`, `${art}<b>${name}</b>${line}`, { cls: `bt-card${at === null ? '' : ' locked'}`, off: at !== null || !o.now, label: `${name}${at === null ? '' : `, ${n(at)} πόντοι`}` });
  }).join('');
  const body = `<p class="bt-note">Κάθε πόντος από το ατελείωτο παιχνίδι μετράει εδώ, και από τα δύο παιχνίδια μαζί. Ό,τι ανοίξεις το έχεις για πάντα και παντού!</p>
    <div class="bt-purseline"><p class="bt-score"><b>${pointsText(purse())}</b><span>έχεις μαζέψει συνολικά</span></p>${nextLine()}</div>
    <section><h3>Δυνάμεις</h3><div class="bt-powers">${powers}</div></section>
    <section><h3>Στολές</h3><div class="bt-prizerow">${outfits}</div></section>
    <section><h3>Στολίδια</h3><div class="bt-prizerow">${decor}</div></section>`;
  if (o.page) return innerPage(btn, 'Βραβεία', body, 'bt-prizes');
  return `<div class="bt-panel bt-menu bt-prizes" role="dialog" aria-modal="true" aria-label="Βραβεία"><div class="bt-brand">${I.gift}<div><h2>Βραβεία</h2></div>${btn('resume', I.x, { cls: 'bt-sq bt-shutcard', label: 'Κλείσε' })}</div>${body}</div>`;
}
/** coins, hearts or stars from above, for a moment */
export function shower(root: HTMLElement, p: Power): void {
  const d = document.createElement('div'), r = Math.random; d.className = 'bt-shower'; d.setAttribute('aria-hidden', 'true');
  d.innerHTML = Array.from({ length: 34 }, () => `<i style="left:${(r() * 100).toFixed(1)}%;animation-delay:${(r() * 0.9).toFixed(2)}s;animation-duration:${(1.5 + r()).toFixed(2)}s;--turn:${Math.round(r() * 500 - 250)}deg;--drift:${Math.round(r() * 80 - 40)}px">${POWER_WORDS[p].icon}</i>`).join('');
  root.append(d); setTimeout(() => d.remove(), 3600);
}
