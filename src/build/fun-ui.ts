/** The panel at the left with everything that is only for fun: parties of the park, the camera, the album; on a phone also what has no room at the top. */
import { I } from './icons';
import { albumCount } from './album-ui';
import type { Button } from './home';

export interface FunRow { act: string; icon: string; name: string; about: string; big?: boolean; off?: boolean; price?: string }
export const funPanel = (btn: Button, name: string, rows: FunRow[], o: { evening: boolean; narrow: boolean }): string => `<div class="bt-panel bt-fin" role="region" aria-label="${name}">${btn('fun', I.x, { cls: 'bt-close', label: 'Κλείσιμο' })}<h2>${name}</h2><div class="bt-funlist">${[
  ...rows,
  { act: 'photo', icon: I.camera, name: 'Φωτογραφία', about: 'Με αστεία κορνίζα' },
  { act: 'album', icon: I.album, name: 'Το άλμπουμ μου', about: `${albumCount()} αυτοκόλλητα` },
  ...(o.narrow ? [{ act: 'prizes', icon: I.gift, name: 'Βραβεία', about: 'Στολές, στολίδια και δυνάμεις' }, { act: 'evening', icon: o.evening ? I.sun : I.moon, name: o.evening ? 'Ξημέρωσε!' : 'Βράδιασε!', about: o.evening ? 'Κάνε το μέρα' : 'Κάνε το βράδυ' }] : []),
].map((r: FunRow) => btn(r.act, `${r.icon}<span><b>${r.name}</b><small>${r.about}</small></span>${r.price ?? ''}`, { cls: r.big ? 'big' : '', off: r.off, label: `${r.name}. ${r.about}` })).join('')}</div></div>`;
