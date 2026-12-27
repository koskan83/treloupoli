/**
 * The main menu: choose the hospital or the fun park. Light on purpose: no 3D, only what the two games left in the storage.
 * ?q= and ?webgl go along to the game. Old addresses of the hospital (/?new=level3) are sent to its own page.
 */
import './hub.css';
import { LOGO as HOSPITAL_LOGO, I } from '../build/icons';
import { starsOf as hospitalStars } from '../build/progress';
import { LEVELS } from '../core/levels';
import { PARK_LEVELS } from '../park/core/levels';
import { LOGO as PARK_LOGO } from '../park/ui/icons';
import { starsOf as parkStars } from '../park/ui/progress';
import { HOSPITAL, PARK, buildShelf, goKey, readLast } from '../saves';

const q = new URLSearchParams(location.search);
interface Game { id: string; key: string; page: string; name: string; about: string; logo: string; pic: string; levels: { id: number }[]; stars(id: number): number }
const GAMES: Game[] = [
  { id: 'hospital', key: HOSPITAL, page: 'hospital.html', name: 'Νοσοκομείο', about: 'Χτίσε δωμάτια και γιάτρεψε τις πιο αστείες αρρώστιες', logo: HOSPITAL_LOGO, pic: 'menu/hospital.jpg', levels: LEVELS, stars: hospitalStars },
  { id: 'park', key: PARK, page: 'park.html', name: 'Λούνα Παρκ', about: 'Στήσε τρενάκια, παιχνίδια και μαγαζιά για όλους', logo: PARK_LOGO, pic: 'menu/park.jpg', levels: PARK_LEVELS, stars: parkStars },
];
const esc = (v: string): string => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const has = (key: string): boolean => { try { return localStorage.getItem(key) !== null; } catch { return false; } };

function card(g: Game): string {
  const stars = g.levels.reduce((n, l) => n + g.stars(l.id), 0), won = g.levels.filter((l) => g.stars(l.id) > 0).length, last = has(g.key), seen = readLast(g.key), saved = buildShelf(g.key).list().length;
  const to = g.page + location.search, first = !last && !won;
  // go on with the last game; the very first time the first lesson starts at once; else the levels
  const big = last ? { go: '1', href: to, pic: seen?.pic ? `<img src="${seen.pic}" alt="">` : `<i>${I.s1}</i>`, name: 'Συνέχεια', small: seen?.title ?? 'Το παιχνίδι σου' }
    : first ? { go: `level${g.levels[0].id}`, href: to, pic: `<i>${I.s1}</i>`, name: 'Παίξε', small: 'Μαθαίνεις βήμα βήμα' }
      : { go: '', href: `${to}#levels`, pic: `<i>${I.s1}</i>`, name: 'Παίξε', small: 'Διάλεξε πίστα' };
  return `<article class="${g.id}" aria-labelledby="${g.id}">
    <div class="pic"><img src="${import.meta.env.BASE_URL}${g.pic}" alt="" width="1120" height="630" draggable="false"></div>
    <div class="words"><span class="logo">${g.logo}</span><div><h2 id="${g.id}">${g.name}</h2><p>${g.about}</p></div></div>
    <a class="big" href="${big.href}" data-key="${g.key}" data-go="${big.go}" aria-label="${g.name}: ${big.name}. ${esc(big.small)}">${big.pic}<span><b>${big.name}</b><small>${esc(big.small)}</small></span></a>
    <div class="more"><a href="${to}#levels" aria-label="${g.name}: πίστες. Κέρδισες ${won} από ${g.levels.length}, ${stars} αστέρια">${I.flag}<span><b>Πίστες</b><small>${won} από ${g.levels.length}</small></span></a>${saved ? `<a href="${to}#saves" aria-label="${g.name}: αποθηκευμένα, ${saved}">${I.save}<span><b>Αποθηκευμένα</b><small>${saved === 1 ? '1 παιχνίδι' : `${saved} παιχνίδια`}</small></span></a>` : ''}</div>
    <div class="stars" role="img" aria-label="${stars} από ${g.levels.length * 3} αστέρια">${I.star}<b>${stars}</b><small>/${g.levels.length * 3}</small></div>
  </article>`;
}
function show(): void {
  document.getElementById('hub')!.innerHTML = `<div class="sky" aria-hidden="true"><i></i><i></i><i></i><svg viewBox="0 0 1600 420" preserveAspectRatio="none"><path d="M0 170C260 40 520 60 800 150s560 60 800-50v320H0z" fill="#CDEBD9"/><path d="M0 250c300-110 560-40 820 10s520-10 780-90v250H0z" fill="#A9DDB4"/><path d="M0 330c240-60 520-60 800-20s560 20 800-40v150H0z" fill="#7CC96B"/></svg></div>
  <header><h1>Τρελούπολη</h1><p>Τι θα παίξουμε;</p></header><div class="games">${GAMES.map(card).join('')}</div>`;
}

if (['new', 'fresh', 'crowd', 'evening'].some((k) => q.has(k))) location.replace(`hospital.html${location.search}`);
else {
  show();
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('a[data-go]'); if (!a?.dataset.go) return;
    try { sessionStorage.setItem(goKey(a.dataset.key!), a.dataset.go); } catch { /* blocked: the game opens in its own menu */ }
  });
  addEventListener('pageshow', (e) => { if (e.persisted) show(); }); // back from a game: its stars and its save are new
}
