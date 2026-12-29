/**
 * The main menu: choose the hospital or the fun park. Light on purpose: no 3D, only what the two games left in the storage.
 * ?q= and ?webgl go along to the game. Old addresses of the hospital (/?new=level3) are sent to its own page.
 */
import './hub.css';
import '../offline';
import { LOGO as HOSPITAL_LOGO, I } from '../build/icons';
import { audio } from '../audio/engine';
import { allQuiet, followSwitches, toggleMute } from '../build/sounds';
import { starsOf as hospitalStars } from '../build/progress';
import { LEVELS } from '../core/levels';
import { PARK_LEVELS } from '../park/core/levels';
import { LOGO as PARK_LOGO } from '../park/ui/icons';
import { starsOf as parkStars } from '../park/ui/progress';
import { NAME_MAX, allPeople, allPlays, keepName, myPlays, readName, seesAll } from '../player';
import { HOSPITAL, PARK, buildShelf, goKey, readLast } from '../saves';
import { albumBody, albumCount } from '../build/album-ui';
import { canInstall, install, offline } from './install';
import { askFile, downloadText, fileName, packAll, putAll, readAll, readGame } from '../files';

const q = new URLSearchParams(location.search);
if (q.has('metritis')) { // remembered on this device, and gone from the address so that it is not passed on with a shared link
  seesAll(q.get('metritis')); q.delete('metritis'); history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
}
interface Game { id: string; key: string; page: string; name: string; about: string; logo: string; pic: string; levels: { id: number }[]; stars(id: number): number }
const GAMES: Game[] = [
  { id: 'hospital', key: HOSPITAL, page: 'hospital.html', name: 'Νοσοκομείο', about: 'Χτίσε δωμάτια και γιάτρεψε τις πιο αστείες αρρώστιες', logo: HOSPITAL_LOGO, pic: 'menu/hospital.jpg', levels: LEVELS, stars: hospitalStars },
  { id: 'park', key: PARK, page: 'park.html', name: 'Λούνα Παρκ', about: 'Στήσε τρενάκια, παιχνίδια και μαγαζιά για όλους', logo: PARK_LOGO, pic: 'menu/park.jpg', levels: PARK_LEVELS, stars: parkStars },
];
const FACE = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="12" fill="#FFD25E"/><circle cx="11" cy="13" r="2.500" fill="#34507A"/><circle cx="21" cy="13" r="2.500" fill="#34507A"/><path d="M9 19c2 6 12 6 14 0z" fill="#FF7F6B"/></svg>';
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
  <button type="button" id="mute"></button><header><h1>Τρελούπολη</h1><p>Τι θα παίξουμε;</p><div class="who"><button type="button" id="name"></button><span id="plays"></span></div></header><div class="games">${GAMES.map(card).join('')}</div><nav id="tools" aria-label="Τα πράγματά μου">${tools()}</nav>`;
  showMute(); showWho();
}
/** Things for this device: everything into a file and back. */
const tools = (): string => `<button type="button" data-tool="album">${I.album}<span>Το άλμπουμ μου <small>${albumCount()}</small></span></button>${canInstall() ? `<button type="button" data-tool="install">${I.plus}<span>Βάλε το στη συσκευή σου</span></button>` : ''}<button type="button" data-tool="keep">${I.toFile}<span>Κράτα τα όλα σε αρχείο</span></button><button type="button" data-tool="bring">${I.fromFile}<span>Φέρ’ τα από αρχείο</span></button>`;
/** A short word, or a question when there is something to say yes to. */
function say(title: string, text: string, yes = '', then: () => void = () => { /* only read */ }): void {
  const d = document.createElement('dialog'); d.className = 'ask'; d.setAttribute('aria-labelledby', 'says');
  d.innerHTML = `<form method="dialog">${FACE}<h2 id="says">${title}</h2><p>${text}</p><button class="go" value="ok">${yes || 'Εντάξει'}</button>${yes ? '<button class="skip" value="no">Όχι τώρα</button>' : ''}</form>`;
  d.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) audio().play('tap'); });
  d.addEventListener('close', () => { d.remove(); if (yes && d.returnValue === 'ok') then(); });
  document.body.append(d); d.showModal();
}
function album(): void {
  const d = document.createElement('dialog'); d.className = 'ask album'; d.setAttribute('aria-labelledby', 'albums');
  d.innerHTML = `<form method="dialog"><h2 id="albums">Το άλμπουμ μου</h2>${albumBody()}<button class="go" value="ok">Πίσω</button></form>`;
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); d.addEventListener('close', () => { audio().play('close'); d.remove(); }); document.body.append(d); d.showModal(); d.scrollTop = 0;
}
function tool(what: string): void {
  if (what === 'album') { album(); return; }
  if (what === 'install') { void install().then((how) => { if (how === 'ios') say('Βάλε το στην οθόνη σου', 'Πάτα το κουμπί «Κοινή χρήση» κάτω στο Safari και μετά «Προσθήκη στην οθόνη Αφετηρίας».'); }); return; }
  if (what === 'keep') { audio().play('save'); downloadText(fileName('ola'), packAll()); say('Το αρχείο κατέβηκε!', 'Έχει μέσα παιχνίδια, αστέρια, βραβεία και αυτοκόλλητα. Άνοιξέ το σε άλλη συσκευή με το «Φέρ’ τα από αρχείο».'); }
  else if (what === 'bring') askFile((text) => {
    const all = readAll(text), one = all ? null : readGame(text);
    if (all) say('Να τα φέρουμε όλα;', 'Ό,τι έχει το αρχείο θα μπει στη θέση όσων έχεις τώρα σε αυτή τη συσκευή: παιχνίδια, αστέρια, βραβεία και αυτοκόλλητα.', 'Ναι, φέρ’ τα', () => {
      if (putAll(all)) { audio().play('win'); show(); say('Έτοιμο!', 'Όλα είναι εδώ. Καλή διασκέδαση!'); } else { audio().play('nope'); say('Δεν χώρεσαν', 'Δεν υπάρχει αρκετός χώρος σε αυτή τη συσκευή. Όλα έμειναν όπως ήταν.'); }
    });
    else if (one) say('Αυτό είναι ένα παιχνίδι', `Άνοιξέ το μέσα από ${one.of === 'park' ? 'το Λούνα Παρκ' : 'το Νοσοκομείο'}: Μενού, Αποθηκευμένα, «Άνοιξε από αρχείο».`);
    else { audio().play('nope'); say('Δεν το γνωρίζω', 'Αυτό το αρχείο δεν είναι από την Τρελούπολη.'); }
  });
}
const times = (n: number): string => (n === 1 ? '1 φορά' : `${n.toLocaleString('el-GR')} φορές`);
let everybody: number | null = null, people: number | null = null;
/** the name (a press changes it) and how often the game was played: on this device, and by everybody (only for the owner, see seesAll) */
function showWho(): void {
  const name = readName(), b = document.getElementById('name')!, mine = myPlays();
  b.innerHTML = `${FACE}<b>${name ? esc(name) : 'Γράψε όνομα'}</b>`; b.setAttribute('aria-label', name ? `Παίζει: ${name}. Άλλαξε όνομα` : 'Γράψε το όνομά σου');
  document.getElementById('plays')!.textContent = [people === null ? '' : `Έπαιξαν ${people === 1 ? '1 άτομο' : `${people.toLocaleString('el-GR')} άτομα`}`, everybody ? `Παίχτηκε ${times(everybody)}` : '', mine ? `Εσύ έπαιξες ${times(mine)}` : ''].filter(Boolean).join(' · ');
}
const countPlays = (): void => { if (seesAll()) void Promise.all([allPeople(), allPlays()]).then(([p, n]) => { people = p ?? people; everybody = n ?? everybody; showWho(); }); };
function askName(): void {
  const d = document.createElement('dialog'); d.className = 'ask'; d.setAttribute('aria-labelledby', 'asks');
  d.innerHTML = `<form method="dialog">${FACE}<h2 id="asks">Πώς σε λένε;</h2><input name="who" maxlength="${NAME_MAX}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" placeholder="Το όνομά σου" aria-labelledby="asks" autofocus><button class="go" value="ok">Πάμε!</button><button class="skip" value="skip" formnovalidate>Χωρίς όνομα</button></form>`;
  const field = d.querySelector('input')!; field.value = readName() ?? '';
  d.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) audio().play('tap'); });
  d.addEventListener('close', () => { // Escape leaves the name as it was
    keepName(d.returnValue === 'ok' ? field.value : d.returnValue === 'skip' ? '' : readName() ?? ''); d.remove(); showWho(); document.getElementById('name')!.focus({ preventScroll: true });
  });
  document.body.append(d); d.showModal(); field.select();
}
/** says what a press does, like the one in the games */
function showMute(): void { const b = document.getElementById('mute')!, off = allQuiet(), say = off ? 'Άνοιξε τον ήχο' : 'Κλείσε τον ήχο'; b.innerHTML = off ? I.mute : I.sound; b.title = say; b.setAttribute('aria-label', say); }

if (['new', 'fresh', 'crowd', 'evening'].some((k) => q.has(k))) location.replace(`hospital.html${location.search}`);
else {
  show(); countPlays(); if (readName() === null) askName();
  audio().song('menu'); // heard from the first touch on: before that browsers keep every page silent
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('#mute')) { toggleMute(); showMute(); audio().play('switch'); return; }
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tool]'); if (t) { audio().play('open'); tool(t.dataset.tool!); return; }
    if ((e.target as HTMLElement).closest('#name')) { audio().play('open'); askName(); return; }
    if ((e.target as HTMLElement).closest('a')) audio().play('tap', { volume: 0.7 });
    const a = (e.target as HTMLElement).closest<HTMLElement>('a[data-go]'); if (!a?.dataset.go) return;
    try { sessionStorage.setItem(goKey(a.dataset.key!), a.dataset.go); } catch { /* blocked: the game opens in its own menu */ }
  });
  offline(() => { document.getElementById('tools')!.innerHTML = tools(); });
  followSwitches(() => { show(); countPlays(); }); // back from a game: its stars and its save are new
}
