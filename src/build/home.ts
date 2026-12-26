/** The first page of both games: go on, new game, levels, the other game. Words and HTML only; the clicks live in the index.ts of each game. */
import { I } from './icons';

export type Page = 'home' | 'new' | 'levels';
export type Button = (act: string, inner: string, o?: { cls?: string; on?: boolean; off?: boolean; label?: string; x?: string }) => string;
export interface Row { act: string; art: string; tint: 'a' | 'b' | 'c' | 'd'; name: string; about: string }

export const choice = (btn: Button, r: Row, cls = ''): string =>
  btn(r.act, `<span class="bt-art ${r.tint}">${r.art}</span><span class="bt-words"><b>${r.name}</b><span>${r.about}</span></span>`, { cls: `bt-choice ${cls}`, label: `${r.name}. ${r.about}` });
const dialog = (cls: string, name: string, inner: string): string => `<div class="bt-panel bt-menu ${cls}" role="dialog" aria-modal="true" aria-label="${name}">${inner}</div>`;

/** `resume` = what is waiting to be played on, null when there is nothing */
export const homePage = (btn: Button, o: { logo: string; title: string; resume: string | null; rows: Row[]; calm: string }): string => dialog('bt-home', 'Αρχικό μενού', `
  <div class="bt-brand">${o.logo}<div><h2>${o.title}</h2><p>Τι θα παίξουμε;</p></div></div>
  ${o.resume === null ? '' : btn('resume', `${I.s1}<span><b>Συνέχεια</b><small>${o.resume}</small></span>`, { cls: 'bt-wide bt-go bt-goon', label: `Συνέχεια: ${o.resume}` })}
  <div class="bt-rows">${o.rows.map((r, i) => choice(btn, r, o.resume === null && i === 0 ? 'bt-first1' : '')).join('')}</div>${o.calm}`);
/** The levels in two groups: lessons, then the real ones. */
export const levelPath = (lessons: string[], rest: string[]): string => ([['Μαθαίνουμε', lessons], ['Τώρα εσύ! Κάθε πίστα και λίγο πιο δύσκολη', rest]] as const)
  .map(([name, list]) => `<section class="bt-group"><h3>${name}</h3><ol class="bt-path" style="--n:${list.length}">${list.join('')}</ol></section>`).join('');
/** A page behind the first one, with the way back. */
export const innerPage = (btn: Button, name: string, body: string, cls = ''): string => dialog(cls, name, `<div class="bt-brand">${btn('page:home', I.back, { cls: 'bt-sq bt-back', label: 'Πίσω στο αρχικό μενού' })}<div><h2>${name}</h2></div></div>${body}`);
