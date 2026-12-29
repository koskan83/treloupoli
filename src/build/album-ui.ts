/** The sticker album as HTML, the same in both games and in the main menu. What is in it: src/album.ts. */
import { PAGES, STICKERS, found, type Sticker } from '../album';
import './album.css';

const WHERE = { hospital: 'Νοσοκομείο', park: 'Λούνα Παρκ', both: 'Παντού' } as const;
export const stickerPic = (id: string): string => `<img src="${import.meta.env.BASE_URL}menu/album/${id}.webp" alt="" width="128" height="128" loading="lazy" draggable="false">`;
export const albumCount = (): string => `${Object.keys(found()).length} από ${STICKERS.length}`;
export function albumBody(): string {
  const have = found(), n = Object.keys(have).length;
  const one = (s: Sticker): string => {
    const got = have[s.id] !== undefined;
    return `<li class="${got ? 'got' : ''}">${stickerPic(s.id)}${got ? '' : '<i aria-hidden="true">?</i>'}<b>${s.name.replace(/Σπαγγετο|Ουρανιο|Μαρμελα|Κουνελ(?=αυ)/, '$&&shy;')}</b><small>${got ? `Το βρήκες ${new Date(have[s.id]).toLocaleDateString('el-GR', { day: 'numeric', month: 'short' })}` : s.how}</small>${got ? '' : `<em>${WHERE[s.where]}</em>`}</li>`;
  };
  return `<div class="al"><p class="al-sum"><b>${n}</b> από ${STICKERS.length} αυτοκόλλητα${n === STICKERS.length ? '. Τα βρήκες όλα, μπράβο!' : ''}</p>${PAGES.map((p) => `<section><h3>${p.name}<small>${p.list.filter((s) => have[s.id] !== undefined).length}/${p.list.length}</small></h3><ul>${p.list.map(one).join('')}</ul></section>`).join('')}</div>`;
}
export const albumCard = (icon: string, close: string): string => `<div class="bt-panel bt-menu bt-album" role="dialog" aria-modal="true" aria-label="Το άλμπουμ μου"><div class="bt-brand">${icon}<div><h2>Το άλμπουμ μου</h2></div>${close}</div>${albumBody()}</div>`;
/** what to say about new stickers */
export const foundText = (list: Sticker[]): string => (list.length === 1 ? `Νέο αυτοκόλλητο: ${list[0].name}!` : `${list.length} νέα αυτοκόλλητα για το άλμπουμ σου!`);
