/**
 * Building tools and menus of the fun park. The contract is in the comments of ParkCtx and ParkTools.
 * All changes go through run(); pointer moves are only noted and handled once per frame in update().
 */
import * as THREE from 'three/webgpu';
import { buildToasts, type Toast } from '../../build/toasts';
import { confetti } from '../../build/screens';
import { landTray } from '../../build/trays';
import { allowed, parkPoints } from '../core/levels';
import { ATTRACTIONS, GROW, STAFF, complete, footprint, isRide } from '../core/catalog';
import { TILE, type AttractionType, type Attraction, type GrowSide, type ParkApi, type ParkCheck, type ParkCommand, type ParkEvent, type ParkPerson, type PartyKind, type Rect, type Rot, type Scenery, type StaffRole } from '../core/types';
import { fixedTiles, grown } from '../core/paths';
import { MAX_PRICE, attractionCard, sceneryCard, staffCard, visitorCard } from './cards';
import { btn, buildPut, clamp, esc } from './dom';
import { buildGhost, type Tone } from './ghost';
import { firstSteps, hints, visitors, working } from './hints';
import type { Html, ThumbKey } from './html';
import { I as ALL } from '../../build/icons';
import { I, LOGO } from './icons';
import { buildLedger } from './money';
import { buildNews } from './news';
import { calmWanted, keepCalm, keepStars, levelOpen, noteScore } from './progress';
import { audio } from '../../audio/engine';
import { muteButton, showTab, type Page } from '../../build/home';
import { buildBell, buildVoice, followSwitches, pieceSound, toggleMute, toggleOne } from '../../build/sounds';
import { collect, lockedAt, wear, wearing, type Outfit } from '../../prizes';
import type { Power } from '../../core/powers';
import { prizesCard, powerDone, shower, tellPrizes } from '../../build/prizes-ui';
import type { SaveDesk } from '../../saves';
import { askFile, downloadText, fileName } from '../../files';
import { firstIn, firstPanel, gameName, goalsPanel, hintPanel, lostCard, menuCard, nextLevel, ratingPanel, wonCard, type Card, type NewPark } from './screens';
import { bestRot, between, defOf, doorTile, inRect, isAttraction, isPath, joined, stroke, tileAt, type What } from './spots';
import { STAFF_WORDS, euro, personName, placeName, reason } from './texts';
import { renderThumbs } from './thumbs';
import { attractionTray, coasterTray, sceneryTray, staffTray } from './trays';
import { openBuilder, type Builder } from './builder';
import { READY_TRACKS } from '../core/coaster';
import { parkFinds, stick } from '../../album';
import { albumCard, foundText, stickerPic } from '../../build/album-ui';
import { funPanel } from '../../build/fun-ui';
import { buildPhoto } from '../../build/photo';
import { happeningPanel, partyRows, skyStat, weatherNews } from './fun';
import '../../build/build.css';
import '../../build/panels.css';
import './park.css';

export type { NewPark } from './screens';
export type Speed = 0 | 1 | 2 | 4;
export interface ParkCtx {
  sim: ParkApi; scene: THREE.Scene; camera: THREE.PerspectiveCamera; canvas: HTMLCanvasElement;
  /** a fresh object: origin = middle of the footprint, front = +Z */ model(w: What): THREE.Object3D;
  /** rails of a coaster, in the frame of its station */ trackModel(track: string, id?: number, from?: number): THREE.Object3D;
  /** shows a coaster with other rails, train at `time`; null = as built */ draft(id: number | null, track?: string, time?: number): void;
  /** eyes in the front car of a coaster; null = back to the usual view */ ride(id: number | null): void; /** seconds into its run, 0 = in the station */ rideTime(id: number): number | null;
  /** not drawn while it is carried to another place, nor whoever is on it */ hide(id: number | null): void;
  /** glides there and shows about `size` cells */ look(x: number, z: number, size: number): void;
  /** point of the ground under clientX, clientY */ groundAt(x: number, y: number): { x: number; z: number } | null;
  pickPerson(x: number, y: number): number | null;
  /** id of an attraction or a piece of scenery */ pickItem(x: number, y: number): number | null;
  headOf(id: number, out: THREE.Vector3): boolean;
  /** a duck on the loose */ duckAt(x: number, y: number): number | null; /** something nice happened there */ sparkle(x: number, y: number, z: number): void;
  /** false: one finger or the left button no longer moves the camera */ setCameraDragEnabled(on: boolean): void;
  setSpeed(v: Speed): void; setEvening(on: boolean): void;
  /** what everybody wears, null = their own clothes */ dress(o: Outfit | null): void; focus(x: number, z: number): void;
  newGame(kind: NewPark): void;
  /** leaves for the main menu */ toGames(): void; desk: SaveDesk; /** page of the menu that is shown first */ openPage?: Page;
  /** the park behind the start menu is only a backdrop */ startMenu: boolean; /** a saved park was opened: show the menu in front of it, paused */ openMenu: boolean; evening: boolean;
}
export interface ParkTools {
  update(t: number, dt: number): void;
  /** true = used */ onTap(x: number, y: number): boolean;
  onHover(x: number, y: number, isMouse: boolean): void;
  onEvent(e: ParkEvent): void;
  /** somebody was touched */ onMeet(id: number): void;
  /** the camera of the coaster took a picture of the ride */ onPhoto(pic: HTMLCanvasElement): void;
  /** something is being built or carried: no other hover or tap effects then */ readonly active: boolean;
}

type Tray = 'rides' | 'shops' | 'scenery' | 'staff' | 'land' | null;
type Sel = { k: 'person' | 'place' | 'scenery'; id: number } | null;
interface Hold { what: What; rot: Rot; manual: boolean; x: number; z: number; set: boolean; check: ParkCheck | null; /** its entrance is joined to the gate */ met: boolean; touch: boolean; key: string; /** rails that come with a coaster */ track: string; /** what stands already and is only moved; null = something new */ id: number | null }
interface Path { erase: boolean; from: [number, number] | null; to: [number, number] | null; tiles: [number, number][]; rects: Rect[]; check: ParkCheck; cost: number; key: string; /** what the eraser went over in this drag */ swept: [number, number][] }
type Drag = { id: number; sx: number; sy: number; x: number; y: number; moved: boolean } & ({ k: 'path' } | { k: 'ghost'; ox: number; oz: number } | { k: 'staff'; pid: number; dead: boolean });

const OK: ParkCheck = { ok: true }, SLOP = 6;
const CAMERA_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];

export function buildParkTools(ctx: ParkCtx): ParkTools {
  const { sim, canvas, camera } = ctx, st = (): typeof sim.state => sim.state;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const ghost = buildGhost(ctx.model, still);
  ctx.scene.add(ghost.group);

  // ---------------------------------------------------------------- state
  let tray: Tray = null, hold: Hold | null = null, path: Path | null = null, doze = false, sending = false, rails: Builder | null = null, riding: number | null = null;
  let sel: Sel = null, over: Sel = null, ask: { text: string; yes: string; act: () => void; /** nothing gets lost */ mild?: boolean } | null = null;
  let card: Card | null = ctx.startMenu ? 'start' : ctx.openMenu ? 'menu' : st().level?.result === 'lost' ? 'lost' : null, paper = '', page: Page = ctx.openPage ?? 'home', saving: '' | 'busy' | 'saved' | 'full' = '', pick = st().level?.id ?? nextLevel();
  const small = matchMedia('(max-width:620px)').matches;
  let hinted = '', goalsFolded = small, firstFolded = small, left: 'money' | 'rating' | 'fun' | null = null, firstOver = false;
  let speed: Speed = 1, lastSpeed: Speed = 1, sentSpeed: Speed = 1, evening = ctx.evening, following: number | null = null;
  let drag: Drag | null = null, dragged = false, touch = matchMedia('(pointer:coarse)').matches, shift = false;
  let ptr: { x: number; y: number } | null = null, fresh = false, right: { x: number; y: number } | null = null, from: HTMLElement | null = null;
  const down = new Set<number>(), ledger = buildLedger(st().money);
  let dirty = true, clock = 0, rev = -1, on = joined(st()), barAt = 0;
  const placeOf = (id: number): Attraction | undefined => st().attractions.find((a) => a.id === id);
  const sceneryOf = (id: number): Scenery | undefined => st().scenery.find((a) => a.id === id);
  const personOf = (id: number): ParkPerson | undefined => st().people.find((p) => p.id === id);
  const purse = (): number | null => st().money;
  const voice = buildVoice(() => ({ hand: hold, open: [card, tray, ask && 'ask', sel && `sel ${sel.k} ${sel.id}`, left, path && `path ${path.erase}`, doze && 'doze', sending && 'sending', rails && 'rails', riding !== null && 'riding', !goalsFolded && 'goals', !firstFolded && 'first'] }), purse), bell = buildBell();
  /** every command of the player goes through here, so its sound is chosen in one place */
  const run = (c: ParkCommand): ParkCheck => { const before = purse(); return voice.did(c.type, sim.do(c), before); };
  const rectOf = (s: Sel): Rect | null => {
    if (!s || s.k === 'person') return null;
    const i = s.k === 'place' ? placeOf(s.id) : sceneryOf(s.id); if (!i) return null;
    const d = defOf(i.type), [w, dd] = footprint(d.w, d.d, i.rot); return { x: i.x, z: i.z, w, d: dd };
  };

  /** tiles laid by the player: joined, inside the fence, without the two that are always there */
  const laid = (): number => { let n = -2; for (const k of on) { const [x, z] = k.split(',').map(Number); if (inRect(st().map.area, x, z)) n++; } return n; };

  // the first steps never come back once done, also after a reload: the park is remembered by its seed
  const FIRST_KEY = 'themehospital.park.first.v1';
  try { firstOver = localStorage.getItem(FIRST_KEY) === String(st().seed); } catch { /* blocked */ }
  const watchFirst = (): void => {
    if (firstOver || card === 'start') return;
    if (!st().level) { firstOver = true; return; }
    const next = firstSteps(sim, laid()).find((v) => !v.ok); bell(next?.text, !card && !left && !firstFolded); if (next) return;
    firstOver = true; toast('Μπράβο! Το πάρκο σου άνοιξε', I.happy, 'good');
    try { localStorage.setItem(FIRST_KEY, String(st().seed)); } catch { /* blocked */ }
  };
  if (!ctx.startMenu && st().level?.result === 'won') keepStars(st().level!.id, Math.max(1, st().level!.stars));

  // ---------------------------------------------------------------- page
  const ui = document.createElement('div');
  ui.className = 'bt pk';
  ui.innerHTML = `<header class="bt-head"><div class="bt-title">${LOGO}<h1>Λούνα Παρκ Τρελούπολης</h1></div><div class="bt-stats"></div></header>
    <div class="bt-top"></div><div class="bt-hapslot"></div><div class="bt-left"><div class="bt-slot bt-moneyslot"></div><div class="bt-slot bt-goalslot"></div><div class="bt-slot bt-firstslot"></div></div><aside class="bt-side" aria-live="off"></aside>
    <div class="bt-dock"><div class="bt-toasts" role="status"></div><div class="bt-tray"></div><div class="bt-bar"></div></div>
    <div class="bt-bubble" hidden></div><div class="bt-label pk-cost" hidden></div><div class="bt-carry" hidden></div><div class="bt-card-back" hidden></div><div class="bt-ask" hidden></div>`;
  document.body.append(ui);
  const el = (c: string): HTMLElement => ui.querySelector<HTMLElement>('.bt-' + c)!;
  const E = { stats: el('stats'), top: el('top'), hap: el('hapslot'), side: el('side'), toasts: el('toasts'), tray: el('tray'), bar: el('bar'), bubble: el('bubble'), label: el('label'), carry: el('carry'), ask: el('ask'), head: el('head'), left: el('left'), money: el('moneyslot'), goals: el('goalslot'), first: el('firstslot'), dock: el('dock'), card: el('card-back') };
  const put = buildPut(), thumbs = new Map<ThumbKey, string>();
  const pic = (k: ThumbKey, cls = 'bt-pic'): string => (thumbs.has(k) ? `<img class="${cls}" src="${thumbs.get(k)}" alt="" draggable="false">` : `<span class="${cls} bt-wait"></span>`);
  const tag = (price: number): string => (purse() === null ? '' : `<em class="bt-price${price > purse()! ? ' dear' : ''}">${euro(price)}</em>`);
  const hire = (r: StaffRole, cls = ''): string => btn(`hire:${r}`, `${I.plus}<span>Πρόσλαβε${purse() === null ? '' : ` · ${euro(STAFF[r].price)}`}</span>`, { cls: `bt-wide bt-go ${cls}${purse() !== null && STAFF[r].price > purse()! ? ' dear' : ''}`, label: `Πρόσλαβε ${STAFF_WORDS[r].one}${purse() === null ? '' : `, ${euro(STAFF[r].price)}`}` });
  const h: Html = { btn, pic, tag, hire };
  const plain: Toast = buildToasts(E.toasts), toast: Toast = (text, icon, tone, o) => { if (tone === 'bad') voice.say('nope'); plain(text, icon, tone, o); }, news = buildNews(st, plain);
  // ---- stickers and pictures
  const praise = (ids: Iterable<string>): void => { const fresh = stick(ids); if (fresh.length) { plain(foundText(fresh), fresh.length === 1 ? stickerPic(fresh[0].id) : ALL.album, 'good'); audio().play('star', { volume: 0.6 }); } };
  const photo = buildPhoto({ ui, grab: (then) => ctx.desk.photo(then), title: () => (st().level ? `Λούνα Παρκ · ${gameName(st())}` : 'Λούνα Παρκ Τρελούπολης'), say: (n) => audio().play(n), taken: () => praise(['photo']), closed: () => { dirty = true; } });
  let ridePic: HTMLCanvasElement | null = null; const turned = weatherNews(st), narrow = (): boolean => innerWidth < 430;
  const oops = (c: ParkCheck): void => { if (!c.ok) toast(reason(c), I.x, 'bad'); };
  const undoButtons = (): string => btn('undo', I.undo, { tip: 'Αναίρεση', key: 'Ctrl Z', off: !sim.canUndo, cls: 'bt-sq' }) + btn('redo', I.redo, { tip: 'Ξανά', key: 'Ctrl Y', off: !sim.canRedo, cls: 'bt-sq' });

  const drawTop = (): void => {
    const s = st(), stat = (icon: string, n: number, tip: string, k: string): string => `<span class="bt-stat" data-s="${k}" data-tip="${tip}" role="img" aria-label="${tip}: ${n}">${icon}<b>${n}</b></span>`;
    put(E.stats, (s.money === null ? '' : btn('purse', `${I.coin}<b>${euro(s.money)}</b>`, { cls: `bt-stat bt-purse${s.money < 500 ? ' low' : ''}`, tip: 'Χρήματα', label: `Χρήματα: ${euro(s.money)}`, x: ` aria-expanded="${left === 'money'}"` }))
      + btn('rating', `${I.star}<b>${Math.floor(s.rating)}</b>`, { cls: 'bt-stat bt-purse pk-fame', tip: 'Πόσο καλό είναι το πάρκο, από 0 ως 100', label: `Βαθμός του πάρκου: ${Math.floor(s.rating)} στα 100`, x: ` aria-expanded="${left === 'rating'}"` })
      + stat(I.people, visitors(s).length, 'Επισκέπτες μέσα', 'people') + stat(I.happy, s.stats.happyLeft, 'Έφυγαν χαρούμενοι', 'leftHappy') + stat(I.sad, s.stats.sadLeft, 'Έφυγαν στενοχωρημένοι', 'leftSad') + skyStat(s));
    const sp = (v: Speed, icon: string, tip: string, key: string): string => btn(`speed:${v}`, icon, { tip, key, on: speed === v });
    put(E.top, `<div class="bt-speed" role="group" aria-label="Ταχύτητα">${sp(0, I.pause, 'Παύση', 'Space')}${sp(1, I.s1, 'Κανονικά', '1')}${sp(2, I.s2, 'Γρήγορα', '2')}${sp(4, I.s4, 'Πολύ γρήγορα', '3')}</div>`
      + btn('evening', evening ? I.sun : I.moon, { tip: evening ? 'Μέρα' : 'Βράδυ', key: 'L', cls: 'bt-round bt-night' }) + btn('fun', ALL.party, { tip: 'Γιορτές, φωτογραφίες, άλμπουμ', key: 'F', cls: 'bt-round', x: ` aria-expanded="${left === 'fun'}"` }) + (narrow() ? '' : btn('prizes', ALL.gift, { tip: 'Βραβεία', key: 'V', cls: 'bt-round' })) + (innerWidth < 375 ? '' : muteButton(btn)) + btn('menu', I.home, { tip: 'Μενού', key: 'O', cls: 'bt-round' }));
  };
  const drawLeft = (): void => {
    ui.classList.toggle('busy', !!(tray || hold || path || doze || rails)); ui.classList.toggle('building', !!rails); ui.classList.toggle('riding', riding !== null || !!rails?.inside); ui.classList.toggle('picked', !!sel);
    if (purse() === null && left === 'money') left = null;
    const news = card === 'start' ? '' : st().fun?.now?.kind ?? ''; put(E.hap, news ? happeningPanel(h, st()) : '', news); ui.classList.toggle('hap', !!news); ui.style.setProperty('--hap', `${news ? E.hap.offsetHeight + 12 : 0}px`);
    const list = card === 'start' ? [] : hints(sim, hinted), won = st().level?.result === 'won';
    put(E.money, left === 'money' ? ledger.html(st()) : left === 'rating' ? ratingPanel(h, sim, list.slice(0, 2)) : left === 'fun' ? funPanel(btn, 'Ώρα για γιορτή!', partyRows(h, sim), { evening, narrow: narrow() }) : '', left ?? '');
    put(E.goals, left || card === 'start' ? '' : goalsPanel(h, st(), goalsFolded));
    const first = !firstOver && !!st().level && !won;
    hinted = list[0]?.key ?? '';
    put(E.first, left || card === 'start' ? '' : first ? firstPanel(h, firstSteps(sim, laid()), firstFolded) : hintPanel(h, list[0]), first ? 'first' : 'hint');
  };
  const drawDock = (): void => {
    let bar = '', cards = '';
    const cancel = btn('cancel', I.x, { tip: 'Τέλος', key: 'Esc', cls: 'bt-sq bt-no' });
    if (riding !== null) {
      const a = placeOf(riding), away = !!ctx.rideTime(riding);
      bar = `<div class="bt-panel bt-holding pk-testbar">${I.train}<div class="bt-say"><b>${a ? placeName(st(), a) : ''}</b><p>${away ? 'Κρατήσου καλά!' : 'Σε λίγο φεύγουμε. Ανεβαίνει κόσμος…'}</p></div>${btn('getoff', `${I.x}<span>Κατέβα</span>`, { cls: 'bt-wide bt-go', tip: 'Κατέβα', key: 'Esc' })}</div>`;
    } else if (rails) bar = rails.html(h);
    else if (hold) {
      const bad = !!hold.check && !hold.check.ok, moving = hold.id !== null, many = !moving && !isAttraction(hold.what);
      const tip = hold.touch ? 'Σύρε το εκεί που θέλεις' : `<span>${moving ? 'Πάτα εκεί που θα μπει' : 'Πάτα για να το βάλεις'}${many ? '. Βάλε όσα θέλεις!' : ''}</span><small><kbd>R</kbd> ή δεξί κλικ: στροφή</small>`;
      bar = `<div class="bt-panel bt-holding">${pic(`item:${hold.what}`, 'bt-mini')}<div class="bt-say"><b>${defOf(hold.what).name}</b><p>${tip}</p></div>${moving || hold.what === 'coaster' ? '' : tag(defOf(hold.what).price)}
        ${btn('rotate', `${I.rotate}<span>Στροφή</span>`, { tip: 'Στροφή', key: 'R', cls: 'bt-wide' })}${hold.touch ? btn('drop', `${I.ok}<span>Εδώ!</span>`, { cls: 'bt-wide bt-go', off: bad }) : ''}${many ? undoButtons() : ''}${cancel}</div>`;
      if (hold.what === 'coaster' && !moving) cards = coasterTray(h, st(), hold.track);
    } else if (path) {
      bar = `<div class="bt-panel bt-holding pk-pathbar"><div class="pk-two" role="group" aria-label="Μονοπάτι">${btn('lay', `${I.path}<span>Στρώσε</span>`, { cls: 'bt-wide', on: !path.erase })}${btn('erase', `${I.erase}<span>Σβήσε</span>`, { cls: 'bt-wide', on: path.erase })}</div>
        <div class="bt-say"><b>${path.erase ? 'Σβήσε μονοπάτι' : 'Στρώσε μονοπάτι'}</b><p>Πάτα και σύρε πάνω στο ${path.erase ? 'μονοπάτι' : 'γρασίδι'}</p></div>${undoButtons()}${btn('cancel', `${I.ok}<span>Τέλος</span>`, { cls: 'bt-wide bt-go', tip: 'Τέλος', key: 'Esc' })}</div>`;
    } else {
      const big = (act: string, icon: string, name: string, key: string, is: boolean): string => btn(act, `${icon}<span>${name}</span>`, { cls: 'bt-big', on: is, tip: name, key });
      bar = `<nav class="bt-panel bt-tools" aria-label="Εργαλεία"><div class="pk-bigs">${big('path', I.path, 'Μονοπάτι', 'B', false)}${big('tray:rides', I.rides, 'Παιχνίδια', 'N', tray === 'rides')}${big('tray:shops', I.shops, 'Μαγαζιά', 'K', tray === 'shops')}${big('tray:scenery', I.scenery, 'Στολίδια', 'G', tray === 'scenery')}${big('tray:staff', I.staff, 'Προσωπικό', 'P', tray === 'staff')}${big('tray:land', I.land, 'Χώρος', 'H', tray === 'land')}</div><hr><div class="pk-small">${undoButtons()}${btn('doze', I.demolish, { tip: 'Γκρέμισμα', key: 'X', on: doze, cls: 'bt-sq' })}</div></nav>`;
      if (doze) cards = `<div class="bt-panel bt-hint">${I.demolish}<p>Πάτα ό,τι θέλεις να φύγει</p>${btn('cancel', `${I.ok}<span>Τέλος</span>`, { cls: 'bt-wide', tip: 'Τέλος', key: 'Esc' })}</div>`;
      else if (tray === 'rides' || tray === 'shops') cards = attractionTray(h, st(), tray, null);
      else if (tray === 'scenery') cards = sceneryTray(h, st(), null);
      else if (tray === 'staff') cards = staffTray(h, st());
      else if (tray === 'land') cards = landTray(h, { free: purse() === null, now: st().map.area, to: (side) => grown(st().map, side)?.area ?? null, price: (side) => sim.cost({ type: 'expand', side }), what: 'το πάρκο', most: GROW.maxW });
    }
    if (put(E.bar, bar, riding !== null ? 'ride' : rails ? 'rails' : hold ? `hold ${hold.what}` : path ? 'path' : 'tools')) barAt = performance.now();
    put(E.tray, cards, doze ? 'doze' : hold ? 'ready' : tray ?? '');
    E.tray.hidden = !cards;
  };
  const drawSide = (): void => {
    let html = '';
    const close = btn('close', I.x, { label: 'Κλείσιμο', cls: 'bt-close' });
    if (sel?.k === 'person') {
      const p = personOf(sel.id);
      if (!p) { select(null); return drawSide(); }
      if (!working(p)) sending = false;
      html = p.kind === 'visitor' ? visitorCard(h, st(), p, following === p.id, close) : staffCard(h, st(), p, { following: following === p.id, sending, close });
    } else if (sel?.k === 'place') {
      const a = placeOf(sel.id);
      if (!a) { select(null); return drawSide(); }
      html = attractionCard(h, st(), a, { cut: !sim.reachable(a.id), back: Math.abs(sim.cost({ type: 'removeAttraction', id: a.id })), close });
    } else if (sel?.k === 'scenery') {
      const i = sceneryOf(sel.id);
      if (!i) { select(null); return drawSide(); }
      html = sceneryCard(h, st(), i, Math.abs(sim.cost({ type: 'removeScenery', id: i.id })), close);
    }
    put(E.side, html, sel ? `${sel.k} ${sel.id}` : '');
  };
  const lost = (): boolean => st().level?.result === 'lost';
  const drawCard = (): void => {
    const was = E.card.dataset.k ?? '', now = card ?? '', seen = E.card.dataset.v ?? '', view = card === 'start' || card === 'menu' ? `${card} ${page}` : now;
    E.card.hidden = !card; E.card.dataset.k = now; E.card.dataset.v = view;
    if (card && card !== was) from = from ?? (document.activeElement as HTMLElement | null);
    put(E.card, card === 'album' ? albumCard(ALL.album, btn('resume', I.x, { cls: 'bt-sq bt-shutcard', label: 'Κλείσε' })) : card === 'prizes' || (card && page === 'prizes' && (card === 'start' || card === 'menu')) ? prizesCard(btn, { game: 'park', pic: (k) => h.pic(k as ThumbKey), page: card !== 'prizes', now: ctx.startMenu ? null : { tick: st().tick, money: st().money, resting: st().resting, can: (what) => sim.check({ type: 'power', what }).ok } }) : card === 'won' ? wonCard(h, st(), paper) : card === 'lost' ? lostCard(h, st()) : card ? menuCard(h, { page, pick, resume: card === 'menu' && !lost() ? st() : null, desk: ctx.desk, saving, calm: ctx.startMenu ? calmWanted() : st().calm }) : '', view);
    showTab(E.card);
    for (const e of [E.head, E.top, E.hap, E.left, E.side, E.dock]) e.inert = !!(card || ask);
    E.card.inert = !!ask;
    if (card && view !== seen) { E.card.scrollTop = 0; if (!ask) (E.card.querySelector<HTMLElement>('.bt-go') ?? E.card.querySelector<HTMLElement>('button'))?.focus({ focusVisible: false, preventScroll: true } as FocusOptions); }
    if (!card && was && from) { if (from.isConnected) from.focus({ focusVisible: false } as FocusOptions); from = null; }
    const v: Speed = (card && card !== 'start') || rails ? 0 : speed;
    if (v !== sentSpeed) ctx.setSpeed((sentSpeed = v));
  };
  const drawAsk = (): void => {
    const was = !E.ask.hidden;
    E.ask.hidden = !ask;
    put(E.ask, ask ? `<div class="bt-panel" role="alertdialog" aria-modal="true" aria-label="${esc(ask.text)}"><p>${esc(ask.text)}</p><div class="bt-row">${btn('no', '<span>Όχι, άσ’ το</span>', { cls: 'bt-wide' })}${btn('yes', `<span>${esc(ask.yes)}</span>`, { cls: `bt-wide ${ask.mild ? 'bt-go' : 'bt-warn'}` })}</div></div>` : '');
    if (ask && !was) E.ask.querySelector<HTMLElement>('[data-act="no"]')!.focus({ focusVisible: false } as FocusOptions);
  };
  const draw = (): void => { dirty = false; watchFirst(); drawTop(); drawLeft(); drawDock(); drawSide(); drawCard(); drawAsk(); };

  // ---------------------------------------------------------------- choosing things
  const select = (s: Sel): void => {
    if (s?.k !== sel?.k || s?.id !== sel?.id) { sending = false; if (following !== s?.id) following = null; }
    sel = s; dirty = true;
  };
  const reset = (): void => { getOff(); leaveRails(); hold = null; path = null; ctx.hide(null); ghost.hold(null); ghost.clear(); doze = false; tray = null; select(null); canvas.style.cursor = ''; dirty = true; };
  const getOff = (): void => { if (riding === null) return; riding = null; ctx.ride(null); dirty = true; };
  /** keeps a point away from the edges and from the panel below */
  const watch = (x: number, y: number, z: number): void => {
    const s = screen(x, y, z); if (s && s.x > innerWidth * 0.18 && s.x < innerWidth * 0.82 && s.y > 110 && s.y < innerHeight - 330) return;
    ctx.focus(x, z);
  };
  const buildRails = (id: number): void => {
    const a = placeOf(id); if (a?.type !== 'coaster') return;
    reset(); const r = rectOf({ k: 'place', id })!; ctx.look(r.x + r.w / 2, r.z + r.d / 2, innerWidth < 620 ? 30 : 44);
    rails = openBuilder({ sim, run, say: (name, n) => voice.say(name, n === undefined ? {} : { ...pieceSound(n), weight: 1 }), scene: ctx.scene, draft: ctx.draft, trackModel: ctx.trackModel, watch, ride: ctx.ride, redraw: () => { dirty = true; }, still, coded: () => praise(['code']) }, a); dirty = true;
  };
  const leaveRails = (): Attraction | undefined => { const r = rails; if (!r) return; rails = null; dirty = true; oops(r.finish()); on = joined(st()); return placeOf(r.id); };
  /** the button: says what comes next */
  const railsDone = (): void => {
    const a = leaveRails(); if (!a) return;
    if (!complete(a)) { select({ k: 'place', id: a.id }); toast('Οι ράγες σε περιμένουν. Συνέχισε όποτε θέλεις!', I.train); return; }
    if (sim.reachable(a.id)) { select({ k: 'place', id: a.id }); toast('Το τρενάκι σου είναι έτοιμο!', I.happy, 'good'); return; }
    startPath(false); toast('Τώρα φέρε μονοπάτι ως την κίτρινη είσοδο', I.path);
  };
  const hit = (x: number, y: number, people = true): Sel => {
    let id = people ? ctx.pickPerson(x, y) : null;
    if (id !== null) return { k: 'person', id };
    id = ctx.pickItem(x, y);
    if (id === null) { // the ground of a ride counts too, so nobody has to aim at a pole
      const g = ctx.groundAt(x, y); if (!g) return null;
      const a = st().attractions.find((v) => inRect(rectOf({ k: 'place', id: v.id })!, g.x, g.z));
      return a ? { k: 'place', id: a.id } : null;
    }
    return placeOf(id) ? { k: 'place', id } : sceneryOf(id) ? { k: 'scenery', id } : null;
  };
  const v3 = new THREE.Vector3(), head = new THREE.Vector3();
  const screen = (x: number, y: number, z: number): { x: number; y: number } | null => {
    v3.set(x, y, z).project(camera); if (v3.z > 1) return null;
    const r = canvas.getBoundingClientRect(); return { x: r.left + ((v3.x + 1) / 2) * r.width, y: r.top + ((1 - v3.y) / 2) * r.height };
  };

  // ---------------------------------------------------------------- putting something down
  const command = (w: What, x: number, z: number, rot: Rot): ParkCommand => (hold && hold.id !== null ? { type: isAttraction(w) ? 'moveAttraction' : 'moveScenery', id: hold.id, x, z, rot } : isAttraction(w) ? { type: 'buildAttraction', what: w, x, z, rot, ...(w === 'coaster' && hold?.track ? { track: hold.track } : {}) } : { type: 'placeScenery', what: w, x, z, rot });
  /** Puts the ghost under a point: rotation, snapping, limits, and a small nudge towards a place that works and touches a path. */
  const aim = (wx: number, wz: number): void => {
    const o = hold; if (!o) return;
    const a = st().map.area, ride = isAttraction(o.what), step = ride ? TILE : 1, def = defOf(o.what);
    if (!o.manual) o.rot = bestRot(st(), on, o.what, wx, wz, o.rot);
    const near = wx > a.x - 4 && wz > a.z - 4 && wx < a.x + a.w + 4 && wz < a.z + a.d + 4;
    const spot = (rot: Rot): [number, number, number, number] => {
      const [w, d] = footprint(def.w, def.d, rot), x = Math.round((wx - w / 2) / step) * step, z = Math.round((wz - d / 2) / step) * step;
      return near ? [clamp(x, a.x, a.x + a.w - w), clamp(z, a.z, a.z + a.d - d), w, d] : [x, z, w, d];
    };
    const [x, z] = spot(o.rot), key = `${x},${z},${o.manual ? o.rot : 'auto'},${st().layoutRev},${purse()},${o.track}`;
    if (key === o.key) return;
    o.key = key; o.set = true;
    const met = (px: number, pz: number, rot: Rot): boolean => !isAttraction(o.what) || on.has(doorTile(o.what, { x: px, z: pz, rot }).join());
    const first = sim.check(command(o.what, x, z, o.rot));
    let best = { x, z, rot: o.rot, c: first, met: met(x, z, o.rot) };
    if (near && (!first.ok || !best.met) && (first.ok || first.problem !== 'noMoney')) { // the nearest place that works, best of all with its entrance on a path
      let good = first.ok ? 90 : 99;
      for (const rot of o.manual ? [o.rot] : ([o.rot, 0, 1, 2, 3] as Rot[])) {
        const [sx, sz, w, d] = spot(rot);
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
          const nx = sx + i * step, nz = sz + j * step, m = met(nx, nz, rot), far = Math.hypot(i, j) + (rot === o.rot ? 0 : 0.5) + (m ? 0 : 90);
          if (far >= good || (!m && far > 91.5) || nx < a.x || nz < a.z || nx + w > a.x + a.w || nz + d > a.z + a.d) continue;
          const c = sim.check(command(o.what, nx, nz, rot));
          if (c.ok) { good = far; best = { x: nx, z: nz, rot, c, met: m }; }
        }
      }
    }
    const was = o.check?.ok;
    o.check = best.c; o.x = best.x; o.z = best.z; o.rot = best.rot; o.met = best.met;
    if (was !== best.c.ok) dirty = true;
    showHold();
  };
  const tone = (o: Hold): Tone => (o.check && !o.check.ok ? 'bad' : o.met ? 'ok' : 'warn');
  const showHold = (): void => { const o = hold; if (o?.set) ghost.at(o.x, o.z, o.rot, tone(o), o.check && !o.check.ok ? o.check.cells : undefined); };
  /** touch and keyboard: begin somewhere sensible near the middle of the screen */
  const firstSpot = (): void => {
    const r = canvas.getBoundingClientRect(), a = st().map.area, c = ctx.groundAt(r.left + r.width / 2, r.top + r.height * 0.45); if (!hold || !c) return;
    c.x = clamp(c.x, a.x + 2, a.x + a.w - 2); c.z = clamp(c.z, a.z + 2, a.z + a.d - 2);
    const step = isAttraction(hold.what) ? TILE : 1, pts: [number, number, number][] = [];
    for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) pts.push([c.x + i * step, c.z + j * step, Math.hypot(i, j)]);
    pts.sort((p, q) => p[2] - q[2]);
    let good: [number, number] | null = null;
    for (const [x, z] of pts) { if (!inRect(a, x, z)) continue; hold.key = ''; aim(x, z); if (hold.check?.ok) { good ??= [x, z]; if (hold.met) return; } }
    hold.key = ''; aim(...(good ?? [c.x, c.z]));
  };
  const take = (w: What): void => {
    reset();
    hold = { what: w, rot: 0, manual: false, x: 0, z: 0, set: false, check: null, met: true, touch, key: '', track: '', id: null };
    ghost.hold(w);
    if (ptr && !touch) follow(); else firstSpot();
  };
  /** picks up what stands there: it starts where it is and keeps its rotation until R */
  const lift = (s: Sel): void => {
    const i = s?.k === 'place' ? placeOf(s.id) : s?.k === 'scenery' ? sceneryOf(s.id) : undefined; if (!i) return;
    const track = ('track' in i && i.track) || '';
    reset();
    hold = { what: i.type, rot: i.rot, manual: true, x: i.x, z: i.z, set: true, check: OK, met: !isAttraction(i.type) || sim.reachable(i.id), touch, key: '', track, id: i.id };
    ghost.hold(i.type, track ? () => ctx.trackModel(track) : undefined, track); ctx.hide(i.id); showHold();
  };
  /** back where it was */
  const putBack = (): void => { const o = hold; if (!o || o.id === null) return; reset(); select({ k: isAttraction(o.what) ? 'place' : 'scenery', id: o.id }); };
  /** another set of rails for the station in the hand */
  const railsInHand = (key: string): void => {
    const o = hold; if (o?.what !== 'coaster') return;
    const track = READY_TRACKS.find((r) => r.key === key)?.track ?? ''; if (track === o.track) return;
    const [w, d] = footprint(ATTRACTIONS.coaster.w, ATTRACTIONS.coaster.d, o.rot), x = o.x + w / 2, z = o.z + d / 2, set = o.set;
    o.track = track; o.key = ''; o.check = null; ghost.hold('coaster', track ? () => ctx.trackModel(track) : undefined, track);
    if (set) aim(x, z); if (!set || (o.touch && (!o.met || (o.check && !(o.check as ParkCheck).ok)))) firstSpot();
  };
  const follow = (): void => { if (!hold || !ptr) return; const g = ctx.groundAt(ptr.x, ptr.y); if (g) aim(g.x, g.z); };
  const turn = (): void => {
    if (!hold) return;
    const d = defOf(hold.what), [w, dd] = footprint(d.w, d.d, hold.rot), cx = hold.x + w / 2, cz = hold.z + dd / 2;
    hold.rot = ((hold.rot + 1) % 4) as Rot; hold.manual = true; hold.key = '';
    if (!hold.touch && ptr) follow(); else aim(cx, cz);
    dirty = true;
  };
  const drop = (): void => {
    const o = hold; if (!o?.set) return;
    if (o.check && !o.check.ok) { E.bubble.classList.remove('shake'); void E.bubble.offsetWidth; E.bubble.classList.add('shake'); voice.say('nope'); return; }
    const c = run(command(o.what, o.x, o.z, o.rot));
    if (!c.ok) { oops(c); return; }
    on = joined(st()); dirty = true;
    if (o.id !== null) {
      putBack(); const now = isAttraction(o.what) ? placeOf(o.id) : undefined;
      if (now && complete(now) && !sim.reachable(now.id)) { startPath(false); toast('Τώρα φέρε μονοπάτι ως την κίτρινη είσοδο', I.path); } else toast('Μπήκε στη νέα του θέση!', I.happy, 'good');
      return;
    }
    if (!isAttraction(o.what)) { o.key = ''; if (!o.touch) follow(); else aim(o.x + 0.5, o.z + 0.5); return; }
    const a = st().attractions.at(-1)!;
    reset();
    if (!complete(a)) { buildRails(a.id); return; }
    if (sim.reachable(a.id)) { toast(`Έτοιμο: ${ATTRACTIONS[a.type].name}!`, I.happy, 'good'); return; }
    startPath(false); toast('Τώρα φέρε μονοπάτι ως την κίτρινη είσοδο', I.path);
  };

  // ---------------------------------------------------------------- paths
  const startPath = (erase: boolean): void => { reset(); path = { erase, from: null, to: null, tiles: [], rects: [], check: OK, cost: 0, key: '', swept: [] }; doors(); };
  /** entrances that still wait for a path */
  const doors = (): void => { ghost.doors(path && !path.erase ? st().attractions.filter((a) => !sim.reachable(a.id)).map((a) => doorTile(a.type, a)) : []); };
  const tileUnder = (x: number, y: number): [number, number] | null => {
    const g = ctx.groundAt(x, y), a = st().map.area; if (!g) return null;
    if (g.x < a.x - 3 || g.z < a.z - 3 || g.x > a.x + a.w + 3 || g.z > a.z + a.d + 3) return null;
    return tileAt(clamp(g.x, a.x, a.x + a.w - 0.01), clamp(g.z, a.z, a.z + a.d - 0.01));
  };
  const gateTiles = (): Set<string> => new Set(fixedTiles(st().map).map((c) => c.join()));
  const pathCommand = (p: Path): ParkCommand => (p.erase ? { type: 'removePath', tiles: p.tiles } : { type: 'buildPath', tiles: p.tiles });
  const stretch = (to: [number, number] | null): void => {
    const p = path; if (!p) return;
    if (!to) { if (!p.from) { p.to = null; p.key = ''; p.tiles = []; ghost.clear(); } return; }
    const a = p.from ?? to, key = `${a},${to},${st().layoutRev},${purse()}`;
    const was = p.to; p.to = to; if (key === p.key) return;
    p.key = key;
    if (p.erase) { const gate = gateTiles(); // follows the finger; the tiles at the gate are only asked for when nothing else was touched
      p.swept = p.from ? [...p.swept, ...between(p.swept.length && was ? was : a, to)] : [to];
      const all = [...new Map(p.swept.filter(([x, z]) => isPath(st(), x, z)).map((c) => [c.join(), c])).values()], loose = all.filter((c) => !gate.has(c.join()));
      p.tiles = loose.length ? loose : all; p.rects = (p.tiles.length ? p.tiles : [to]).map(([x, z]) => ({ x, z, w: TILE, d: TILE }));
    } else { const s = stroke(a, to); p.tiles = s.tiles; p.rects = s.rects; }
    if (drag?.k === 'path' && drag.moved) voice.tick(p.tiles.length);
    p.check = p.tiles.length ? sim.check(pathCommand(p)) : OK; p.cost = p.tiles.length ? sim.cost(pathCommand(p)) : 0;
    ghost.strips(p.rects, p.check.ok ? (p.erase ? 'erase' : 'ok') : 'bad', p.check.ok ? undefined : [...new Set((p.check.cells ?? []).map(([x, z]) => tileAt(x, z).join()))].map((k) => k.split(',').map(Number) as [number, number]));
  };
  const layPath = (): void => {
    const p = path; if (!p) return;
    if (p.tiles.length) {
      const before = p.erase ? 0 : st().attractions.filter((a) => !sim.reachable(a.id)).length, c = run(pathCommand(p));
      if (!c.ok) oops(c);
      else if (before && st().attractions.every((a) => sim.reachable(a.id))) toast('Μπράβο! Τώρα μπορεί να έρθει ο κόσμος', I.happy, 'good');
      on = joined(st()); doors();
    }
    p.from = null; p.key = ''; p.swept = []; if (touch) { p.to = null; p.tiles = []; ghost.clear(); } else stretch(p.to);
    dirty = true;
  };

  // ---------------------------------------------------------------- more land
  /** the strip for sale on a side, while the land tray is open */
  const plotRect = (side: GrowSide): Rect | null => {
    const a = st().map.area, to = tray === 'land' ? grown(st().map, side)?.area : undefined;
    return !to ? null : side === 'e' ? { x: a.x + a.w, z: a.z, w: to.w - a.w, d: a.d } : { x: a.x, z: a.z + a.d, w: a.w, d: to.d - a.d };
  };
  let plots = '';
  const showPlots = (): void => {
    const list = (['e', 's'] as const).map(plotRect).filter((r) => r !== null), key = JSON.stringify(list); if (key === plots) return;
    plots = key; if (list.length) ghost.strips(list, 'warn'); else if (!hold && !path) ghost.clear();
  };
  const askGrow = (side: GrowSide): void => {
    const c = sim.check({ type: 'expand', side }), price = sim.cost({ type: 'expand', side });
    if (!c.ok) { oops(c); return; }
    ask = { text: `Να μεγαλώσουμε το πάρκο ${side === 'e' ? 'στο πλάι' : 'μπροστά'};${purse() === null ? '' : ` Κοστίζει ${euro(price).replace(' ', '\u00a0')} και ο χώρος μένει για πάντα.`}`, yes: 'Ναι, μεγάλωσέ το', mild: true, act: () => {
      const r = run({ type: 'expand', side });
      if (r.ok) { tray = null; toast('Το πάρκο μεγάλωσε! Χωράνε κι άλλα παιχνίδια', I.happy, 'good'); } else oops(r);
    } };
  };

  // ---------------------------------------------------------------- actions
  const undo = (again: boolean): void => {
    if (rails) { if (!again) rails.act('back'); return; }
    if (hold && hold.id !== null) putBack();
    const did = again ? sim.redo() : sim.undo(); voice.say(!did ? 'nope' : again ? 'redo' : 'undo'); if (!did) return;
    on = joined(st()); doors(); if (hold) { hold.key = ''; if (hold.touch) showHold(); else follow(); } if (path) path.key = '';
    if (sel && sel.k !== 'person' && !rectOf(sel)) select(null);
  };
  const kill = (s: Sel): void => {
    if (s?.k === 'scenery') { const c = run({ type: 'removeScenery', id: s.id }); if (!c.ok) oops(c); select(null); return; }
    const a = s?.k === 'place' ? placeOf(s.id) : undefined; if (!a) return;
    const back = Math.abs(sim.cost({ type: 'removeAttraction', id: a.id })), d = ATTRACTIONS[a.type];
    ask = { text: `Να φύγει από το πάρκο: ${d.name};${purse() === null ? '' : ` Θα πάρεις πίσω ${euro(back)}.`}`, yes: 'Ναι, να φύγει', act: () => { const c = run({ type: 'removeAttraction', id: a.id }); if (c.ok) { if (sel?.id === a.id) select(null); on = joined(st()); } else oops(c); } };
  };
  const setSpeed = (v: Speed): void => { speed = v; if (v) lastSpeed = v; dirty = true; };
  /** the level the menu points at: the endless game is none of them */
  if (st().level?.round) pick = nextLevel();
  const again = (): NewPark => (st().level ? `level${st().level!.id}` as NewPark : 'free');
  /** what will happen to the running game when another one opens */
  const keepSay = (): string => (ctx.desk.keeps() ? ' Το τωρινό θα μείνει στα «Αποθηκευμένα».' : '');
  const askNew = (go: () => void): void => { ask = { text: `Να ξεκινήσουμε καινούριο πάρκο;${keepSay() || ' Το τωρινό θα σβηστεί.'}`, yes: 'Ναι, νέο πάρκο', act: go, mild: !!keepSay() }; };
  /** saves the running game; the button on the page tells how it goes */
  const saveNow = (): void => {
    if (saving === 'busy') return;
    voice.say(null); saving = 'busy'; ctx.desk.save((ok) => { audio().play(ok ? 'save' : 'nope'); saving = ok ? 'saved' : 'full'; draw(); setTimeout(() => { if (saving === 'saved') { saving = ''; dirty = true; } }, 2500); });
  };
  /** a button or its key; what it does has a sound of its own or sounds like a button */
  const act = (a: string): void => voice.during(() => { voice.say('tap'); obey(a); });
  /** points of this endless game that are in the purse */
  let given = -1, nextGuest = -1;
  const obey = (a: string): void => {
    const [name, arg, more] = a.split(':');
    dirty = true;
    switch (name) {
      case 'tray': { const same = tray === arg && !hold && !path; reset(); tray = same ? null : (arg as Tray); if (tray === 'land') { const a = st().map.area; ctx.focus(a.x + a.w * 0.7, a.z + a.d * 0.75); } break; }
      case 'prizes': if (lost()) break; reset(); card = 'prizes'; break;
      case 'fun': left = left === 'fun' ? null : 'fun'; if (left && innerWidth < 900) select(null); break;
      case 'album': if (lost()) break; reset(); card = 'album'; break;
      case 'photo': reset(); left = null; ridePic = null; voice.say(null); photo.start(); break;
      case 'ridephoto': if (ridePic) { getOff(); photo.show(ridePic); } break;
      case 'party': { const c = run({ type: 'party', what: arg as PartyKind }); if (!c.ok) { oops(c); break; } left = null; if (arg === 'fireworks' && !evening) { evening = true; ctx.setEvening(true); } const a = st().map.area; if (arg === 'fireworks') ctx.look(a.x + a.w / 2, a.z + a.d / 2, a.w + a.d); if (!speed) setSpeed(lastSpeed); break; }
      case 'happening': { // the next one of them at every press
        const n = st().fun?.now; if (!n) break; const list: { id: number; x: number; z: number }[] = n.ducks?.length ? n.ducks : st().people.filter((p) => p.guest === n.kind && p.activity !== 'leaving'); if (!list.length) break;
        const q = list[++nextGuest % list.length]; reset(); if (n.ducks) ctx.look(q.x, q.z, 22); else { ctx.focus(q.x, q.z); select({ k: 'person', id: q.id }); } break;
      }
      case 'wear': { const o = arg === 'none' ? null : arg as Outfit; if (o && lockedAt(o) !== null) break; voice.say('switch'); wear('park', o); ctx.dress(o); break; }
      case 'power': { // the card makes room, so that everybody sees what happens
        const what = arg as Power; if (ctx.startMenu || lockedAt(what) !== null || !run({ type: 'power', what }).ok) break;
        const [text, icon] = powerDone(what); card = null; toast(text, icon, 'good'); if (!still) shower(ui, what); break;
      }
      case 'hands': reset(); tray = 'staff'; break;
      case 'grow': askGrow(arg as GrowSide); break;
      case 'path': if (path) reset(); else startPath(false); break;
      case 'lay': case 'erase': startPath(name === 'erase'); break;
      case 'take': if (lockedAt(arg) !== null || ctx.startMenu) break; if (card === 'prizes' || card === 'menu') card = null; if (isAttraction(arg as What) && !allowed(st(), arg as AttractionType)) { voice.say('nope'); break; } take(arg as What); break;
      case 'hire': { const r = arg as StaffRole, c = run({ type: 'hire', role: r }); if (c.ok) toast(`Καλώς ήρθες! ${STAFF[r].name} στη δουλειά`, I.happy, 'good'); else oops(c); break; }
      case 'undo': undo(false); break;
      case 'redo': undo(true); break;
      case 'doze': { const v = !doze; reset(); doze = v; break; }
      case 'cancel': cancel(); break;
      case 'close': select(null); break;
      case 'rails': buildRails(Number(arg)); break;
      case 'rail': rails?.act(arg, arg === 'use' ? E.bar.querySelector('input')?.value ?? '' : more); break;
      case 'ready': railsInHand(arg); break;
      case 'ride': { const v = placeOf(Number(arg)); if (v && complete(v)) { reset(); riding = v.id; ctx.ride(v.id); if (!speed) setSpeed(lastSpeed); } break; }
      case 'getoff': { const id = riding; getOff(); if (id !== null) select({ k: 'place', id }); break; }
      case 'rotate': turn(); break;
      case 'drop': drop(); break;
      case 'speed': voice.say('switch'); setSpeed(Number(arg) as Speed); break;
      case 'mute': voice.say('switch'); toggleMute(); break;
      case 'sound': case 'music': voice.say('switch'); toggleOne(name); break;
      case 'evening': voice.say('switch'); evening = !evening; ctx.setEvening(evening); break;
      case 'yes': { const f = ask?.act; ask = null; f?.(); break; }
      case 'no': ask = null; break;
      case 'menu': reset(); card = 'menu'; page = 'home'; break;
      case 'resume': card = lost() ? 'lost' : null; break;
      case 'pick': pick = Number(arg); break;
      case 'next': ctx.newGame(arg as NewPark); break;
      case 'page': page = arg as Page; break;
      case 'new': { const n = /^level(\d+)$/.exec(arg); if (n && !levelOpen(Number(n[1]))) { voice.say('nope'); break; } const go = (): void => ctx.newGame(arg as NewPark); if (card === 'start' || st().level?.result === 'lost') go(); else askNew(go); break; }
      case 'again': askNew(() => ctx.newGame(again())); break;
      case 'retry': ctx.newGame(again()); break;
      case 'levels': reset(); card = ctx.startMenu ? 'start' : 'menu'; page = 'levels'; pick = nextLevel(); break;
      case 'chapter': pick = firstIn(Number(arg)); break;
      case 'save': saveNow(); break;
      case 'load': { const n = Number(arg), go = (): void => { if (!ctx.desk.load(n)) toast('Αυτό το παιχνίδι δεν ανοίγει πια.', I.trash); }; if (!ctx.desk.game() || lost()) go(); else ask = { text: `Να ανοίξουμε το αποθηκευμένο;${keepSay() || ' Το τωρινό θα κλείσει.'}`, yes: 'Ναι, άνοιξέ το', act: go, mild: true }; break; }
      case 'tofile': if (!ctx.desk.game()) break; voice.say('save'); downloadText(fileName('parko'), ctx.desk.pack()); toast('Το αρχείο κατέβηκε. Φύλαξέ το!', I.toFile, 'good'); break;
      case 'fromfile': askFile((text) => { // the player chose a file: from here on it is a press of its own
        const go = (): void => { const r = ctx.desk.unpack(text); if (r !== 'ok') { audio().play('nope'); toast(r === 'other' ? 'Αυτό είναι για το νοσοκομείο. Άνοιξέ το εκεί!' : 'Αυτό το αρχείο δεν είναι παιχνίδι της Τρελούπολης.', I.fromFile, 'bad'); } };
        if (!ctx.desk.game() || lost()) go(); else ask = { text: `Να ανοίξουμε το παιχνίδι από το αρχείο;${keepSay() || ' Το τωρινό θα κλείσει.'}`, yes: 'Ναι, άνοιξέ το', act: go, mild: true }; draw();
      }); break;
      case 'unsave': { const s = ctx.desk.shelf.list().find((v) => v.n === Number(arg)); if (s) ask = { text: `Να σβήσουμε το αποθηκευμένο «${s.title}»; Δεν ξαναγυρίζει.`, yes: 'Ναι, σβήσε το', act: () => { ctx.desk.shelf.remove(s.n); if (saving !== 'busy') saving = ''; } }; break; }
      case 'games': ctx.toGames(); break;
      case 'calm': { voice.say('switch'); const v = !(ctx.startMenu ? calmWanted() : st().calm); keepCalm(v); if (!ctx.startMenu) run({ type: 'setCalm', on: v }); break; }
      case 'goals': goalsFolded = !goalsFolded; break;
      case 'foldfirst': firstFolded = !firstFolded; break;
      case 'first': { const v = firstSteps(sim, laid())[Number(arg)]; if (v && !v.ok) { reset(); act(v.act); } break; }
      case 'purse': left = left === 'money' ? null : 'money'; if (left && innerWidth < 900) select(null); break;
      case 'rating': left = left === 'rating' ? null : 'rating'; if (left && innerWidth < 900) select(null); break;
      case 'see': { const r = rectOf({ k: 'place', id: Number(arg) }); if (r) { reset(); ctx.focus(r.x + r.w / 2, r.z + r.d / 2); select({ k: 'place', id: Number(arg) }); } break; }
      case 'who': { const p = personOf(Number(arg)); if (p) { reset(); ctx.focus(p.x, p.z); select({ k: 'person', id: p.id }); } break; }
      case 'open': { const v = sel?.k === 'place' ? placeOf(sel.id) : undefined; if (v) { const c = run({ type: 'setOpen', id: v.id, open: !v.open }); if (!c.ok) oops(c); } break; }
      case 'price': { const v = sel?.k === 'place' ? placeOf(sel.id) : undefined; if (v) { const c = run({ type: 'setPrice', id: v.id, price: clamp(v.price + Number(arg), 0, MAX_PRICE) }); if (!c.ok) oops(c); } break; }
      case 'repair': if (sel?.k === 'place') { const c = run({ type: 'repair', id: sel.id }); if (c.ok) toast('Ο μηχανικός έρχεται!', I.wrench, 'good'); else oops(c); } break;
      case 'move': lift(sel); break;
      case 'kill': kill(sel); break;
      case 'follow': if (sel?.k === 'person') following = following === sel.id ? null : sel.id; break;
      case 'send': sending = !sending; if (sending) following = null; break;
      case 'fire': {
        const p = sel?.k === 'person' ? personOf(sel.id) : undefined; if (!p) break;
        ask = { text: `Να φύγει από τη δουλειά: ${personName(p)};`, yes: 'Ναι, γεια σου!', act: () => { const c = run({ type: 'fire', id: p.id }); if (c.ok) { toast(`Γεια σου, ${personName(p)}!`, I.staff); select(null); } else oops(c); } };
      }
    }
  };
  const cancel = (): void => {
    if (riding !== null) { act('getoff'); return; }
    if (rails) { if (ui.querySelector('[data-act="rail:stop"]')) rails.act('stop'); else railsDone(); return; }
    if (hold && hold.id !== null) { putBack(); return; }
    if (hold && !isAttraction(hold.what)) { reset(); return; }
    if (hold) { const back: Tray = isRide((hold.what as Attraction['type'])) ? 'rides' : 'shops'; reset(); tray = back; voice.say('close', { weight: 2 }); return; } // another choice is one press away
    if (path || doze) reset(); else if (sending) sending = false; else if (tray) tray = null; else if (sel) select(null); else left = null;
    dirty = true;
  };

  // ---------------------------------------------------------------- input on the page
  ui.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!b) { if (e.target === E.ask) act('no'); else if (e.target === E.card && (card === 'menu' || card === 'prizes' || card === 'album')) act('resume'); if (dirty) draw(); return; }
    if ((e as PointerEvent).pointerType) touch = (e as PointerEvent).pointerType !== 'mouse';
    if (e.detail > 1 && E.bar.contains(b) && performance.now() - barAt < 600) return; // a double click must not hit the button that just appeared there
    if (b.getAttribute('aria-disabled') === 'true') { voice.during(() => voice.say('nope')); return; }
    if (e.detail > 0) b.blur(); // so Space keeps meaning pause after a mouse click
    ptr = null;
    const what = b.dataset.act!; if (E.toasts.contains(b)) b.remove();
    act(what); draw();
  });
  ui.addEventListener('wheel', (e) => { // an ordinary mouse wheel moves the card strips sideways
    const s = (e.target as HTMLElement).closest('.bt-scroll, .pk-tray'); if (s && Math.abs(e.deltaY) > Math.abs(e.deltaX)) s.scrollLeft += e.deltaY;
  }, { passive: true });

  // ---------------------------------------------------------------- input on the park
  /** where somebody would land, and what to say about it */
  const underHand = (d: Drag & { k: 'staff' }): { ok: boolean; say: string; at: { x: number; z: number } | null } => {
    const g = ctx.groundAt(d.x, d.y);
    if (!g || document.elementFromPoint(d.x, d.y) !== canvas) return { ok: false, say: 'Μέσα στο πάρκο!', at: null };
    const c = sim.check({ type: 'dropStaff', id: d.pid, x: g.x, z: g.z });
    return { ok: c.ok, say: c.ok ? 'Εδώ!' : 'Πάνω σε μονοπάτι!', at: g };
  };
  const sendTo = (id: number, g: { x: number; z: number }): boolean => {
    const c = run({ type: 'dropStaff', id, x: g.x, z: g.z }); dirty = true;
    if (c.ok) toast('Έφτασε στη θέση του!', I.hand, 'good'); else toast(c.problem === 'notNow' ? reason(c) : 'Διάλεξε ένα μονοπάτι', I.x, 'bad');
    return c.ok;
  };
  const nearGhost = (x: number, y: number): boolean => {
    if (!hold?.set) return false;
    const def = defOf(hold.what), [w, d] = footprint(def.w, def.d, hold.rot), g = ctx.groundAt(x, y);
    if (g && inRect({ x: hold.x - 0.8, z: hold.z - 0.8, w: w + 1.6, d: d + 1.6 }, g.x, g.z)) return true;
    const s = screen(hold.x + w / 2, ghost.height / 2, hold.z + d / 2);
    return !!s && Math.hypot(s.x - x, s.y - y) < 56;
  };
  // capture phase: decide who owns the drag before the camera sees the press
  canvas.addEventListener('pointerdown', (e) => {
    touch = e.pointerType !== 'mouse'; shift = e.shiftKey; dragged = false;
    if (hold) hold.touch = touch;
    (document.activeElement as HTMLElement | null)?.blur?.();
    down.add(e.pointerId);
    if (down.size > 1) { // second finger: the camera takes over, the half-made stroke is forgotten
      if (drag) { if (path) { path.from = null; stretch(null); } E.carry.hidden = true; ghost.clear(); showHold(); drag = null; }
      dragged = true; ctx.setCameraDragEnabled(true); return;
    }
    right = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
    if (e.button !== 0 || ask || card) return;
    const g = ctx.groundAt(e.clientX, e.clientY), base = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, moved: false };
    if (path) { const t = tileUnder(e.clientX, e.clientY); if (t) { path.from = t; path.key = ''; path.swept = []; stretch(t); drag = { ...base, k: 'path' }; } }
    else if (hold) { if (touch && g && nearGhost(e.clientX, e.clientY)) { const def = defOf(hold.what), [w, d] = footprint(def.w, def.d, hold.rot); drag = { ...base, k: 'ghost', ox: hold.x + w / 2 - g.x, oz: hold.z + d / 2 - g.z }; } }
    else if (!doze && !sending && !rails && riding === null) { const id = ctx.pickPerson(e.clientX, e.clientY), p = id === null ? undefined : personOf(id); if (p && working(p)) drag = { ...base, k: 'staff', pid: p.id, dead: false }; }
    if (drag) ctx.setCameraDragEnabled(false);
  }, { capture: true });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons && following !== null && !drag && down.size && Math.abs(e.movementX) + Math.abs(e.movementY) > 3) { following = null; dirty = true; }
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) >= SLOP) { drag.moved = dragged = true; if (drag.k === 'staff') { audio().play('pick'); tray = null; select(null); } }
  }, { capture: true });
  const onUp = (e: PointerEvent): void => {
    down.delete(e.pointerId); shift = e.shiftKey;
    if (right && e.button === 2) { if (hold && Math.hypot(e.clientX - right.x, e.clientY - right.y) < SLOP) act('rotate'); right = null; }
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; d.x = e.clientX; d.y = e.clientY;
    if (e.type === 'pointercancel') { if (path) { path.from = null; path.key = ''; stretch(null); } }
    else if (d.k === 'path') { stretch(tileUnder(d.x, d.y)); voice.during(layPath); dragged = true; }
    else if (d.k === 'ghost') dragFrame(0);
    else if (d.moved && !d.dead) { const u = underHand(d); if (u.at) voice.during(() => sendTo(d.pid, u.at!)); }
    if (d.k === 'staff') ghost.clear();
    E.carry.hidden = true; drag = null; ctx.setCameraDragEnabled(true); dirty = true;
  };
  canvas.addEventListener('pointerup', onUp, { capture: true });
  canvas.addEventListener('pointercancel', onUp, { capture: true });
  canvas.addEventListener('pointerleave', () => { ptr = null; over = null; if (path && !drag) stretch(null); });

  /** near the edge of the screen the park slides along */
  const slide = (d: Drag, dt: number): void => {
    const r = canvas.getBoundingClientRect(), M = 36, ex = d.x < r.left + M ? -1 : d.x > r.right - M ? 1 : 0, ey = d.y < r.top + M ? -1 : d.y > r.bottom - M ? 1 : 0;
    if (!ex && !ey) return;
    const mx = r.left + r.width / 2, my = r.top + r.height / 2, a = ctx.groundAt(mx, my), b = ctx.groundAt(mx + ex * 60, my + ey * 60); if (!a || !b) return;
    const n = Math.hypot(b.x - a.x, b.z - a.z) || 1, k = (60 * Math.min(dt, 0.05)) / n; ctx.focus(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k);
  };
  const dragFrame = (dt: number): void => {
    const d = drag; if (!d || (!d.moved && d.k !== 'path')) return;
    if (d.k === 'path') stretch(tileUnder(d.x, d.y) ?? path!.to);
    else if (d.k === 'ghost') { const g = ctx.groundAt(d.x, d.y); if (g) aim(g.x + d.ox, g.z + d.oz); }
    else {
      const p = personOf(d.pid);
      if (!p || !working(p) || d.dead) { d.dead = true; E.carry.hidden = true; ghost.clear(); return; }
      const u = underHand(d);
      put(E.carry, `<span>${pic(`look:${p.look}`, 'bt-photo')}</span><b>${u.say}</b>`); E.carry.hidden = false; E.carry.dataset.tone = u.at ? (u.ok ? 'ok' : 'bad') : '';
      const half = E.carry.offsetWidth / 2 + 6;
      E.carry.style.transform = `translate(${Math.round(clamp(d.x, half, innerWidth - half))}px,${Math.round(Math.max(d.y, 120))}px)`;
      if (u.at) ghost.spot(u.at.x, u.at.z, u.ok); else ghost.clear();
    }
    if (dt) slide(d, dt);
  };
  const hoverFrame = (): void => {
    if (!ptr || down.size || rails || riding !== null) return;
    if (hold) { if (!hold.touch) follow(); return; }
    if (path) { stretch(tileUnder(ptr.x, ptr.y)); canvas.style.cursor = 'crosshair'; return; }
    if (!fresh) return;
    fresh = false;
    if (sending) { canvas.style.cursor = 'crosshair'; return; }
    over = hit(ptr.x, ptr.y, !doze); canvas.style.cursor = over ? 'pointer' : '';
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') shift = true;
    if (photo.open) { photo.key(e); return; }
    const t = e.target as HTMLElement;
    if (t.closest?.('input,textarea,select')) { if (t.closest('.pk-code') && (e.code === 'Enter' || e.code === 'NumpadEnter')) { act('rail:use'); draw(); } else if (e.code === 'Escape' && rails) { act('rail:code'); draw(); } return; }
    const onButton = t !== document.body && !!t.closest?.('button');
    if (e.ctrlKey || e.metaKey) {
      if (e.code === 'KeyS') { e.preventDefault(); if (!ask && (!card || card === 'menu') && !e.repeat) { if (page !== 'saves' || !card) { act('menu'); page = 'saves'; } if (ctx.desk.game() && ctx.desk.shelf.placeFor(ctx.desk.game()) !== null) saveNow(); draw(); } return; }
      if (card || ask) return;
      if (e.code === 'KeyZ') { e.preventDefault(); act(e.shiftKey ? 'redo' : 'undo'); } else if (e.code === 'KeyY') { e.preventDefault(); act('redo'); }
      return;
    }
    if (e.altKey) return;
    if (e.code === 'KeyM') { if (!e.repeat) { act('mute'); draw(); } return; } // also in front of a menu
    if (e.code === 'Escape' && drag?.k === 'staff' && drag.moved) { drag.dead = true; E.carry.hidden = true; ghost.clear(); return; }
    if (ask || card) {
      if (e.code === 'Escape') { if (ask) act('no'); else if ((card === 'start' || card === 'menu') && page !== 'home') act('page:home'); else if (card === 'menu' || card === 'prizes' || card === 'album') act('resume'); draw(); }
      if (e.code === 'Tab') { e.preventDefault(); const b = [...(ask ? E.ask : E.card).querySelectorAll<HTMLElement>('button')], n = b.length, i = b.indexOf(document.activeElement as HTMLElement); b[i < 0 ? (e.shiftKey ? n - 1 : 0) : (i + (e.shiftKey ? n - 1 : 1)) % n]?.focus(); }
      return;
    }
    if (following !== null && CAMERA_KEYS.includes(e.code)) { following = null; dirty = true; }
    if (e.repeat && e.code !== 'KeyR') return;
    if (rails && (e.code === 'Space' || e.code === 'Backspace')) { if (onButton && e.code === 'Space') return; e.preventDefault(); act(e.code === 'Space' ? 'rail:test' : 'rail:back'); draw(); return; }
    if (rails && /^Digit/.test(e.code)) return;
    switch (e.code) {
      case 'Escape': cancel(); break;
      case 'KeyR': if (hold) act('rotate'); break;
      case 'Enter': if (onButton) return; drop(); break;
      case 'Space': if (onButton) return; e.preventDefault(); act(`speed:${speed ? 0 : lastSpeed}`); break;
      case 'Digit1': act('speed:1'); break;
      case 'Digit2': act('speed:2'); break;
      case 'Digit3': act('speed:4'); break;
      case 'KeyL': act('evening'); break;
      case 'KeyV': act('prizes'); break;
      case 'KeyF': act('fun'); break;
      case 'KeyC': act('photo'); break;
      case 'KeyJ': act('album'); break;
      case 'KeyB': act('path'); break;
      case 'KeyN': act('tray:rides'); break;
      case 'KeyK': act('tray:shops'); break;
      case 'KeyG': act('tray:scenery'); break;
      case 'KeyP': act('tray:staff'); break;
      case 'KeyH': act('tray:land'); break;
      case 'KeyX': act('doze'); break;
      case 'KeyO': act('menu'); break;
      case 'Delete': if (sel && sel.k !== 'person') act('kill'); break;
      default: return;
    }
    draw();
  };
  addEventListener('keydown', (e) => voice.during(() => onKey(e), e.repeat));
  followSwitches(() => { dirty = true; });
  // what a piece would add, before it is pressed (a finger just presses it)
  const peek = (e: Event): void => { if (!rails) return; const b = e.type === 'focusout' || (e as PointerEvent).pointerType === 'touch' ? null : (e.target as HTMLElement).closest?.<HTMLElement>('[data-piece]'); rails.hint(b?.dataset.piece ?? null); };
  for (const k of ['pointerover', 'pointerout', 'focusin', 'focusout']) ui.addEventListener(k, peek);
  addEventListener('pagehide', () => { leaveRails(); }); // nothing that was built gets lost
  addEventListener('keyup', (e) => { if (e.key === 'Shift') shift = false; });
  addEventListener('blur', () => { shift = false; });

  const tap = (x: number, y: number): boolean => {
    if (ask || card || dragged || rails || riding !== null) return true;
    if (hold) {
      if (hold.touch) { if (nearGhost(x, y) && hold.check?.ok) drop(); else { const g = ctx.groundAt(x, y); if (g) aim(g.x, g.z); } return true; }
      ptr = { x, y }; follow(); const w = hold.what, fresh = hold.id === null; drop(); if (shift && fresh && !hold && isAttraction(w)) take(w);
      return true;
    }
    if (path) return true;
    if (doze) {
      const s = hit(x, y, false);
      if (s) { kill(s); return true; }
      const t = tileUnder(x, y);
      if (t && isPath(st(), ...t)) { const c = run({ type: 'removePath', tiles: [t] }); if (!c.ok) oops(c); on = joined(st()); }
      return true;
    }
    const duck = ctx.duckAt(x, y); if (duck !== null) { const d = st().fun?.now?.ducks?.find((v) => v.id === duck); voice.say(null); if (d && run({ type: 'catchDuck', id: duck }).ok) { ctx.sparkle(d.x, 0.7, d.z); return true; } }
    if (sending && sel?.k === 'person') { const g = ctx.groundAt(x, y); if (g && sendTo(sel.id, g)) sending = false; return true; }
    if (tray === 'land') { const g = ctx.groundAt(x, y), side = g && (['e', 's'] as const).find((v) => { const r = plotRect(v); return r && inRect(r, g.x, g.z); }); if (side) { act(`grow:${side}`); return true; } }
    const s = hit(x, y), had = !!(sel || tray);
    tray = null; select(s); if (s?.k === 'person') voice.say(null, { weight: 2 }); // the main file pokes them, with the sound
    if (s && innerWidth < 900) left = null;
    return !!s || had;
  };

  // ---------------------------------------------------------------- things that float
  const float = (e: HTMLElement, s: { x: number; y: number }, top: number): void => {
    const half = e.offsetWidth / 2 + 8;
    e.style.transform = `translate(${Math.round(clamp(s.x, half, innerWidth - half))}px,${Math.round(Math.max(s.y, top))}px)`;
  };
  const floaters = (): void => {
    let s: { x: number; y: number } | null = null, text = '';
    if (hold?.set && tone(hold) !== 'ok') {
      const def = defOf(hold.what), [w, d] = footprint(def.w, def.d, hold.rot);
      text = hold.check && !hold.check.ok ? reason(hold.check) : 'Η είσοδος δεν ακουμπάει σε μονοπάτι';
      s = screen(hold.x + w / 2, Math.min(ghost.height, 6) + 0.4, hold.z + d / 2);
      E.bubble.classList.toggle('warn', tone(hold) === 'warn');
    }
    const n0 = rails?.note(); if (n0) { s = screen(n0.x, n0.y, n0.z); text = n0.text; E.bubble.classList.remove('warn'); }
    E.bubble.hidden = !s;
    if (s) { if (E.bubble.textContent !== text) E.bubble.textContent = text; float(E.bubble, s, 146); }
    s = null;
    const p = path;
    if (p?.to && (p.tiles.length || !p.erase)) {
      const n = p.tiles.filter(([x, z]) => p.erase || !isPath(st(), x, z)).length;
      if (n && (p.from || p.erase || (!p.check.ok && p.check.problem === 'noMoney'))) {
        s = screen(p.to[0] + 1, 0.4, p.to[1] + 1);
        put(E.label, p.check.ok ? `<b>${p.erase ? '−' : ''}${n}</b>${p.cost && purse() !== null ? `<span>${p.cost < 0 ? '+' : ''}${euro(p.cost)}</span>` : ''}` : `<span>${reason(p.check)}</span>`);
        E.label.classList.toggle('bad', !p.check.ok);
      }
    }
    E.label.hidden = !s;
    if (s) float(E.label, { x: s.x, y: s.y - 52 }, 100);
  };
  const coinAt = (id: number, text: string): void => {
    if (still || ui.querySelectorAll('.bt-coin').length > 5 || !ctx.headOf(id, head)) return;
    const s = screen(head.x, head.y + 0.2, head.z); if (!s || s.x < 0 || s.y < 0 || s.x > innerWidth || s.y > innerHeight) return;
    const d = document.createElement('div');
    d.className = 'bt-coin'; d.textContent = text; d.style.left = `${Math.round(s.x)}px`; d.style.top = `${Math.round(s.y)}px`;
    ui.prepend(d); setTimeout(() => d.remove(), 1500);
  };

  if (card !== 'start') praise(parkFinds(st(), null)); // what an older game has done already
  void renderThumbs(ctx.model, import.meta.env.BASE_URL + 'models/', (k, url) => { thumbs.set(k, url); dirty = true; }).catch((e: unknown) => console.warn('[park] no pictures for the cards', e));
  draw();

  return {
    get active() { return !!(rails || riding !== null || hold || path || doze || sending || (drag?.k === 'staff' && drag.moved)); },
    update(t, dt) {
      if (drag) dragFrame(dt); else hoverFrame();
      rails?.update(t, dt); if (riding !== null) { const a = placeOf(riding); if (!a || !complete(a)) getOff(); }
      if (st().layoutRev !== rev) { rev = st().layoutRev; on = joined(st()); doors(); dirty = true; if (hold && hold.id !== null && !placeOf(hold.id) && !sceneryOf(hold.id)) reset(); if (hold?.touch && hold.set) { hold.key = ''; hold.check = sim.check(command(hold.what, hold.x, hold.z, hold.rot)); showHold(); } }
      clock += dt;
      if (st().level?.round && card !== 'start') { const v = parkPoints(st()); if (v !== given) { given = v; tellPrizes(collect('park', st().seed, v), 'park', toast); } }
      if (clock > 0.3) { // slow facts: people walk into the way, queues change
        clock = 0; dirty = true;
        if (hold?.set && !drag) { const c = sim.check(command(hold.what, hold.x, hold.z, hold.rot)); if (c.ok !== hold.check?.ok) { hold.check = c; showHold(); } }
      }
      ledger.watch(st()); if (card !== 'start') { const w = turned(); if (w) plain(w.text, w.icon, '', { key: 'sky', cool: 40 }); }
      if (following !== null) { if (ctx.headOf(following, head)) ctx.focus(head.x, head.z); else following = null; }
      const m = doze ? over : hold || path || rails || riding !== null ? null : sel;
      ghost.mark(rectOf(m), doze); showPlots(); ghost.update(t); floaters();
      if (dirty) draw();
    },
    onTap(x, y) { const used = voice.during(() => tap(x, y)); if (dirty) draw(); return used; },
    onHover(x, y, isMouse) { if (!isMouse) return; touch = false; if (hold) hold.touch = false; ptr = { x, y }; fresh = true; },
    onMeet(id) { const p = personOf(id); if (p && card !== 'start') praise([p.look]); },
    onPhoto(pic) { ridePic = pic; audio().play('stamp'); plain('Χαμογέλα! Βγήκε η φωτογραφία της βόλτας', ALL.camera, 'good', { go: 'ridephoto' }); praise(['frontcar']); },
    onEvent(e) {
      const at = e.type === 'paid' ? placeOf(e.id) : undefined;
      if (e.type === 'paid') ledger.event(at && !isRide(at.type) ? 'shop' : 'ride', e.amount, st().tick);
      if (e.type === 'help' || e.type === 'wages') ledger.event(e.type, e.amount, st().tick);
      if (e.type === 'round' || (e.type === 'power' && e.amount)) ledger.event('help', e.amount, st().tick);
      if (card === 'start') return; // only a backdrop
      if (e.type === 'round' || e.type === 'levelLost') noteScore(st());
      if (e.type === 'levelWon' || e.type === 'levelLost') {
        reset(); left = null; ask = null; card = e.type === 'levelWon' ? 'won' : 'lost';
        if (card === 'won' && st().level) keepStars(st().level!.id, Math.max(1, st().level!.stars));
        praise(parkFinds(st(), e)); paper = card === 'won' && !still ? confetti() : ''; if (card === 'won') voice.won(Math.max(1, st().level?.stars ?? 1)); else audio().play('lose'); draw(); return;
      }
      if (e.type !== 'paid' && e.type !== 'arrived') praise(parkFinds(st(), e));
      if (e.type === 'paid') { if (e.amount > 0) coinAt(e.personId, `+${euro(e.amount)}`); return; }
      news(e);
      if (e.type !== 'leftHappy' && e.type !== 'leftSad') return;
      drawTop(); const s = E.stats.querySelector(`[data-s="${e.type}"]`); s?.classList.add('bump'); setTimeout(() => s?.classList.remove('bump'), 500);
    },
  };
}
