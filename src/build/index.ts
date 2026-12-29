/**
 * Building tools and game menus. See the comments on BuildCtx and Tools for the exact contract.
 * All changes go through run(); pointer moves are only noted and handled once per frame in update().
 */
import * as THREE from 'three/webgpu';
import { GROW, HIRE, ITEMS, ROOMS, footprint, resale, roomPrice } from '../core/catalog';
import { TILE, type Check, type Command, type Door, type GameState, type GrowSide, type Item, type ItemType, type NewItem, type Person, type Rect, type Room, type RoomType, type Rot, type SimApi, type SimEvent, type StaffRole } from '../core/types';
import { P } from '../palette';
import { HANDLES, buildBlueprint, makePad } from './blueprint';
import { buildCarry } from './carry';
import { atWork, lockOf, machineOf, roomLabel, toFind, wears } from './facts';
import { advice } from './advice';
import { advicePanel, firstPanel, firstSteps } from './first';
import { happeningPanel } from './happening';
import { I, LOGO } from './icons';
import { buildLineUp } from './lineup';
import { buildModels, loadBodies, renderThumbs, type ThumbKey } from './models';
import { buildNews } from './news';
import { bookCard, labCard } from './panels';
import { personCard, postCard, roomCard, sendCard } from './people';
import { calmWanted, keepCalm, keepStars, levelOpen } from './progress';
import { buildLedger, confetti, firstIn, goalsPanel, lostCard, menuCard, nextLevel, wonCard, type Card, type Html, type NewGame } from './screens';
import { noteScore } from './progress';
import { STAFF, euro, personName, reason, tiles } from './texts';
import { buildToasts, type Toast } from './toasts';
import { levelOf, points } from '../core/levels';
import { muteButton, showTab, type Page } from './home';
import { audio } from '../audio/engine';
import { buildBell, buildVoice, followSwitches, toggleMute, toggleOne } from './sounds';
import { hospitalFinds, newMemory, stick } from '../album';
import { albumCard, foundText, stickerPic } from './album-ui';
import { funPanel } from './fun-ui';
import { buildPhoto } from './photo';
import { gameName } from './screens';
import { collect, lockedAt, wear, wearing, type Outfit } from '../prizes';
import type { Power } from '../core/powers';
import { lockLine, prizesCard, powerDone, shower, tellPrizes } from './prizes-ui';
import type { SaveDesk } from '../saves';
import { askFile, downloadText, fileName } from '../files';
import { landTray, roomHint, roomTray, staffTray } from './trays';
import { grown } from '../core/index';
import './build.css';
import './panels.css';

export type { NewGame } from './screens';
export type Speed = 0 | 1 | 2 | 4;
export interface BuildCtx {
  sim: SimApi;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** fills the window or any box; all x, y below are clientX, clientY */
  canvas: HTMLCanvasElement;
  /** props.glb after loader.prepare(); null = placeholder shapes */
  propsGltf: { scene: THREE.Object3D } | null;
  /** point of the floor (y = 0) under the pointer, also outside the building */
  groundAt(clientX: number, clientY: number): { x: number; z: number } | null;
  /** false: one finger or the left button no longer moves the camera; two fingers, right button, wheel and keys still do. Taps must keep working. */
  setCameraDragEnabled(on: boolean): void;
  pickPerson(x: number, y: number): number | null;
  pickItem(x: number, y: number): number | null;
  pickRoom(x: number, y: number): number | null;
  /** writes the point just above the person's head; false = unknown person */
  headOf(id: number, out: THREE.Vector3): boolean;
  /** the world stops drawing this item or room until hide(null) */
  hide(ref: { item?: number; room?: number } | null): void;
  setSpeed(v: Speed): void;
  setEvening(on: boolean): void;
  /** what everybody wears, null = their own clothes */ dress(o: Outfit | null): void;
  /** eases the camera target to this floor point, same distance and angles; called every frame while following a person, and once when a panel would cover a room */
  focus(x: number, z: number): void;
  /** optional: the saved games */ desk?: SaveDesk;
  /** page of the menu that is shown first */ openPage?: Page;
  /** optional: leaves for the main menu */ toGames?(): void;
  /** optional: throws the current game away and starts another; shows the button for the menu */
  newGame?(kind: NewGame): void;
  /** optional: open with the start menu. The hospital behind it is only a backdrop: it cannot be continued and keeps running. */
  startMenu?: boolean;
  /** a saved game was opened: show the menu in front of it, paused */
  openMenu?: boolean;
  /** optional: where the menus go (default document.body) */
  root?: HTMLElement;
  /** optional: start values shown on the buttons */
  evening?: boolean;
  speed?: Speed;
}
export interface Tools {
  /** once per frame, also while the game is paused; t = seconds, dt = real seconds since the last frame */
  update(t: number, dt: number): void;
  /** a press without a drag, one finger or left button. true = used, do nothing else with it */
  onTap(x: number, y: number): boolean;
  /** pointer moved over the canvas with nothing pressed */
  onHover(x: number, y: number, isMouse: boolean): void;
  /** every event of sim.drainEvents() */
  onEvent(e: SimEvent): void;
  /** true while something is being built, placed or demolished: no other hover or tap effects then */
  readonly active: boolean;
  dispose(): void;
}

type Step = 'size' | 'door' | 'items';
interface Plan { room: RoomType; step: Step; rect: Rect | null; rectCheck: Check | null; door: Door | null; slots: Door[]; hotSlot: number; items: NewItem[]; past: NewItem[][]; future: NewItem[][]; final: Check | null; /** a standing room that gets another size, and how it was */ edit: { id: number; was: string } | null }
interface Hold { type: ItemType; rot: Rot; manual: boolean; x: number; z: number; set: boolean; check: Check | null; src: { k: 'new' } | { k: 'item'; id: number } | { k: 'plan'; item: NewItem }; touch: boolean; key: string }
type Drag = { id: number; sx: number; sy: number; moved: boolean } & (
  | { k: 'draw'; gx: number; gz: number } | { k: 'move'; gx: number; gz: number; from: Rect } | { k: 'handle'; h: number; gx: number; gz: number; from: Rect } | { k: 'ghost'; ox: number; oz: number }
  /** somebody of the staff in the hand; `dead` = let go with Esc while still pressing */
  | { k: 'staff'; pid: number; x: number; y: number; dead: boolean });
type Selection = { k: 'person' | 'item' | 'room'; id: number } | { k: 'planItem'; item: NewItem } | null;
type Tray = 'rooms' | 'items' | 'staff' | 'land' | null;

const OK: Check = { ok: true };
const SLOP = 6;
const inRect = (r: Rect, x: number, z: number): boolean => x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.d;
const clamp = (v: number, a: number, b: number): number => Math.min(Math.max(v, a), Math.max(a, b));
/** Makes `a`'s children equal to `b`'s, keeping every element that still fits. */
function morph(a: Element, b: ParentNode & Node): void {
  const want = [...b.childNodes];
  want.forEach((n, i) => {
    const o = a.childNodes[i];
    if (!o) { a.append(n); return; }
    if (o instanceof Element && n instanceof Element && o.nodeName === n.nodeName && o.getAttribute('data-act') === n.getAttribute('data-act')) {
      for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const { name, value } of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      morph(o, n);
    } else if (o.nodeType === 3 && n.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; } else o.replaceWith(n);
  });
  while (a.childNodes.length > want.length) a.lastChild!.remove();
}
const esc = (v: string): string => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function buildTools(ctx: BuildCtx): Tools {
  const { sim, canvas, camera } = ctx;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const models = buildModels(ctx.propsGltf?.scene ?? null);
  const bp = buildBlueprint(models, calm);
  ctx.scene.add(bp.group);
  const foot = makePad(0.045, 0, 2), mark = makePad(0.04, 0, 2);
  bp.group.add(foot.mesh, mark.mesh);
  /** strips of land for sale, on the grass beside the building */
  const plots = (['e', 's'] as const).map((side) => ({ side, pad: makePad(0.05, 2, 2) }));
  for (const p of plots) bp.group.add(p.pad.mesh);
  let overPlot: GrowSide | null = null;
  const planGroup = new THREE.Group(), ghostGroup = new THREE.Group();
  bp.group.add(planGroup, ghostGroup);

  // ---------------------------------------------------------------- state
  const st = (): GameState => sim.state;
  let plan: Plan | null = null, editRoom: number | null = null, demolish = false, hold: Hold | null = null;
  let tray: Tray = null, sel: Selection = null, ask: { text: string; yes: string; act: () => void; /** nothing gets lost */ mild?: boolean } | null = null;
  let card: Card | null = ctx.startMenu ? 'start' : ctx.openMenu ? 'menu' : st().level?.result === 'lost' ? 'lost' : null, paper = '', page: Page = ctx.openPage ?? 'home', saving: '' | 'busy' | 'saved' | 'full' = '';
  let goalsFolded = matchMedia('(max-width:620px)').matches, firstFolded = goalsFolded, money = false, fun = false, firstOver = false, sentSpeed: Speed = ctx.speed ?? 1;
  const ledger = buildLedger(st().money);
  let speed: Speed = ctx.speed ?? 1, lastSpeed: Speed = speed || 1, evening = !!ctx.evening, following: number | null = null;
  /** choosing a room for the selected person; the queue portrait whose buttons are shown; the level chosen in the menu */
  let advised = '', sending = false, inLine: number | null = null, pick = st().level?.id ?? nextLevel(), good: Room[] = [];
  let drag: Drag | null = null, dragged = false, touch = matchMedia('(pointer:coarse)').matches, shift = false;
  let ptr: { x: number; y: number } | null = null, ptrFresh = false, dragAt: { x: number; y: number } | null = null, right: { x: number; y: number } | null = null;
  const down = new Set<number>();
  /** where the keyboard was before a big card opened */
  let from: HTMLElement | null = null;
  let dirty = true, clock = 0, rev = -1, over: Selection = null, dead = false;
  const roomOf = (id: number | null): Room | undefined => st().rooms.find((r) => r.id === id);
  const itemOf = (id: number): Item | undefined => st().items.find((i) => i.id === id);
  const personOf = (id: number): Person | undefined => st().people.find((p) => p.id === id);

  const staffOf = (r: StaffRole): number => st().people.filter((p) => p.role === r && p.activity !== 'leaving').length;
  /** places where this role is needed: rooms, and for receptionists the desks */
  const placesOf = (r: StaffRole): number => (r === 'receptionist' ? st().items.filter((i) => i.type === 'reception_desk').length : r === 'handyman' ? (wears(st()) && st().rooms.some((v) => machineOf(v.type)) ? 1 : 0) : st().rooms.filter((v) => ROOMS[v.type].staff === r).length);
  /** the level the menu points at: the endless game is none of them */
  if (st().level?.round) pick = nextLevel();
  const again = (): NewGame => (st().level ? `level${st().level!.id}` : 'free');
  const voice = buildVoice(() => ({ hand: hold, open: [card, tray, ask && 'ask', sel && `sel ${sel.k} ${sel.k === 'planItem' ? plan?.items.indexOf(sel.item) : sel.id}`, money && 'money', plan && `plan ${plan.room}`, demolish && 'demolish', editRoom !== null && `edit ${editRoom}`, sending && 'sending', inLine !== null && `line ${inLine}`, !goalsFolded && 'goals', !firstFolded && 'first'] }), () => st().money), bell = buildBell();
  /** every command of the player goes through here, so its sound is chosen in one place */
  const run = (c: Command): Check => { const before = st().money; return voice.did(c.type, sim.do(c), before); };
  const canGo = (p: Person, r: Room): Check => sim.check({ type: 'sendStaff', id: p.id, roomId: r.id });
  if (!ctx.startMenu && st().level?.result === 'won') keepStars(st().level!.id, Math.max(1, st().level!.stars ?? 1));

  // the first steps never come back once they are done, also after a reload: the finished game is remembered by its seed
  const FIRST_KEY = 'themehospital.first.v1';
  try { firstOver = localStorage.getItem(FIRST_KEY) === String(st().seed); } catch { /* blocked */ }
  const watchFirst = (): void => {
    if (firstOver || card === 'start' || !st().level) return;
    const list = firstSteps(st()), next = list.find((v) => !v.ok); bell(next?.text, !card && !money && !firstFolded); if (next) return;
    firstOver = true;
    if (!list.length) return;
    try { localStorage.setItem(FIRST_KEY, String(st().seed)); } catch { /* blocked */ }
    toast(levelOf(st())?.lesson || (st().level!.id === 1 || st().level!.round) ? 'Μπράβο! Όλα είναι έτοιμα για τους ασθενείς' : 'Μπράβο! Τα έμαθες όλα τα καινούρια', I.happy, 'good');
  };

  // ---------------------------------------------------------------- page
  const ui = document.createElement('div');
  ui.className = 'bt';
  ui.innerHTML = `<header class="bt-head">
      <div class="bt-title">${LOGO}<h1>Νοσοκομείο Τρελούπολης</h1></div><div class="bt-stats"></div></header>
    <div class="bt-top"></div><div class="bt-hapslot"></div><div class="bt-live" aria-live="assertive"></div><div class="bt-left"><div class="bt-slot bt-moneyslot"></div><div class="bt-slot bt-goalslot"></div><div class="bt-slot bt-firstslot"></div></div><aside class="bt-side" aria-live="off"></aside>
    <div class="bt-dock"><div class="bt-toasts" role="status"></div><div class="bt-tray"></div><div class="bt-bar"></div></div>
    <div class="bt-bubble" hidden></div><div class="bt-label" hidden></div><div class="bt-card-back" hidden></div><div class="bt-ask" hidden></div>`;
  (ctx.root ?? document.body).append(ui);
  const el = (c: string): HTMLElement => ui.querySelector<HTMLElement>('.bt-' + c)!;
  const E = { stats: el('stats'), top: el('top'), side: el('side'), toasts: el('toasts'), tray: el('tray'), bar: el('bar'), bubble: el('bubble'), label: el('label'), ask: el('ask'), head: el('head'), left: el('left'), money: el('moneyslot'), goals: el('goalslot'), first: el('firstslot'), hap: el('hapslot'), live: el('live'), dock: el('dock'), card: el('card-back') };
  const drawn = new Map<HTMLElement, string>();
  let barAt = 0;
  /** Writes html only when it changed. Same `kind` as before: only the differences, so presses, focus, scroll and animations are not disturbed. */
  const kinds = new Map<HTMLElement, string>();
  const put = (e: HTMLElement, html: string, kind = ''): void => {
    if (drawn.get(e) === html) return;
    drawn.set(e, html);
    if (kinds.get(e) !== kind || !e.firstChild) { kinds.set(e, kind); e.innerHTML = html; if (e === E.bar) barAt = performance.now(); return; }
    const t = document.createElement('template'); t.innerHTML = html;
    morph(e, t.content);
  };
  const thumbs = new Map<ThumbKey, string>();
  const pic = (k: ThumbKey, cls = 'bt-pic'): string => (thumbs.has(k) ? `<img class="${cls}" src="${thumbs.get(k)}" alt="" draggable="false">` : `<span class="${cls} bt-wait"></span>`);
  const btn = (act: string, inner: string, o: { cls?: string; tip?: string; key?: string; on?: boolean; off?: boolean; label?: string; x?: string } = {}): string =>
    `<button type="button" data-act="${act}" class="${o.cls ?? ''}"${o.tip ? ` data-tip="${esc(o.tip)}${o.key ? ` · ${o.key}` : ''}"` : ''}${o.label ?? o.tip ? ` aria-label="${esc(o.label ?? o.tip!)}"` : ''}${o.on === undefined ? '' : ` aria-pressed="${o.on}"`}${o.off ? ' aria-disabled="true"' : ''}${o.x ?? ''}>${inner}</button>`;
  const hire = (r: StaffRole, cls = ''): string => btn(`hire:${r}`, `${I.plus}<span>Πρόσλαβε${purse() === null ? '' : ` · ${euro(HIRE[r].price)}`}</span>`, { cls: `bt-wide bt-go ${cls}${purse() !== null && HIRE[r].price > purse()! ? ' dear' : ''}`, label: `Πρόσλαβε ${STAFF[r].one}${purse() === null ? '' : `, ${euro(HIRE[r].price)}`}` });
  const html: Html = { btn, pic, hire, tag: (n) => tag(n) };

  const plain: Toast = buildToasts(E.toasts), toast: Toast = (text, icon, tone, o) => { if (tone === 'bad') voice.say('nope'); plain(text, icon, tone, o); }, news = buildNews(st, plain), carry = buildCarry(bp.group, ui);
  // ---- stickers and pictures
  const memory = newMemory(), praise = (ids: Iterable<string>): void => { const fresh = stick(ids); if (fresh.length) { plain(foundText(fresh), fresh.length === 1 ? stickerPic(fresh[0].id) : I.album, 'good'); audio().play('star', { volume: 0.6 }); } };
  const photo = buildPhoto({ ui, grab: (then) => ctx.desk?.photo(then), title: () => (st().level ? `Νοσοκομείο · ${gameName(st())}` : 'Νοσοκομείο Τρελούπολης'), say: (n) => audio().play(n), taken: () => praise(['photo']), closed: () => { dirty = true; } });
  const line = buildLineUp(E.side, (station, person, before) => {
    const to = queueOf(station).indexOf(before); if (to >= 0) voice.during(() => { voice.say('place'); moveInQueue(station, person, to); });
  }, () => { dirty = true; });
  const queueOf = (station: number): number[] => (roomOf(station) ?? st().desks.find((d) => d.itemId === station))?.queue ?? [];
  const moveInQueue = (stationId: number, personId: number, to: number): void => { const c = run({ type: 'moveInQueue', stationId, personId, to }); if (!c.ok) oops(c); dirty = true; };
  const oops = (c: Check, o: { item?: ItemType; room?: RoomType } = {}): void => { if (!c.ok) toast(reason(c, o), I.x, 'bad'); };

  const canUndo = (): boolean => (plan ? plan.step === 'items' && plan.past.length > 0 : sim.canUndo);
  const canRedo = (): boolean => (plan ? plan.step === 'items' && plan.future.length > 0 : sim.canRedo);
  const undoButtons = (): string => btn('undo', I.undo, { tip: 'Αναίρεση', key: 'Ctrl Z', off: !canUndo(), cls: 'bt-sq' }) + btn('redo', I.redo, { tip: 'Ξανά', key: 'Ctrl Y', off: !canRedo(), cls: 'bt-sq' });

  // ---- money: price tags turn red when it does not reach
  const purse = (): number | null => st().money;
  const tag = (price: number, spent = 0): string => (purse() === null ? '' : `<em class="bt-price${price + spent > purse()! ? ' dear' : ''}">${euro(price)}</em>`);
  /** what the plan asks for: a new room, or other walls for one that stands */
  const planned = (p: Plan, door: Door, items: NewItem[]): Command => (p.edit ? { type: 'resizeRoom', id: p.edit.id, rect: p.rect!, door, items } : { type: 'buildRoom', room: p.room, rect: p.rect!, door, items });
  const planCost = (p: Plan): number => (p.edit && p.door ? sim.cost(planned(p, p.door, p.items)) : roomPrice(p.room, p.rect, p.items));
  const planTag = (p: Plan): string => (purse() === null ? '' : `<div class="bt-cost${planCost(p) > purse()! ? ' dear' : ''}"><small>${planCost(p) < 0 ? 'Παίρνεις πίσω' : 'Κοστίζει'}</small><b>${euro(planCost(p))}</b></div>`);
  const refund = (c: Command): string => (purse() === null ? '' : `, +${euro(sim.cost(c))}`);
  /** a little sum that rises from a person's head */
  const coinAt = (id: number, text: string): void => {
    if (calm || ui.querySelectorAll('.bt-coin').length > 7 || !ctx.headOf(id, head)) return;
    const s = screen(head.x, head.y + 0.2, head.z); if (!s) return;
    const d = document.createElement('div');
    d.className = 'bt-coin'; d.textContent = text; d.style.left = `${Math.round(s.x)}px`; d.style.top = `${Math.round(s.y)}px`;
    ui.prepend(d); setTimeout(() => d.remove(), 1500);
  };

  const itemCard = (t: ItemType, state: '' | 'todo' | 'done' = ''): string => {
    const [w, d] = footprint(t, 0), at = lockedAt(t);
    if (at !== null) return btn('prizes', `<span class="bt-shut">${pic(`item:${t}`)}<i>${I.lock}</i></span><b>${ITEMS[t].name}</b>${lockLine(at)}`, { cls: 'bt-card locked', label: `${ITEMS[t].name}: ανοίγει με ${at} πόντους` });
    return btn(`take:${t}`, `${pic(`item:${t}`)}<b>${ITEMS[t].name}</b>${tag(ITEMS[t].price, plan ? planCost(plan) : 0)}${state === 'done' ? `<i class="bt-tick">${I.ok}</i>` : ''}`,
      { cls: `bt-card ${state}`, on: hold?.type === t, label: `${ITEMS[t].name}, ${w} επί ${d}${purse() === null ? '' : `, ${euro(ITEMS[t].price)}`}${state === 'done' ? ', έτοιμο' : state === 'todo' ? ', χρειάζεται' : ''}` });
  };

  const drawTop = (): void => {
    const s = st(), inside = s.people.reduce((n, p) => n + (p.kind === 'patient' ? 1 : 0), 0);
    const stat = (icon: string, n: number, tip: string, k: string): string => `<span class="bt-stat" data-s="${k}" data-tip="${tip}" role="img" aria-label="${tip}: ${n}">${icon}<b>${n}</b></span>`;
    put(E.stats, (s.money === null ? '' : btn('purse', `${I.coin}<b>${euro(s.money)}</b>`, { cls: `bt-stat bt-purse${s.money < 500 ? ' low' : ''}`, tip: 'Χρήματα', label: `Χρήματα: ${euro(s.money)}`, x: ` aria-expanded="${money}"` }))
      + stat(I.star, Math.floor(s.reputation), 'Φήμη, από 0 ως 100', 'fame') + stat(I.people, inside, 'Ασθενείς μέσα', 'people') + stat(I.heart, s.stats.cured, 'Έγιναν καλά', 'cured') + stat(I.angry, s.stats.leftAngry, 'Έφυγαν θυμωμένοι', 'leftAngry'));
    const sp = (v: Speed, icon: string, tip: string, key: string): string => btn(`speed:${v}`, icon, { tip, key, on: speed === v });
    // on a narrow phone the speeds share one button that goes round, so that everything stays big enough for a finger
    const lab = toFind(s).length > 0, tight = innerWidth < (lab ? 477 : 427), go = speed || lastSpeed;
    put(E.top, `<div class="bt-speed" role="group" aria-label="Ταχύτητα">${sp(0, I.pause, 'Παύση', 'Space')}${tight ? btn('faster', [I.s1, I.s2, I.s4][go >> 1], { on: speed > 0, label: `Ταχύτητα: ${['κανονικά', 'γρήγορα', 'πολύ γρήγορα'][go >> 1]}` }) : `${sp(1, I.s1, 'Κανονικά', '1')}${sp(2, I.s2, 'Γρήγορα', '2')}${sp(4, I.s4, 'Πολύ γρήγορα', '3')}`}</div>`
      + btn('book', I.book, { tip: 'Αρρώστιες', key: 'H', cls: 'bt-round' })
      + (lab ? btn('lab', I.idea, { tip: 'Έρευνα', key: 'J', cls: `bt-round${st().research?.current || !toFind(st()).some((t) => lockOf(st(), t)) ? '' : ' bt-dotted'}` }) : '')
      + btn('evening', evening ? I.sun : I.moon, { tip: evening ? 'Μέρα' : 'Βράδυ', key: 'L', cls: 'bt-round bt-night' })
      + btn('fun', I.party, { tip: 'Φωτογραφίες και άλμπουμ', key: 'F', cls: 'bt-round', x: ` aria-expanded="${fun}"` }) + (tight ? '' : btn('prizes', I.gift, { tip: 'Βραβεία', key: 'V', cls: 'bt-round' })) + (innerWidth < (lab ? 386 : 334) ? '' : muteButton(btn)) + (ctx.newGame ? btn('menu', I.home, { tip: 'Μενού', key: 'O', cls: 'bt-round' }) : ''));
  };

  const drawLeft = (): void => {
    ui.classList.toggle('busy', !!(tray || plan || hold || demolish || editRoom !== null));
    ui.classList.toggle('picked', !!sel); ui.classList.toggle('rooming', tray === 'rooms' && !plan && !hold);
    if (purse() === null) money = false;
    if (money) fun = false;
    put(E.money, money ? ledger.html(html, st()) : fun ? funPanel(btn, 'Ώρα για παιχνίδι!', [], { evening, narrow: innerWidth < 620 }) : '', money ? 'money' : fun ? 'fun' : '');
    put(E.goals, money || fun || card === 'start' ? '' : goalsPanel(html, st(), goalsFolded));
    const first = !firstOver && !!st().level && st().level?.result !== 'won', tip = money || fun || first || card === 'start' ? null : advice(st(), advised); advised = tip?.key ?? '';
    put(E.first, money || fun || card === 'start' ? '' : first ? firstPanel(html, st(), firstFolded) : tip ? advicePanel(html, tip) : '', first ? 'first' : 'advice');
    const h = card === 'start' ? null : st().happening ?? null, news = h ? `${h.kind} ${h.phase}` : '';
    put(E.hap, h ? happeningPanel(html, st()) : '', news);
    if (E.live.dataset.k !== news) { E.live.dataset.k = news; E.live.textContent = !h ? '' : h.phase === 'offered' ? 'Επείγον! Θα δεχτείς τους αρρώστους;' : h.kind === 'vip' ? 'Ήρθε μια σπουδαία επισκέπτρια' : h.kind === 'epidemic' ? 'Ξεκίνησε επιδημία' : 'Το επείγον ξεκίνησε'; }
    ui.classList.toggle('hap', !!h); ui.style.setProperty('--hap', `${h ? E.hap.offsetHeight + 12 : 0}px`);
  };

  const steps = (p: Plan): string => {
    const names: [Step, string, string][] = [['size', 'Χώρος', I.size], ['door', 'Πόρτα', I.door], ['items', 'Έπιπλα', I.items]];
    const at = names.findIndex((n) => n[0] === p.step);
    return `<ol class="bt-steps">${names.map(([k, n], i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${btn(`step:${k}`, `<i>${i < at ? I.ok : i + 1}</i><span>${n}</span>`, { label: `Βήμα ${i + 1}: ${n}`, off: i > at && !p.edit })}</li>`).join('')}</ol>`;
  };

  const drawDock = (): void => {
    let bar = '', cards = '';
    const cancel = btn('cancel', I.x, { tip: 'Άκυρο', key: 'Esc', cls: 'bt-sq bt-no' });
    if (hold) {
      const moving = hold.src.k !== 'new', bad = !!hold.check && !hold.check.ok;
      const tip = hold.touch ? 'Σύρε το εκεί που θέλεις' : moving ? 'Πάτα εκεί που θα μπει' : '<span>Πάτα για να το βάλεις</span><small><kbd>R</kbd> ή δεξί κλικ: στροφή &nbsp; <kbd>Shift</kbd>: βάλε κι άλλα</small>';
      bar = `<div class="bt-panel bt-holding">${pic(`item:${hold.type}`, 'bt-mini')}<div class="bt-say"><b>${ITEMS[hold.type].name}</b><p>${tip}</p></div>
        ${btn('rotate', `${I.rotate}<span>Στροφή</span>`, { tip: 'Στροφή', key: 'R', cls: 'bt-wide' })}${hold.touch ? btn('drop', `${I.ok}<span>Εδώ!</span>`, { cls: 'bt-wide bt-go', off: bad }) : ''}${cancel}</div>`;
    } else if (plan) {
      const p = plan, d = ROOMS[p.room];
      if (p.step === 'items') {
        const has = (t: ItemType): boolean => p.items.some((i) => i.type === t);
        const ready = !!p.final?.ok;
        cards = `<div class="bt-panel bt-furnish">${btn('auto', `${I.magic}<b>Έπιπλα αυτόματα</b>`, { cls: 'bt-auto' })}
          <div class="bt-scroll"><section><h2>Χρειάζονται</h2><div>${d.required.map((t) => itemCard(t, has(t) ? 'done' : 'todo')).join('')}</div></section>
          <section><h2>Αν θέλεις</h2><div>${d.optional.map((t) => itemCard(t)).join('')}</div></section></div></div>`;
        bar = `<div class="bt-panel bt-wizard">${cancel}${steps(p)}<span class="bt-gap"></span>${planTag(p)}${undoButtons()}${btn('finish', `${I.ok}<span>Έτοιμο!</span>`, { cls: 'bt-wide bt-go', off: !ready, tip: p.edit ? 'Άλλαξέ το' : 'Χτίσε το', key: 'Enter' })}</div>`;
      } else {
        const good = p.step === 'size' ? !!p.rect && !!p.rectCheck?.ok : !!p.door;
        const say = p.step === 'size' ? (p.rect ? 'Σύρε τις κίτρινες λαβές για να αλλάξει' : 'Σύρε στο πάτωμα για να το σχεδιάσεις') : 'Πάτα έναν τοίχο για να μπει εκεί η πόρτα';
        if (p.step === 'size' && !p.rect) cards = roomHint(html, p.room);
        bar = `<div class="bt-panel bt-wizard">${cancel}${pic(`room:${p.room}`, 'bt-mini')}<div class="bt-say"><b>${d.name}</b><p>${say}</p></div>${steps(p)}${p.rect ? planTag(p) : ''}
          ${p.edit ? btn('resized', `${I.ok}<span>Έτοιμο!</span>`, { cls: 'bt-wide bt-go', off: !good, tip: 'Άλλαξέ το', key: 'Enter' }) : btn('forth', `<span>Μετά</span>${I.next}`, { cls: 'bt-wide bt-go', off: !good, tip: 'Επόμενο βήμα', key: 'Enter' })}</div>`;
      }
    } else if (editRoom !== null) {
      const r = roomOf(editRoom);
      if (!r) { editRoom = null; dirty = true; return; }
      const d = ROOMS[r.type], gone = d.required.filter((t) => !st().items.some((i) => i.roomId === r.id && i.type === t));
      cards = `<div class="bt-panel bt-furnish"><div class="bt-scroll">${gone.length ? `<section><h2>Χρειάζονται</h2><div>${gone.map((t) => itemCard(t, 'todo')).join('')}</div></section>` : ''}
        <section><h2>Πρόσθεσε στο δωμάτιο</h2><div>${d.optional.map((t) => itemCard(t)).join('')}</div></section></div></div>`;
      bar = `<div class="bt-panel bt-wizard">${pic(`room:${r.type}`, 'bt-mini')}<div class="bt-say"><b>${d.name}</b><p>Πάτα ένα έπιπλο του δωματίου για να το αλλάξεις</p></div>${undoButtons()}${btn('cancel', `${I.ok}<span>Τέλος</span>`, { cls: 'bt-wide bt-go', tip: 'Τέλος', key: 'Esc' })}</div>`;
    } else {
      const big = (t: Exclude<Tray, null>, name: string, key: string): string => btn(`tray:${t}`, `${I[t]}<span>${name}</span>`, { cls: 'bt-big', on: tray === t, tip: name, key });
      bar = `<nav class="bt-panel bt-tools" aria-label="Εργαλεία">${big('rooms', 'Δωμάτια', 'B')}${big('items', 'Αντικείμενα', 'N')}${big('staff', 'Προσωπικό', 'P')}${big('land', 'Χώρος', 'G')}<hr>${undoButtons()}${btn('demolish', I.demolish, { tip: 'Γκρέμισμα', key: 'X', on: demolish, cls: 'bt-sq' })}</nav>`;
      if (demolish) cards = `<div class="bt-panel bt-hint">${I.demolish}<p>Πάτα ό,τι θέλεις να φύγει</p>${btn('cancel', `${I.ok}<span>Τέλος</span>`, { cls: 'bt-wide', tip: 'Τέλος', key: 'Esc' })}</div>`;
      else if (tray === 'rooms') {
        cards = roomTray(html, st());
      } else if (tray === 'items') {
        const rank = (t: ItemType): number => (t === 'reception_desk' ? 0 : ITEMS[t].where === 'corridor' ? 1 : 2);
        const list = (Object.keys(ITEMS) as ItemType[]).sort((p, q) => rank(p) - rank(q)), need = new Set(Object.values(ROOMS).flatMap((r) => r.required));
        const inRooms = st().rooms.length > 0;
        cards = `<div class="bt-panel bt-cards"><div class="bt-scroll"><section><h2>Για τον διάδρομο</h2><div>${list.filter((t) => ITEMS[t].where !== 'room').map((t) => itemCard(t, t === 'reception_desk' && !placesOf('receptionist') ? 'todo' : '')).join('')}</div></section>
          ${inRooms ? `<section><h2>Μόνο για δωμάτια</h2><div>${list.filter((t) => ITEMS[t].where === 'room' && !need.has(t)).map((t) => itemCard(t)).join('')}</div></section>` : ''}</div></div>`;
      } else if (tray === 'staff') {
        cards = staffTray(html, st(), placesOf);
      } else if (tray === 'land') {
        cards = landTray(html, { free: st().money === null, now: st().map.building, to: (side) => grown(st().map, side)?.building ?? null, price: (side) => sim.cost({ type: 'expand', side }), what: 'το κτίριο', most: GROW.maxW });
      }
    }
    const kind = hold ? `hold ${hold.type}` : plan ? `plan ${plan.step}` : editRoom !== null ? 'edit' : 'tools';
    put(E.bar, bar, kind); put(E.tray, cards, hold || plan || editRoom !== null ? kind : demolish ? 'demolish' : tray ?? '');
    E.tray.hidden = !cards;
  };

  const drawSide = (): void => {
    if (line.busy) return;
    let h = '';
    const close = btn('close', I.x, { label: 'Κλείσιμο', cls: 'bt-close' });
    if (sel?.k === 'person') {
      const p = personOf(sel.id);
      if (!p) { select(null); return drawSide(); }
      if (!atWork(p)) sending = false;
      h = sending ? sendCard(html, st(), p, (id) => sim.check({ type: 'sendStaff', id: p.id, roomId: id })) : personCard(html, st(), p, following === p.id, close);
    } else if (sel?.k === 'room') {
      const r = roomOf(sel.id);
      if (!r) { select(null); return drawSide(); }
      h = roomCard(html, st(), r, inLine, close);
    } else if (sel?.k === 'item' || sel?.k === 'planItem') {
      const it: NewItem | undefined = sel.k === 'planItem' ? (plan?.items.includes(sel.item) ? sel.item : undefined) : itemOf(sel.id);
      if (!it) { select(null); return drawSide(); }
      const desk = sel.k === 'item' && it.type === 'reception_desk' ? (st().desks.find((d) => d.itemId === (it as Item).id) ?? { staffId: null, patientId: null, queue: [] }) : null;
      h = `<div class="bt-panel bt-info${desk ? ' bt-deskinfo' : ''}">${close}${desk ? `<h2>${ITEMS[it.type].name}</h2>${postCard(html, st(), 'receptionist', (it as Item).id, desk, inLine)}` : `<div class="bt-face">${pic(`item:${it.type}`, 'bt-photo')}</div><h2>${ITEMS[it.type].name}</h2>`}
        <div class="bt-col">${btn('moveitem', `${I.move}<span>Μετακίνηση</span>`, { cls: 'bt-wide' })}${btn('turnitem', `${I.rotate}<span>Στροφή</span>`, { cls: 'bt-wide', tip: 'Στροφή', key: 'R' })}${btn('killitem', `${I.trash}<span>${sel.k === 'item' && purse() !== null ? `Πούλησε${desk ? '<br>' : ' · '}${euro(resale(ITEMS[it.type].price))}` : 'Αφαίρεση'}</span>`, { cls: 'bt-wide bt-warn', tip: 'Αφαίρεση', key: 'Delete' })}</div></div>`;
    }
    put(E.side, h, sel ? (sel.k === 'planItem' ? `plan ${sel.item.type}` : `${sending ? 'send' : sel.k} ${sel.id}`) : '');
  };

  const lost = (): boolean => st().level?.result === 'lost';
  const cardOff = (): boolean => card === null || !!ask;
  const drawCard = (): void => {
    const was = E.card.dataset.k ?? '', now = card ?? '', seen = E.card.dataset.v ?? '', view = card === 'start' || card === 'menu' ? `${card} ${page}` : now;
    E.card.hidden = !card; E.card.dataset.k = now; E.card.dataset.v = view;
    if (card && card !== was) from = from ?? document.activeElement as HTMLElement | null;
    put(E.card, card === 'album' ? albumCard(I.album, btn('resume', I.x, { cls: 'bt-sq bt-shutcard', label: 'Κλείσε' })) : card === 'prizes' || (card && page === 'prizes' && (card === 'start' || card === 'menu')) ? prizesCard(btn, { game: 'hospital', pic: (k) => pic(k as ThumbKey), page: card !== 'prizes', now: ctx.startMenu ? null : { tick: st().tick, money: st().money, resting: st().resting, can: (what) => sim.check({ type: 'power', what }).ok } }) : card === 'won' ? wonCard(html, st(), paper) : card === 'lost' ? lostCard(html, st()) : card === 'lab' ? labCard(html, st()) : card === 'book' ? bookCard(html, st()) : card ? menuCard(html, { page, resume: card === 'menu' && !lost() ? st() : null, pick, desk: ctx.desk, saving, calm: ctx.startMenu ? calmWanted() : !!st().calm }) : '', view);
    showTab(E.card);
    for (const e of [E.head, E.top, E.hap, E.left, E.side, E.dock]) e.inert = !!(card || ask);
    E.card.inert = !!ask;
    if (card && view !== seen) { E.card.scrollTop = 0; if (!ask) (E.card.querySelector<HTMLElement>('.bt-go') ?? E.card.querySelector<HTMLElement>('button'))?.focus({ focusVisible: false, preventScroll: true } as FocusOptions); }
    if (!card && was && from) { if (from.isConnected) from.focus({ focusVisible: false } as FocusOptions); from = null; }
    const v: Speed = card && card !== 'start' ? 0 : speed;
    if (v !== sentSpeed) ctx.setSpeed((sentSpeed = v));
  };
  const drawAsk = (): void => {
    const was = !E.ask.hidden;
    E.ask.hidden = !ask;
    put(E.ask, ask ? `<div class="bt-panel" role="alertdialog" aria-modal="true" aria-label="${esc(ask.text)}"><p>${esc(ask.text)}</p><div class="bt-row">${btn('no', '<span>Όχι, άσ’ το</span>', { cls: 'bt-wide' })}${btn('yes', `<span>${esc(ask.yes)}</span>`, { cls: `bt-wide ${ask.mild ? 'bt-go' : 'bt-warn'}` })}</div></div>` : '');
    if (ask && !was) E.ask.querySelector<HTMLElement>('[data-act="no"]')!.focus({ focusVisible: false } as FocusOptions);
  };
  const draw = (): void => { dirty = false; watchFirst(); drawTop(); drawLeft(); drawDock(); drawSide(); drawCard(); drawAsk(); };

  // ---------------------------------------------------------------- helpers for picking on screen
  const v3 = new THREE.Vector3(), ndc = new THREE.Vector2(), ray = new THREE.Raycaster(), box = new THREE.Box3();
  const screen = (x: number, y: number, z: number): { x: number; y: number } | null => {
    v3.set(x, y, z).project(camera);
    if (v3.z > 1) return null;
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v3.x + 1) / 2) * r.width, y: r.top + ((1 - v3.y) / 2) * r.height };
  };
  const planItemAt = (x: number, y: number): NewItem | null => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
    ray.setFromCamera(ndc, camera);
    let best: NewItem | null = null, bd = Infinity;
    for (const o of planGroup.children) {
      const it = o.userData.item as NewItem;
      if (!ray.ray.intersectBox(box.setFromObject(o), v3)) continue;
      const d = v3.distanceTo(ray.ray.origin) + (ITEMS[it.type].solid ? 0 : 3);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  };
  const handleAt = (x: number, y: number): number => {
    let best = -1, bd = touch ? 46 : 30;
    const p = new THREE.Vector3();
    for (let i = 0; i < HANDLES.length; i++) {
      if (!bp.handle(i, p)) return -1;
      const s = screen(p.x, p.y, p.z), d = s ? Math.hypot(s.x - x, s.y - y) : 1e9;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const slotAt = (x: number, y: number): number => {
    if (!plan?.rect) return -1;
    let best = -1, bd = touch ? 110 : 80;
    plan.slots.forEach((d, i) => {
      const r = plan!.rect!, wx = d.side === 'e' ? r.x + r.w : d.side === 'w' ? r.x : d.at + 1, wz = d.side === 's' ? r.z + r.d : d.side === 'n' ? r.z : d.at + 1;
      for (const h of [1.1, 0.1]) { const s = screen(wx, h, wz), dist = s ? Math.hypot(s.x - x, s.y - y) : 1e9; if (dist < bd) { bd = dist; best = i; } }
    });
    return best;
  };

  // ---------------------------------------------------------------- placing one item
  const place = (o: THREE.Object3D, i: { type: ItemType; x: number; z: number; rot: Rot }): void => {
    const [w, d] = footprint(i.type, i.rot);
    o.position.set(i.x + w / 2, o.position.y, i.z + d / 2); o.rotation.y = (i.rot * Math.PI) / 2;
  };
  const planDraw = (): void => {
    const old = new Map(planGroup.children.map((o) => [o.userData.item as NewItem, o]));
    planGroup.clear();
    for (const it of plan?.items ?? []) {
      let o = old.get(it);
      if (!o) { o = models.item(it.type); o.userData = { item: it, pop: calm ? 1 : 0 }; }
      place(o, it); planGroup.add(o);
    }
  };
  /** The room the item is meant for: planned, being edited, or the one under the point. */
  const areaAt = (x: number, z: number): { rect: Rect; id: number | null; desk?: { x: number; z: number } } | null => {
    const desk = (list: { type: ItemType; x: number; z: number; rot: number }[]): { x: number; z: number } | undefined => {
      const k = list.find((i) => i.type === 'desk_set'); if (!k) return undefined;
      const [w, d] = footprint('desk_set', k.rot); return { x: k.x + w / 2, z: k.z + d / 2 };
    };
    if (plan?.rect) return { rect: plan.rect, id: null, desk: desk(plan.items) };
    const r = editRoom !== null ? roomOf(editRoom) : st().rooms.find((v) => inRect(v.rect, x, z));
    return r ? { rect: r.rect, id: r.id, desk: desk(st().items.filter((i) => i.roomId === r.id)) } : null;
  };
  const wallRot = (x: number, z: number, now: Rot): Rot => {
    const a = areaAt(x, z), b = a?.rect ?? st().map.building;
    const c: [number, Rot][] = [[z - b.z, 0], [x - b.x, 1], [b.z + b.d - z, 2], [b.x + b.w - x, 3]];
    if (!a) for (const { rect: r } of st().rooms) {
      if (x >= r.x && x <= r.x + r.w) { if (z < r.z) c.push([r.z - z, 2]); else c.push([z - r.z - r.d, 0]); }
      if (z >= r.z && z <= r.z + r.d) { if (x < r.x) c.push([r.x - x, 3]); else c.push([x - r.x - r.w, 1]); }
    }
    let best = now, bd = 4.5;
    for (const [d, r] of c) if (d > -0.5 && d < bd - (r === now ? 0.25 : 0)) { bd = d; best = r; }
    return best;
  };
  const checkHold = (h: Hold, x: number, z: number, rot: Rot): Check => {
    const item: NewItem = { type: h.type, x, z, rot };
    if (plan) return sim.checkPlanItem(plan.room, plan.rect!, plan.door!, plan.items, item);
    if (h.src.k === 'item') return sim.check({ type: 'moveItem', id: h.src.id, x, z, rot });
    const [w, d] = footprint(h.type, rot);
    return sim.check({ type: 'placeItem', item, roomId: areaAt(x + w / 2, z + d / 2)?.id ?? null });
  };
  const NUDGE = [[0, 0], [0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  /** Puts the ghost under the world point: rotation, snapping, limits, and a one-cell nudge to a good place. */
  const aim = (wx: number, wz: number, nudge = true): void => {
    const h = hold; if (!h) return;
    const a = areaAt(wx, wz), corridorOnly = ITEMS[h.type].where === 'corridor';
    if (!h.manual) {
      h.rot = h.type === 'chair_patient' && a?.desk
        ? (Math.abs(a.desk.x - wx) > Math.abs(a.desk.z - wz) ? (a.desk.x > wx ? 1 : 3) : a.desk.z > wz ? 0 : 2)
        : wallRot(wx, wz, h.rot);
    }
    const [w, d] = footprint(h.type, h.rot);
    let x = Math.round(wx - w / 2), z = Math.round(wz - d / 2);
    const b = st().map.building, near = wx > b.x - 2.5 && wz > b.z - 2.5 && wx < b.x + b.w + 2.5 && wz < b.z + b.d + 2.5;
    const lim = a ? (corridorOnly ? null : a.rect) : near ? b : null; // stay inside the walls while the pointer is a little outside
    if (lim) { x = clamp(x, lim.x, lim.x + lim.w - w); z = clamp(z, lim.z, lim.z + lim.d - d); }
    const key = `${x},${z},${h.rot},${st().layoutRev},${plan?.items.length ?? 0}`;
    if (key === h.key) return;
    h.key = key; h.set = true;
    let good: Check = checkHold(h, x, z, h.rot); const first = good; let gx = x, gz = z;
    if (!good.ok && nudge && !['wrongPlace', 'outside', 'notFound'].includes(good.problem)) for (const [dx, dz] of NUDGE) {
      const nx = x + dx, nz = z + dz;
      if (lim && (nx < lim.x || nz < lim.z || nx + w > lim.x + lim.w || nz + d > lim.z + lim.d)) continue;
      const c = checkHold(h, nx, nz, h.rot);
      if (c.ok) { good = c; gx = nx; gz = nz; break; }
    }
    const was = h.check?.ok;
    h.check = good.ok ? good : first; h.x = gx; h.z = gz;
    if (was !== h.check.ok) dirty = true;
    showHold();
  };
  const showHold = (): void => {
    const h = hold;
    ghostGroup.visible = foot.mesh.visible = !!h?.set;
    if (!h?.set) { bp.cells(undefined); return; }
    const ok = !!h.check?.ok, [w, d] = footprint(h.type, h.rot);
    place(ghostGroup, h);
    models.tint.setHex(ok ? P.green : P.red);
    foot.set(h.x, h.z, w, d); foot.color(ok ? P.green : P.red, 0.4);
    bp.cells(h.check && !h.check.ok ? h.check.cells : undefined);
  };
  /** touch: start somewhere sensible near the middle of the room or the screen */
  const firstSpot = (): void => {
    const h = hold!; let c: { x: number; z: number } | null;
    const a = plan?.rect ?? (editRoom !== null ? roomOf(editRoom)?.rect : undefined);
    if (a) c = { x: a.x + a.w / 2, z: a.z + a.d / 2 };
    else { const r = canvas.getBoundingClientRect(); c = ctx.groundAt(r.left + r.width / 2, r.top + r.height * 0.45); }
    if (!c) return;
    const b = st().map.building; c.x = clamp(c.x, b.x + 1, b.x + b.w - 1); c.z = clamp(c.z, b.z + 1, b.z + b.d - 1);
    // rooms: prefer the walls (far ones first), corridor: the nearest free place
    const pts: [number, number, number][] = [];
    if (a) for (let x = a.x + 0.5; x < a.x + a.w; x++) for (let z = a.z + 0.5; z < a.z + a.d; z++) pts.push([x, z, Math.min(x - a.x, z - a.z, (a.x + a.w - x) * 1.6, (a.z + a.d - z) * 1.6)]);
    else for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) pts.push([c.x + i, c.z + j, Math.hypot(i, j)]);
    if (h.type === 'chair_patient' || h.type === 'deflator_pad' || h.type === 'rug_round') for (const p of pts) if (a) p[2] = Math.hypot(p[0] - c.x, p[1] - c.z);
    pts.sort((p, q) => p[2] - q[2]);
    for (const [x, z] of pts) { h.key = ''; aim(x, z, false); if (h.check?.ok) return; }
    h.key = ''; aim(c.x, c.z);
  };
  const take = (type: ItemType, src: Hold['src'], from?: { x: number; z: number; type: ItemType; rot: Rot }): void => {
    if (hold) dropHold();
    select(null);
    hold = { type, rot: from?.rot ?? 0, manual: false, x: 0, z: 0, set: false, check: null, src, touch, key: '' };
    ghostGroup.clear(); ghostGroup.position.set(0, 0.02, 0); ghostGroup.add(models.ghost(type));
    dirty = true;
    if (from) lift(from); else if (touch) firstSpot(); else if (ptr) follow();
    showHold();
  };
  const endHold = (): void => { if (hold?.src.k === 'item') ctx.hide(null); hold = null; ghostGroup.clear(); showHold(); dirty = true; };
  /** cancel: a moved item goes back where it was */
  const dropHold = (): void => { if (hold?.src.k === 'plan') { plan?.items.push(hold.src.item); planDraw(); } endHold(); };
  const follow = (): void => { if (!hold || !ptr) return; const g = ctx.groundAt(ptr.x, ptr.y); if (g) aim(g.x, g.z); };
  const turn = (): void => {
    if (!hold) return;
    const [w, d] = footprint(hold.type, hold.rot), cx = hold.x + w / 2, cz = hold.z + d / 2;
    hold.rot = ((hold.rot + 1) % 4) as Rot; hold.manual = true; hold.key = '';
    if (!hold.touch && ptr) follow(); else aim(cx, cz);
    dirty = true;
  };
  const refuse = (): void => { voice.say('nope'); E.bubble.classList.remove('shake'); void E.bubble.offsetWidth; E.bubble.classList.add('shake'); };
  const drop = (many: boolean): void => {
    const h = hold; if (!h?.set) return;
    if (!h.check?.ok) { refuse(); return; }
    const item: NewItem = { type: h.type, x: h.x, z: h.z, rot: h.rot };
    if (plan) {
      const before = h.src.k === 'plan' ? [...plan.items, h.src.item] : [...plan.items];
      remember(before);
      plan.items.push(item); planDraw(); recheck(); voice.say('place');
      const required = ROOMS[plan.room].required, wasNeeded = h.src.k === 'new' && required.includes(h.type);
      const next = wasNeeded ? required.find((t) => !plan!.items.some((i) => i.type === t)) : undefined;
      if (many && h.src.k === 'new') { h.key = ''; h.set = !h.touch; follow(); return; }
      endHold();
      if (next) take(next, { k: 'new' });
      return;
    }
    const [w, d] = footprint(h.type, h.rot);
    const c: Command = h.src.k === 'item' ? { type: 'moveItem', id: h.src.id, x: h.x, z: h.z, rot: h.rot } : { type: 'placeItem', item, roomId: areaAt(h.x + w / 2, h.z + d / 2)?.id ?? null };
    const res = run(c);
    if (!res.ok) { h.check = res; showHold(); refuse(); return; }
    if (h.src.k === 'new' && h.type === 'reception_desk' && staffOf('receptionist') < placesOf('receptionist')) { endHold(); toast(`Ωραία ρεσεψιόν! ${STAFF.receptionist.need}`, I.happy, 'good'); tray = 'staff'; return; }
    if (many && h.src.k === 'new') { h.key = ''; follow(); dirty = true; return; }
    endHold();
  };

  // ---------------------------------------------------------------- planning a room
  const remember = (before: NewItem[]): void => { if (!plan) return; plan.past.push(before); plan.future = []; if (plan.past.length > 60) plan.past.shift(); };
  const recheck = (): void => {
    if (!plan?.rect || !plan.door) return;
    plan.final = sim.check(planned(plan, plan.door, plan.items));
    dirty = true;
  };
  const showPlan = (): void => {
    if (!plan) { bp.show(null, null, 'ok', false); bp.slots({ x: 0, z: 0, w: 0, d: 0 }, [], -1); return; }
    const ok = plan.rectCheck?.ok !== false;
    bp.show(plan.rect, plan.step === 'size' ? null : plan.door, plan.step === 'items' ? 'calm' : ok ? 'ok' : 'bad', plan.step === 'size');
    if (plan.rect) bp.slots(plan.rect, plan.step === 'door' ? plan.slots.filter((d) => d.side !== plan!.door?.side || d.at !== plan!.door.at) : [], plan.hotSlot);
  };
  const setRect = (r: Rect): void => {
    if (!plan) return;
    const p = plan.rect;
    if (p && p.x === r.x && p.z === r.z && p.w === r.w && p.d === r.d) return;
    const had = plan.rectCheck?.ok;
    if (p && p.w === r.w && p.d === r.d) { // the whole room slides: door and furniture go along
      const dx = r.x - p.x, dz = r.z - p.z;
      if (plan.door) plan.door = { side: plan.door.side, at: plan.door.at + (plan.door.side === 'n' || plan.door.side === 's' ? dx : dz) };
      for (const i of plan.items) { i.x += dx; i.z += dz; }
      if (plan.edit) planDraw();
    }
    plan.rect = r; plan.rectCheck = sim.checkRect(plan.room, r, plan.edit?.id);
    if (plan.edit) dirty = true; // the price follows
    if (!p || had !== plan.rectCheck.ok) dirty = true;
    showPlan();
  };
  const startPlan = (room: RoomType): void => {
    reset(); plan = { room, step: 'size', rect: null, rectCheck: null, door: null, slots: [], hotSlot: -1, items: [], past: [], future: [], final: null, edit: null };
    showPlan(); dirty = true;
  };
  const planState = (p: Plan): string => JSON.stringify([p.rect, p.door, p.items.map((i) => JSON.stringify(i)).sort()]);
  /** a standing room back on the drawing board, with everything in it; until it is done nothing changes for the people inside */
  const startResize = (r: Room): void => {
    reset();
    const items = st().items.filter((i) => i.roomId === r.id).map(({ type, x, z, rot }): NewItem => ({ type, x, z, rot }));
    plan = { room: r.type, step: 'size', rect: { ...r.rect }, rectCheck: OK, door: { ...r.door }, slots: [], hotSlot: -1, items, past: [], future: [], final: null, edit: { id: r.id, was: '' } };
    plan.edit!.was = planState(plan);
    ctx.hide({ room: r.id }); planDraw(); for (const o of planGroup.children) o.userData.pop = 1;
    showPlan(); dirty = true;
  };
  /** Furniture for the new walls: what still fits stays, the rest goes to the nearest free place. `lost` = there was none. */
  const refit = (p: Plan): { items: NewItem[]; moved: number; lost: number } => {
    const r = p.rect!, need = ROOMS[p.room].required, keep: NewItem[] = [], out: NewItem[] = []; let moved = 0, lost = 0;
    const fits = (i: NewItem): boolean => sim.checkPlanItem(p.room, r, p.door!, keep, i).ok;
    const first = [...p.items].sort((a, b) => Number(need.includes(b.type)) - Number(need.includes(a.type)));
    for (const i of first) if (fits(i)) keep.push(i); else out.push(i);
    for (const i of out) {
      const spots: { i: NewItem; far: number }[] = [];
      for (const rot of [0, 1, 2, 3] as Rot[]) { const [w, d] = footprint(i.type, rot); for (let x = r.x; x <= r.x + r.w - w; x++) for (let z = r.z; z <= r.z + r.d - d; z++) spots.push({ i: { type: i.type, x, z, rot }, far: Math.hypot(x - i.x, z - i.z) + (rot === i.rot ? 0 : 3) }); }
      const to = spots.sort((a, b) => a.far - b.far).find((v) => fits(v.i));
      if (to) { keep.push(to.i); moved++; } else lost++;
    }
    return { items: keep, moved, lost };
  };
  const doorSlots = (p: Plan): Door[] => {
    const r = p.rect!, list: Door[] = [];
    const fine = (door: Door): boolean => { const c = sim.check(planned(p, door, [])); return c.ok || c.problem === 'missingItem' || c.problem === 'accessBlocked'; };
    for (let x = r.x; x < r.x + r.w; x += TILE) for (const side of ['s', 'n'] as const) if (fine({ side, at: x })) list.push({ side, at: x });
    for (let z = r.z; z < r.z + r.d; z += TILE) for (const side of ['e', 'w'] as const) if (fine({ side, at: z })) list.push({ side, at: z });
    return list;
  };
  /** would people still get everywhere with this door? Tried with a ready-made furnishing, because the sim looks at the paths last. */
  const flows = (p: Plan, door: Door): Check => {
    const items = sim.autoFurnish(p.room, p.rect!, door);
    const c = items ? sim.check(planned(p, door, items)) : OK;
    return !c.ok && c.problem === 'blocksPath' ? c : OK;
  };
  /** true = the furniture had to change for it */
  const goStep = (to: Step, look = true): boolean => {
    const p = plan; let changed = false; if (!p) return false;
    if (hold) dropHold();
    select(null);
    const order: Step[] = ['size', 'door', 'items'];
    if (order.indexOf(to) > 0) {
      if (!p.rect) { voice.say('nope'); toast('Πρώτα σχεδίασε το δωμάτιο στο πάτωμα', I.size); return false; }
      if (!p.rectCheck?.ok) { oops(p.rectCheck!, { room: p.room }); return false; }
      p.slots = doorSlots(p);
      if (!p.slots.length) { toast('Από εδώ δεν μπορεί να μπει κανείς. Δοκίμασε πιο δίπλα!', I.door, 'bad'); return false; }
      if (!p.door || !p.slots.some((d) => d.side === p.door!.side && d.at === p.door!.at)) {
        const r = p.rect, rank = { s: 0, e: 20, w: 40, n: 60 };
        const score = (d: Door): number => rank[d.side] + Math.abs(d.at + 1 - (d.side === 's' || d.side === 'n' ? r.x + r.w * 0.7 : r.z + r.d * 0.6));
        const list = [...p.slots].sort((a, b) => score(a) - score(b));
        p.door = list.find((d) => flows(p, d).ok) ?? list[0];
      }
      if (to === 'items') { const c = flows(p, p.door); if (!c.ok) { oops(c); to = 'door'; } }
    }
    p.step = to; p.hotSlot = -1; voice.say('tap', { weight: 1 });
    if (to === 'items') { // a changed size or door may not leave room for everything
      const f = refit(p);
      if (f.lost) toast('Μερικά έπιπλα δεν χωρούσαν πια και τα μάζεψα', I.items); else if (f.moved) toast('Μετακίνησα μερικά έπιπλα για να χωρέσουν', I.items);
      p.items = f.items; p.past = []; p.future = []; changed = f.moved + f.lost > 0;
      recheck();
    }
    planDraw(); planGroup.visible = to === 'items' || !!p.edit; showPlan(); dirty = true;
    if (to === 'items' && look) reveal(p.rect!);
    return changed;
  };
  /** the furniture tray is tall: if it would cover the room, bring the room to the upper half of the screen */
  const reveal = (r: Rect): void => {
    let low = 0, left = 1e9, wide = -1e9;
    for (const [x, z] of [[r.x, r.z], [r.x + r.w, r.z], [r.x, r.z + r.d], [r.x + r.w, r.z + r.d]]) { const s = screen(x, 0, z); if (s) { low = Math.max(low, s.y); left = Math.min(left, s.x); wide = Math.max(wide, s.x); } }
    const c = canvas.getBoundingClientRect(), mx = c.left + c.width / 2;
    if (low < c.bottom - 300 && left > c.left && wide < c.right) return;
    const mid = ctx.groundAt(mx, c.top + c.height / 2), want = ctx.groundAt(mx, c.top + 80 + (c.height - 380) / 2);
    if (mid && want) ctx.focus(r.x + r.w / 2 + mid.x - want.x, r.z + r.d / 2 + mid.z - want.z);
  };
  const autoFurnish = (): void => {
    if (!plan?.rect || !plan.door) return;
    if (hold) dropHold();
    const list = sim.autoFurnish(plan.room, plan.rect, plan.door);
    if (!list) { toast('Δεν χωράνε όλα εδώ. Κάνε το δωμάτιο πιο μεγάλο!', I.size, 'bad'); return; }
    // leave out extras, last first, until the money is enough
    const need = ROOMS[plan.room].required, left = [...list];
    let cut = false;
    while (purse() !== null && planCost({ ...plan, items: left }) > purse()!) {
      const n = left.findLastIndex((i) => !need.includes(i.type)); if (n < 0) break;
      left.splice(n, 1); cut = true;
    }
    if (cut) toast('Έβαλα όσα φτάνουν τα χρήματα', I.coin);
    remember([...plan.items]); plan.items = left.map((i) => ({ ...i })); select(null); planDraw(); recheck(); voice.say('place');
  };
  const finish = (): void => {
    const p = plan; if (!p?.rect || !p.door) return;
    recheck();
    if (!p.final?.ok) {
      const c = p.final!;
      oops(c); if (!c.ok && c.problem === 'missingItem' && c.item) take(c.item, { k: 'new' });
      return;
    }
    if (p.edit && planState(p) === p.edit.was) { reset(); select({ k: 'room', id: p.edit.id }); return; } // just as it was
    const res = run(planned(p, p.door, p.items));
    if (!res.ok) { oops(res, { room: p.room }); return; }
    if (p.edit) { reset(); select({ k: 'room', id: p.edit.id }); toast('Μπράβο! Το δωμάτιο άλλαξε', I.happy, 'good'); return; }
    bp.party(p.rect.x, p.rect.z, p.rect.w, p.rect.d);
    const role = ROOMS[p.room].staff;
    reset();
    const free = !role || staffOf(role) > 0;
    toast(!role || staffOf(role) >= placesOf(role) ? 'Μπράβο! Το δωμάτιο είναι έτοιμο!' : free ? `Μπράβο! Ίσως θέλεις ${STAFF[role].one} ακόμα` : `Μπράβο! ${STAFF[role].need} για να ανοίξει`, I.happy, 'good');
    if (!free) tray = 'staff';
  };

  /** done with the new size: straight to the end when the furniture still stands as it did, otherwise one more look at it */
  const resized = (): void => { const changed = goStep('items', false); if (!changed && plan?.step === 'items') finish(); if (plan?.step === 'items') reveal(plan.rect!); };

  // ---------------------------------------------------------------- modes
  const select = (s: Selection): void => { if (following !== null && !(s?.k === 'person' && s.id === following)) following = null; sel = s; sending = false; inLine = null; dirty = true; };
  const reset = (): void => {
    if (hold) endHold();
    if (drag) { drag = null; ctx.setCameraDragEnabled(true); carry.hideChip(); }
    if (plan?.edit) ctx.hide(null);
    plan = null; editRoom = null; demolish = false; tray = null; ask = null; over = null;
    planGroup.clear(); planGroup.visible = true; select(null); showPlan(); bp.cells(undefined); dirty = true;
  };
  const cancel = (): void => {
    if (ask) { ask = null; dirty = true; return; }
    if (hold) { dropHold(); if (plan) recheck(); return; }
    if (sending) { sending = false; dirty = true; return; }
    if (sel) { select(null); return; }
    if ((money || fun) && !plan) { money = fun = false; dirty = true; return; }
    if (plan?.edit) { const { id, was } = plan.edit, back = (): void => { reset(); select({ k: 'room', id }); }; if (planState(plan) === was) back(); else ask = { text: 'Να μείνει το δωμάτιο όπως ήταν;', yes: 'Ναι, όπως ήταν', act: back }; dirty = true; return; }
    if (plan && plan.items.length) { ask = { text: 'Να πετάξουμε το σχέδιο του δωματίου;', yes: 'Ναι, πέταξέ το', act: reset }; dirty = true; return; }
    reset();
  };
  const undo = (fwd: boolean): void => {
    if (hold) dropHold();
    if (plan) {
      const from = fwd ? plan.future : plan.past, to = fwd ? plan.past : plan.future, v = from.pop();
      voice.say(v ? (fwd ? 'redo' : 'undo') : 'nope');
      if (v) { to.push([...plan.items]); plan.items = v; select(null); planDraw(); recheck(); }
      return;
    }
    const could = fwd ? sim.canRedo : sim.canUndo;
    if (fwd ? sim.redo() : sim.undo()) { voice.say(fwd ? 'redo' : 'undo'); toast(fwd ? 'Το ξαναέκανα' : 'Το πήρα πίσω', fwd ? I.redo : I.undo); }
    else if (!could) voice.say('nope');
    else toast(purse() === null ? 'Κάποιος είναι στη μέση. Περίμενε λίγο!' : 'Δεν γίνεται τώρα: κάποιος είναι στη μέση ή δεν φτάνουν τα χρήματα', I.x, 'bad');
    if (editRoom !== null && !roomOf(editRoom)) reset();
    dirty = true;
  };
  const killItem = (i: Item): void => { const back = refund({ type: 'removeItem', id: i.id }), c = run({ type: 'removeItem', id: i.id }); if (c.ok) { toast(`Έφυγε: ${ITEMS[i.type].name}${back}`, I.trash); if (sel?.k === 'item') select(null); } else if (c.problem === 'missingItem') toast('Το δωμάτιο δεν δουλεύει χωρίς αυτό', I.x, 'bad'); else oops(c, { item: i.type }); dirty = true; };
  const killRoom = (r: Room): void => {
    const n = r.queue.length + (r.patientId !== null ? 1 : 0);
    ask = { text: `Να γκρεμίσουμε: ${ROOMS[r.type].name};${n ? ` Έχει κόσμο: ${n}` : ''}`, yes: 'Γκρέμισέ το', act: () => {
      const c = run({ type: 'removeRoom', id: r.id });
      if (c.ok) { bp.party(r.rect.x, r.rect.z, r.rect.w, r.rect.d); toast('Έγινε! Αν το μετάνιωσες, πάτα αναίρεση', I.demolish); select(null); } else oops(c, { room: r.type });
    } };
    dirty = true;
  };
  const turnItem = (): void => {
    const cur = sel?.k === 'item' ? itemOf(sel.id) : sel?.k === 'planItem' ? sel.item : null; if (!cur) return;
    const [w, d] = footprint(cur.type, cur.rot), cx = cur.x + w / 2, cz = cur.z + d / 2;
    const others = plan?.items.filter((i) => i !== cur) ?? [];
    let first: Check | null = null;
    for (const s of [1, 2, 3]) {
      const rot = ((cur.rot + s) % 4) as Rot, [nw, nd] = footprint(cur.type, rot);
      for (const [dx, dz] of NUDGE) {
        const x = Math.round(cx - nw / 2) + dx, z = Math.round(cz - nd / 2) + dz;
        const c = plan ? sim.checkPlanItem(plan.room, plan.rect!, plan.door!, others, { type: cur.type, x, z, rot }) : sim.check({ type: 'moveItem', id: (cur as Item).id, x, z, rot });
        first ??= c;
        if (!c.ok) continue;
        if (plan) { const item = { type: cur.type, x, z, rot }; remember([...plan.items]); plan.items = [...others, item]; sel = { k: 'planItem', item }; planDraw(); recheck(); }
        else sim.do({ type: 'moveItem', id: (cur as Item).id, x, z, rot });
        voice.say('tap', { weight: 4 }); // a turn sounds the same in the hand and on the floor
        dirty = true; return;
      }
    }
    if (first) oops(first, { item: cur.type });
  };
  const setSpeed = (v: Speed): void => { speed = v; if (v) lastSpeed = v; dirty = true; };

  const askGrow = (side: GrowSide): void => {
    const c = sim.check({ type: 'expand', side }), price = sim.cost({ type: 'expand', side });
    if (!c.ok) { oops(c); return; }
    overPlot = side;
    ask = { text: `Να μεγαλώσουμε το νοσοκομείο ${side === 'e' ? 'στο πλάι' : 'μπροστά'};${purse() === null ? '' : ` Κοστίζει ${euro(price).replace(' ', '\u00a0')} και ο χώρος μένει για πάντα.`}`, yes: 'Ναι, μεγάλωσέ το', act: () => {
      const r = run({ type: 'expand', side });
      if (r.ok) { tray = null; toast('Το νοσοκομείο μεγάλωσε! Χωράνε κι άλλα δωμάτια', I.happy, 'good'); } else oops(r);
      dirty = true;
    } };
    dirty = true;
  };
  /** the strip for sale on a side, while the land tray is open */
  const plotRect = (side: GrowSide): Rect | null => {
    const b = st().map.building, to = tray === 'land' && !hold && !plan ? grown(st().map, side)?.building : undefined;
    return !to ? null : side === 'e' ? { x: b.x + b.w, z: b.z, w: to.w - b.w, d: b.d } : { x: b.x, z: b.z + b.d, w: b.w, d: to.d - b.d };
  };
  const plotAt = (x: number, y: number): GrowSide | null => { const g = tray === 'land' ? ctx.groundAt(x, y) : null; return (g && plots.find((p) => { const r = plotRect(p.side); return r && inRect(r, g.x, g.z); })?.side) ?? null; };
  /** what will happen to the running game when another one opens */
  const keepSay = (): string => (ctx.desk?.keeps() ? ' Το τωρινό θα μείνει στα «Αποθηκευμένα».' : '');
  const askNew = (go: () => void): void => { ask = { text: `Να ξεκινήσουμε καινούριο παιχνίδι;${keepSay() || ' Το τωρινό νοσοκομείο θα σβηστεί.'}`, yes: 'Ναι, νέο παιχνίδι', act: go, mild: !!keepSay() }; };
  /** saves the running game; the button on the page tells how it goes */
  const saveNow = (): void => {
    if (!ctx.desk || saving === 'busy') return;
    voice.say(null); saving = 'busy'; ctx.desk.save((ok) => { audio().play(ok ? 'save' : 'nope'); saving = ok ? 'saved' : 'full'; draw(); setTimeout(() => { if (saving === 'saved') { saving = ''; dirty = true; } }, 2500); });
  };
  /** takes the camera to somebody and opens the card */
  const show = (p: Person): void => { ctx.focus(p.x, p.z); if (plan || hold || editRoom !== null) return; demolish = false; tray = null; select({ k: 'person', id: p.id }); };
  const sendTo = (id: number, roomId: number): void => {
    const r = roomOf(roomId), c = run({ type: 'sendStaff', id, roomId });
    if (!c.ok) { oops(c); return; }
    sending = false; toast(`Πηγαίνει: ${r ? roomLabel(st(), r) : 'Ρεσεψιόν'}`, I.send, 'good');
  };
  /** a button or its key; what it does has a sound of its own or sounds like a button */
  const act = (a: string): void => voice.during(() => { voice.say('tap'); obey(a); });
  /** points of this endless game that are in the purse */
  let given = -1;
  const obey = (a: string): void => {
    const [name, arg] = a.split(':');
    dirty = true;
    switch (name) {
      case 'tray': { const same = tray === arg; if (demolish) demolish = false; select(null); tray = same ? null : (arg as Tray); if (tray === 'land') { const b = st().map.building; ctx.focus(b.x + b.w * 0.7, b.z + b.d * 0.75); } break; }
      case 'grow': askGrow(arg as GrowSide); break;
      case 'room': { const l = lockOf(st(), arg as RoomType); if (l) { act(`locked:${arg}`); break; } if (plan?.items.length) { voice.say('nope'); break; } card = null; startPlan(arg as RoomType); break; }
      case 'locked': { const l = lockOf(st(), arg as RoomType); if (l?.by === 'research') card = 'lab'; else if (l) voice.say('nope'), toast(`${ROOMS[arg as RoomType].name}: θα το βρεις ${l.level ? `στην πίστα ${l.level}` : 'αργότερα'}`, I.lock); break; }
      case 'take': if (lockedAt(arg) !== null || ctx.startMenu) break; if (card) { reset(); card = null; } if (hold?.type === arg) dropHold(); else { tray = null; take(arg as ItemType, { k: 'new' }); } break;
      case 'prizes': if (lost()) break; if (hold) dropHold(); card = 'prizes'; break;
      case 'wear': { const o = arg === 'none' ? null : arg as Outfit; if (o && lockedAt(o) !== null) break; voice.say('switch'); wear('hospital', o); ctx.dress(o); break; }
      case 'power': { // the card makes room, so that everybody sees what happens
        const what = arg as Power; if (ctx.startMenu || lockedAt(what) !== null || !run({ type: 'power', what }).ok) break;
        const [text, icon] = powerDone(what); card = null; toast(text, icon, 'good'); if (!calm) shower(ui, what); break;
      }
      case 'hands': if (!plan && !hold) { reset(); tray = 'staff'; } break;
      case 'hire': { const c = run({ type: 'hire', role: arg as StaffRole }); if (c.ok) toast(`Καλώς ήρθες! ${STAFF[arg as StaffRole].name} στη δουλειά`, I.happy, 'good'); else oops(c); break; }
      case 'undo': undo(false); break;
      case 'redo': undo(true); break;
      case 'demolish': { const on = !demolish; reset(); demolish = on; break; }
      case 'cancel': cancel(); break;
      case 'close': select(null); break;
      case 'rotate': turn(); break;
      case 'drop': drop(false); break;
      case 'step': goStep(arg as Step); break;
      case 'resized': resized(); break;
      case 'forth': goStep(plan?.step === 'size' ? 'door' : 'items'); break;
      case 'auto': autoFurnish(); break;
      case 'finish': finish(); break;
      case 'speed': voice.say('switch'); setSpeed(Number(arg) as Speed); break;
      case 'faster': voice.say('switch'); setSpeed(!speed ? lastSpeed : speed === 4 ? 1 : (speed * 2) as Speed); break;
      case 'mute': voice.say('switch'); toggleMute(); break;
      case 'sound': case 'music': voice.say('switch'); toggleOne(name); break;
      case 'evening': voice.say('switch'); evening = !evening; ctx.setEvening(evening); break;
      case 'yes': { const f = ask?.act; ask = null; f?.(); break; }
      case 'no': ask = null; break;
      case 'menu': if (ctx.newGame) { reset(); card = 'menu'; page = 'home'; } break;
      case 'resume': card = lost() ? 'lost' : null; break;
      case 'page': page = arg as Page; break;
      case 'pick': pick = Number(arg); break;
      case 'next': ctx.newGame?.(arg as NewGame); break;
      case 'calm': { voice.say('switch'); const on = !(ctx.startMenu ? calmWanted() : st().calm); keepCalm(on); if (!ctx.startMenu) run({ type: 'setCalm', on }); break; }
      case 'lab': case 'book': if (hold) dropHold(); card = name; break;
      case 'find': { // another choice starts from the beginning
        const go = (): void => { const c = run({ type: 'research', room: arg as RoomType }); if (!c.ok) oops(c); }, r = st().research;
        if (r.current === arg) break;
        if (r.current && r.progress > 0.1) ask = { text: 'Να αλλάξουμε έρευνα; Θα αρχίσει από την αρχή.', yes: 'Ναι, άλλαξέ τη', act: go }; else go();
        break;
      }
      case 'answer': { const c = run({ type: 'answer', accept: arg === 'yes' }); if (!c.ok) oops(c); break; }
      case 'happening': { // the next one of them at every press
        const h = st().happening; if (!h) break;
        const list = st().people.filter((p) => (h.kind === 'vip' ? p.kind === 'vip' : p.urgent) && p.activity !== 'leaving');
        const p = list[(list.findIndex((v) => sel?.k === 'person' && v.id === sel.id) + 1) % Math.max(1, list.length)];
        if (p) show(p); else toast(h.kind === 'vip' ? 'Ο επισκέπτης φεύγει' : 'Έρχονται, σε λίγο θα είναι εδώ', I.clock);
        break;
      }
      case 'who': { const p = personOf(Number(arg)); if (p) show(p); break; }
      case 'goto': { const r = roomOf(Number(arg)); card = null; if (r) { ctx.focus(r.rect.x + r.rect.w / 2, r.rect.z + r.rect.d / 2); if (!plan && !hold && editRoom === null) { demolish = false; tray = null; select({ k: 'room', id: r.id }); } } break; }
      case 'send': if (sel?.k === 'person') { const p = personOf(sel.id); sending = !sending; following = null; good = p ? st().rooms.filter((r) => canGo(p, r).ok) : []; } break;
      case 'sendto': if (sel?.k === 'person') sendTo(sel.id, Number(arg)); break;
      case 'repair': if (sel?.k === 'room') { const c = run({ type: 'repair', roomId: sel.id }); if (c.ok) toast('Ο επιστάτης έρχεται!', I.wrench, 'good'); else oops(c); } break;
      case 'q': { const id = Number(arg); inLine = inLine === id ? null : id; break; }
      case 'qmove': {
        const station = sel?.k === 'room' || sel?.k === 'item' ? sel.id : -1, q = queueOf(station), i = q.indexOf(inLine ?? -1); if (i < 0) break;
        moveInQueue(station, inLine!, clamp(arg === 'first' ? 0 : i + (arg === 'up' ? -1 : 1), 0, q.length - 1)); break;
      }
      case 'foldfirst': firstFolded = !firstFolded; break;
      case 'new': { const n = /^level(\d+)$/.exec(arg); if (n && !levelOpen(Number(n[1]))) { voice.say('nope'); break; } const go = (): void => ctx.newGame?.(arg as NewGame); if (card === 'start' || st().level?.result === 'lost') go(); else askNew(go); break; }
      case 'again': askNew(() => ctx.newGame?.(again())); break;
      case 'retry': ctx.newGame?.(again()); break;
      case 'levels': reset(); card = ctx.startMenu ? 'start' : 'menu'; page = 'levels'; pick = nextLevel(); break;
      case 'chapter': pick = firstIn(Number(arg)); break;
      case 'save': saveNow(); break;
      case 'load': { const n = Number(arg), go = (): void => { if (!ctx.desk?.load(n)) toast('Αυτό το παιχνίδι δεν ανοίγει πια.', I.trash); }; if (!ctx.desk?.game() || lost()) go(); else ask = { text: `Να ανοίξουμε το αποθηκευμένο;${keepSay() || ' Το τωρινό θα κλείσει.'}`, yes: 'Ναι, άνοιξέ το', act: go, mild: true }; break; }
      case 'tofile': if (!ctx.desk) break; if (!ctx.desk!.game()) break; voice.say('save'); downloadText(fileName('nosokomeio'), ctx.desk!.pack()); toast('Το αρχείο κατέβηκε. Φύλαξέ το!', I.toFile, 'good'); break;
      case 'fromfile': if (!ctx.desk) break; askFile((text) => { // the player chose a file: from here on it is a press of its own
        const go = (): void => { const r = ctx.desk!.unpack(text); if (r !== 'ok') { audio().play('nope'); toast(r === 'other' ? 'Αυτό είναι για το λούνα παρκ. Άνοιξέ το εκεί!' : 'Αυτό το αρχείο δεν είναι παιχνίδι της Τρελούπολης.', I.fromFile, 'bad'); } };
        if (!ctx.desk!.game() || lost()) go(); else ask = { text: `Να ανοίξουμε το παιχνίδι από το αρχείο;${keepSay() || ' Το τωρινό θα κλείσει.'}`, yes: 'Ναι, άνοιξέ το', act: go, mild: true }; draw();
      }); break;
      case 'unsave': { const s = ctx.desk?.shelf.list().find((v) => v.n === Number(arg)); if (s) ask = { text: `Να σβήσουμε το αποθηκευμένο «${s.title}»; Δεν ξαναγυρίζει.`, yes: 'Ναι, σβήσε το', act: () => { ctx.desk!.shelf.remove(s.n); if (saving !== 'busy') saving = ''; } }; break; }
      case 'games': ctx.toGames?.(); break;
      case 'goals': goalsFolded = !goalsFolded; break;
      case 'purse': money = !money; break;
      case 'fun': fun = !fun; money = false; break;
      case 'album': if (lost()) break; if (hold) dropHold(); card = 'album'; break;
      case 'photo': fun = money = false; voice.say(null); reset(); photo.start(); break;
      case 'advice': { const a = advice(st(), advised); if (a) { reset(); act(a.act); } break; }
      case 'first': { const v = firstSteps(st())[Number(arg)]; if (!v || v.ok) break; reset(); act(v.act); break; }
      case 'follow': if (sel?.k === 'person') following = following === sel.id ? null : sel.id; break;
      case 'fire': if (sel?.k === 'person') {
        const p = personOf(sel.id); if (!p) break;
        ask = { text: `Να φύγει από τη δουλειά: ${personName(p)};`, yes: 'Ναι, γεια σου!', act: () => { const c = run({ type: 'fire', id: p.id }); if (c.ok) { toast(`Γεια σου, ${personName(p)}!`, I.staff); select(null); } else oops(c); } };
      } break;
      case 'editroom': if (sel?.k === 'room') { const id = sel.id, r = roomOf(id); reset(); editRoom = id; if (r) reveal(r.rect); } break;
      case 'resize': if (sel?.k === 'room') { const r = roomOf(sel.id); if (r) startResize(r); } break;
      case 'killroom': if (sel?.k === 'room') { const r = roomOf(sel.id); if (r) killRoom(r); } break;
      case 'moveitem':
        if (sel?.k === 'item') { const i = itemOf(sel.id); if (i) { take(i.type, { k: 'item', id: i.id }, i); ctx.hide({ item: i.id }); } }
        else if (sel?.k === 'planItem' && plan) { const i = sel.item; plan.items = plan.items.filter((v) => v !== i); planDraw(); take(i.type, { k: 'plan', item: i }, i); }
        break;
      case 'turnitem': turnItem(); break;
      case 'killitem':
        if (sel?.k === 'item') { const i = itemOf(sel.id); if (i) killItem(i); }
        else if (sel?.k === 'planItem' && plan) { const i = sel.item; voice.say('remove'); remember([...plan.items]); plan.items = plan.items.filter((v) => v !== i); select(null); planDraw(); recheck(); }
        break;
    }
  };
  /** a picked up item starts where it stood */
  const lift = (i: { x: number; z: number; type: ItemType; rot: Rot }): void => {
    if (!hold) return;
    const [w, d] = footprint(i.type, i.rot);
    hold.manual = true; aim(i.x + w / 2, i.z + d / 2); hold.manual = false;
  };

  // ---------------------------------------------------------------- input
  /** cards that can simply be put away */
  const foldable = (): boolean => card === 'menu' || card === 'lab' || card === 'book' || card === 'prizes' || card === 'album';
  ui.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (!b) { if (e.target === E.ask) act('no'); else if (e.target === E.card && foldable()) act('resume'); if (dirty) draw(); return; }
    if ((e as PointerEvent).pointerType) touch = (e as PointerEvent).pointerType !== 'mouse';
    if (e.detail > 1 && E.bar.contains(b) && performance.now() - barAt < 600) return; // a double click must not hit the button that just appeared there
    if (e.detail > 0) b.blur(); // so Space keeps meaning pause after a mouse click
    ptr = null;
    const what = b.dataset.act!; if (E.toasts.contains(b)) b.remove();
    const off = b.getAttribute('aria-disabled') === 'true'; // some of them still say why not
    voice.during(() => { if (off) voice.say('nope', { weight: 0.5 }); act(what); }); draw();
  });
  ui.addEventListener('wheel', (e) => { // an ordinary mouse wheel moves the card strips sideways
    const s = (e.target as HTMLElement).closest('.bt-scroll'); if (s && Math.abs(e.deltaY) > Math.abs(e.deltaX)) s.scrollLeft += e.deltaY;
  }, { passive: true });
  const point = (e: PointerEvent): void => { dragAt = { x: e.clientX, y: e.clientY }; };
  const applyDrag = (): void => {
    if (!drag || !dragAt || !drag.moved) return;
    const g = ctx.groundAt(dragAt.x, dragAt.y); dragAt = null;
    if (!g || drag.k === 'staff') return;
    const b = st().map.building, T = TILE;
    if (drag.k === 'ghost') { aim(g.x + drag.ox, g.z + drag.oz); return; }
    if (drag.k === 'draw') {
      const t = (v: number, lo: number, size: number): number => clamp(Math.floor(v / T) * T, lo, lo + size - T);
      const ax = t(drag.gx, b.x, b.w), az = t(drag.gz, b.z, b.d), bx = t(g.x, b.x, b.w), bz = t(g.z, b.z, b.d);
      setRect({ x: Math.min(ax, bx), z: Math.min(az, bz), w: Math.abs(ax - bx) + T, d: Math.abs(az - bz) + T });
      return;
    }
    const f = drag.from, mx = Math.round((g.x - drag.gx) / T) * T, mz = Math.round((g.z - drag.gz) / T) * T;
    if (drag.k === 'move') { setRect({ ...f, x: clamp(f.x + mx, b.x, b.x + b.w - f.w), z: clamp(f.z + mz, b.z, b.z + b.d - f.d) }); return; }
    const [dx, dz] = HANDLES[drag.h];
    let x0 = f.x, x1 = f.x + f.w, z0 = f.z, z1 = f.z + f.d;
    if (dx < 0) x0 = clamp(x0 + mx, b.x, x1 - T); if (dx > 0) x1 = clamp(x1 + mx, x0 + T, b.x + b.w);
    if (dz < 0) z0 = clamp(z0 + mz, b.z, z1 - T); if (dz > 0) z1 = clamp(z1 + mz, z0 + T, b.z + b.d);
    setRect({ x: x0, z: z0, w: x1 - x0, d: z1 - z0 });
  };
  // ---- a person in the hand
  const pickup = (d: Drag & { k: 'staff' }): void => {
    const p = personOf(d.pid); if (!p) return;
    audio().play('pick');
    if (tray || sel) { tray = null; select(null); }
    good = st().rooms.filter((r) => canGo(p, r).ok); dirty = true;
  };
  const areaOf = (i: Item): Rect => { const [w, d] = footprint(i.type, i.rot); return { x: i.x, z: i.z, w, d }; };
  const whyNot = (p: Person, r: Room, c: Check): string => (c.ok || c.problem !== 'notNow' ? reason(c) : r.type === 'training' ? 'Έχει ήδη όλα τα αστέρια' : p.role === 'handyman' ? 'Εδώ όλα δουλεύουν μια χαρά' : 'Πρώτα θέλει επισκευή');
  const underHand = (x: number, y: number): { room?: Room; ok: boolean; say: string; at: { x: number; z: number } | null } => {
    const p = drag?.k === 'staff' ? personOf(drag.pid) : undefined, g = ctx.groundAt(x, y);
    if (!p || !g || document.elementFromPoint(x, y) !== canvas) return { ok: false, say: 'Μέσα στο νοσοκομείο!', at: null };
    const id = ctx.pickRoom(x, y), room = id === null ? undefined : roomOf(id);
    if (room) { const c = canGo(p, room); return { room, ok: c.ok, say: c.ok ? roomLabel(st(), room) : whyNot(p, room, c), at: g }; }
    const c = sim.check({ type: 'dropStaff', id: p.id, x: g.x, z: g.z });
    const desk = p.role === 'receptionist' && st().items.some((i) => i.type === 'reception_desk' && inRect(areaOf(i), g.x, g.z));
    return { ok: c.ok, say: c.ok ? (desk ? 'Στη ρεσεψιόν' : 'Στον διάδρομο') : reason(c), at: g };
  };
  const carryFrame = (dt: number): void => {
    const p = sending && sel?.k === 'person' ? personOf(sel.id) : undefined;
    if (drag?.k !== 'staff' || !drag.moved || drag.dead) {
      if (p) { const id = ptr && !touch ? ctx.pickRoom(ptr.x, ptr.y) : null, r = id === null ? undefined : roomOf(id); carry.rooms(good, r ? { room: r, ok: good.includes(r) } : null); } else carry.rooms(null);
      return;
    }
    const d = drag, who = personOf(d.pid);
    if (!who || !atWork(who)) { d.dead = true; carry.hideChip(); return; }
    const h = underHand(d.x, d.y);
    carry.rooms(good, h.room ? { room: h.room, ok: h.ok } : null);
    carry.at(d.x, d.y, who, pic(`look:${who.look}`, 'bt-photo'), h.say, h.at ? (h.ok ? 'ok' : 'bad') : '');
    // near the edge of the screen the hospital slides along
    const r = canvas.getBoundingClientRect(), M = 36, ex = d.x < r.left + M ? -1 : d.x > r.right - M ? 1 : 0, ey = d.y < r.top + M ? -1 : d.y > r.bottom - M ? 1 : 0;
    if (!ex && !ey) return;
    const mx = r.left + r.width / 2, my = r.top + r.height / 2, a = ctx.groundAt(mx, my), b = ctx.groundAt(mx + ex * 60, my + ey * 60); if (!a || !b) return;
    const n = Math.hypot(b.x - a.x, b.z - a.z) || 1; ctx.focus(a.x + ((b.x - a.x) / n) * 60 * Math.min(dt, 0.05), a.z + ((b.z - a.z) / n) * 60 * Math.min(dt, 0.05));
  };
  const letGo = (d: Drag & { k: 'staff' }): void => {
    const p = personOf(d.pid), h = underHand(d.x, d.y); carry.hideChip();
    if (!p || !d.moved || d.dead || !h.at) return;
    const c = run({ type: 'dropStaff', id: p.id, x: h.at.x, z: h.at.z });
    if (c.ok) toast(h.room ? `Έφτασε: ${h.say}` : h.say, I.hand, 'good'); else oops(c);
  };
  const nearGhost = (x: number, y: number): boolean => {
    if (!hold?.set) return false;
    const [w, d] = footprint(hold.type, hold.rot), g = ctx.groundAt(x, y);
    if (g && g.x > hold.x - 0.6 && g.x < hold.x + w + 0.6 && g.z > hold.z - 0.6 && g.z < hold.z + d + 0.6) return true;
    const s = screen(hold.x + w / 2, models.height(hold.type) / 2, hold.z + d / 2);
    return !!s && Math.hypot(s.x - x, s.y - y) < 48;
  };
  // capture phase: decide who owns the drag before the camera sees the press
  const onDown = (e: PointerEvent): void => {
    touch = e.pointerType !== 'mouse'; shift = e.shiftKey; dragged = false;
    if (hold) hold.touch = touch;
    (document.activeElement as HTMLElement | null)?.blur?.();
    down.add(e.pointerId);
    if (down.size > 1) { // second finger: the camera takes over, the half-made stroke is forgotten
      if (drag) {
        if (plan) { if (drag.k === 'draw') { plan.rect = null; plan.rectCheck = null; showPlan(); dirty = true; } else if (drag.k === 'handle' || drag.k === 'move') setRect(drag.from); }
        carry.hideChip(); drag = null; dragged = true; bp.hotHandle(-1);
      }
      ctx.setCameraDragEnabled(true);
      return;
    }
    right = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
    if (e.button !== 0 || ask || card) return;
    const g = ctx.groundAt(e.clientX, e.clientY), base = { id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
    if (plan?.step === 'size' && g) {
      const h = plan.rect ? handleAt(e.clientX, e.clientY) : -1;
      if (h >= 0) { drag = { ...base, k: 'handle', h, gx: g.x, gz: g.z, from: plan.rect! }; bp.hotHandle(h); }
      else if (plan.rect && inRect(plan.rect, g.x, g.z)) drag = { ...base, k: 'move', gx: g.x, gz: g.z, from: plan.rect };
      else if (!plan.rect && inRect(st().map.building, g.x, g.z)) drag = { ...base, k: 'draw', gx: g.x, gz: g.z };
    } else if (hold && touch && g && nearGhost(e.clientX, e.clientY)) {
      const [w, d] = footprint(hold.type, hold.rot);
      drag = { ...base, k: 'ghost', ox: hold.x + w / 2 - g.x, oz: hold.z + d / 2 - g.z };
    } else if (!plan && !hold && !demolish && editRoom === null && !sending) {
      const id = ctx.pickPerson(e.clientX, e.clientY), p = id === null ? undefined : personOf(id);
      if (p && atWork(p)) drag = { ...base, k: 'staff', pid: p.id, x: e.clientX, y: e.clientY, dead: false };
    }
    if (drag) ctx.setCameraDragEnabled(false);
  };
  const onMove = (e: PointerEvent): void => {
    if (e.buttons && following !== null && !drag && down.size && (Math.abs(e.movementX) + Math.abs(e.movementY) > 3)) { following = null; dirty = true; }
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) >= SLOP) { drag.moved = dragged = true; if (drag.k === 'staff') pickup(drag); }
    if (drag.k === 'staff') { drag.x = e.clientX; drag.y = e.clientY; } else if (drag.moved) point(e);
  };
  const onUp = (e: PointerEvent): void => {
    down.delete(e.pointerId); shift = e.shiftKey;
    if (right && e.button === 2) { if (hold && Math.hypot(e.clientX - right.x, e.clientY - right.y) < SLOP) act('rotate'); right = null; }
    if (!drag || e.pointerId !== drag.id) return;
    if (e.type === 'pointercancel') { if (drag.k === 'handle' || drag.k === 'move') setRect(drag.from); }
    else if (drag.k === 'staff') { drag.x = e.clientX; drag.y = e.clientY; const d = drag; voice.during(() => letGo(d)); } else { if (drag.moved) { point(e); if (drag.k !== 'ghost') audio().play('tap'); } applyDrag(); }
    carry.hideChip();
    drag = null; bp.hotHandle(-1); ctx.setCameraDragEnabled(true); dirty = true;
  };
  const onLeave = (): void => { ptr = null; over = null; bp.hotHandle(-1); };
  canvas.addEventListener('pointerdown', onDown, { capture: true });
  canvas.addEventListener('pointermove', onMove, { capture: true });
  canvas.addEventListener('pointerup', onUp, { capture: true });
  canvas.addEventListener('pointercancel', onUp, { capture: true });
  canvas.addEventListener('pointerleave', onLeave);

  const onKey = (e: KeyboardEvent): void => {
    if (photo.open) { if (e.type === 'keydown') photo.key(e); return; }
    if (e.key === 'Shift') shift = e.type === 'keydown';
    if (e.type !== 'keydown') return;
    const t = e.target as HTMLElement;
    if (t.closest?.('input,textarea,select')) return;
    const onButton = t.closest?.('button') !== null && t !== document.body;
    if (e.ctrlKey || e.metaKey) {
      if (e.code === 'KeyZ') { e.preventDefault(); if (cardOff() && !ask) act(e.shiftKey ? 'redo' : 'undo'); }
      else if (e.code === 'KeyY') { e.preventDefault(); if (cardOff() && !ask) act('redo'); }
      else if (e.code === 'KeyS' && ctx.desk) { e.preventDefault(); if (!ask && (!card || card === 'menu') && !e.repeat) { if (page !== 'saves' || !card) { act('menu'); page = 'saves'; } if (ctx.desk?.game() && ctx.desk.shelf.placeFor(ctx.desk.game()) !== null) saveNow(); draw(); } return; }
      return;
    }
    if (e.altKey) return;
    if (e.code === 'KeyM') { if (!e.repeat) { act('mute'); draw(); } return; } // also in front of a menu
    if (e.code === 'Escape' && line.busy) { line.cancel(); return; }
    if (e.code === 'Escape' && drag?.k === 'staff' && drag.moved) { drag.dead = true; carry.hideChip(); return; }
    if (ask || card) {
      if (e.code === 'Escape') { if (ask) act('no'); else if ((card === 'start' || card === 'menu') && page !== 'home') act('page:home'); else if (foldable()) act('resume'); draw(); }
      if (e.code === 'Tab') { e.preventDefault(); const b = [...(ask ? E.ask : E.card).querySelectorAll<HTMLElement>('button, ul[tabindex]')], n = b.length, i = b.indexOf(document.activeElement as HTMLElement); b[i < 0 ? (e.shiftKey ? n - 1 : 0) : (i + (e.shiftKey ? n - 1 : 1)) % n]?.focus(); }
      return;
    }
    if (e.repeat && e.code !== 'KeyR') return;
    const free = !plan && !hold && editRoom === null;
    switch (e.code) {
      case 'Escape': cancel(); break;
      case 'KeyR': if (hold) act('rotate'); else if (sel) act('turnitem'); break;
      case 'Enter': if (onButton) return; if (hold) drop(false); else if (plan) act(plan.step === 'items' ? 'finish' : plan.edit ? 'resized' : 'forth'); break;
      case 'Space': if (onButton) return; e.preventDefault(); act(`speed:${speed ? 0 : lastSpeed}`); break;
      case 'Digit1': act('speed:1'); break;
      case 'Digit2': act('speed:2'); break;
      case 'Digit3': act('speed:4'); break;
      case 'KeyL': act('evening'); break;
      case 'KeyV': act('prizes'); break;
      case 'KeyF': act('fun'); break;
      case 'KeyC': act('photo'); break;
      case 'KeyK': act('album'); break;
      case 'KeyB': if (free) act('tray:rooms'); break;
      case 'KeyN': if (free) act('tray:items'); break;
      case 'KeyP': if (free) act('tray:staff'); break;
      case 'KeyG': if (free) act('tray:land'); break;
      case 'KeyX': if (free) act('demolish'); break;
      case 'KeyO': act('menu'); break;
      case 'KeyH': act('book'); break;
      case 'KeyJ': if (toFind(st()).length) act('lab'); break;
      case 'Delete': if (sel?.k === 'item' || sel?.k === 'planItem') act('killitem'); break;
      default: return;
    }
    draw();
  };
  const onKeys = (e: KeyboardEvent): void => voice.during(() => onKey(e), e.repeat);
  addEventListener('keydown', onKeys); addEventListener('keyup', onKeys);
  followSwitches(() => { dirty = true; });
  const onBlur = (): void => { shift = false; };
  addEventListener('blur', onBlur);
  const onResize = (): void => { dirty = true; }; // a turned phone has room for other buttons
  addEventListener('resize', onResize);

  const onTap = (x: number, y: number): boolean => { const used = voice.during(() => tap(x, y)); if (dirty) draw(); return used; };
  const tap = (x: number, y: number): boolean => {
    if (ask || card) return true;
    if (dragged) return true;
    if (hold) {
      if (hold.touch && nearGhost(x, y) && hold.check?.ok) { drop(false); return true; }
      ptr = { x, y }; follow();
      if (!hold.touch) drop(shift);
      return true;
    }
    if (plan) {
      const p = plan, g = ctx.groundAt(x, y);
      if (p.step === 'size' && !p.rect && g) { // a simple tap gives the smallest room there
        const b = st().map.building, [w, d] = ROOMS[p.room].min;
        if (inRect(b, g.x, g.z)) voice.say('tap'), setRect({ x: clamp(Math.round((g.x - w / 2) / TILE) * TILE, b.x, b.x + b.w - w), z: clamp(Math.round((g.z - d / 2) / TILE) * TILE, b.z, b.z + b.d - d), w, d });
      } else if (p.step === 'door') {
        const free = slotAt(x, y);
        if (free >= 0) { voice.say('tap'); p.door = p.slots[free]; p.hotSlot = -1; showPlan(); dirty = true; } else { voice.say('nope'); toast('Πάτα πάνω σε έναν κίτρινο τοίχο', I.door); }
      } else if (p.step === 'items') { const i = planItemAt(x, y); select(i ? { k: 'planItem', item: i } : null); }
      return true;
    }
    if (demolish) {
      const s = hit(x, y, false);
      if (s?.k === 'item') { const i = itemOf(s.id); if (i) killItem(i); } else if (s?.k === 'room') { const r = roomOf(s.id); if (r) killRoom(r); }
      return true;
    }
    if (editRoom !== null) {
      const id = ctx.pickItem(x, y), i = id === null ? undefined : itemOf(id);
      select(i && i.roomId === editRoom ? { k: 'item', id: i.id } : null);
      return true;
    }
    if (sending && sel?.k === 'person') {
      const p = personOf(sel.id), id = ctx.pickRoom(x, y), r = id === null ? undefined : roomOf(id);
      if (p && r) { const c = canGo(p, r); if (c.ok) sendTo(p.id, r.id); else toast(whyNot(p, r, c), I.x, 'bad'); } else sending = false;
      dirty = true; return true;
    }
    const plot = plotAt(x, y);
    if (plot) { askGrow(plot); return true; }
    const s = hit(x, y, true), had = !!(sel || tray);
    tray = null; select(s); if (s?.k === 'person') voice.say(null, { weight: 2 }); // the main file pokes them, with the sound
    return !!s || had;
  };
  const hit = (x: number, y: number, people: boolean): Selection => {
    let id = people ? ctx.pickPerson(x, y) : null;
    if (id !== null) return { k: 'person', id };
    id = ctx.pickItem(x, y);
    if (id !== null) return { k: 'item', id };
    id = ctx.pickRoom(x, y);
    return id === null ? null : { k: 'room', id };
  };

  /** everything that follows the pointer, once per frame */
  const hoverFrame = (): void => {
    if (!ptr || down.size) return;
    if (hold) { if (!hold.touch) follow(); return; }
    if (!ptrFresh) return;
    ptrFresh = false;
    let cur = '';
    if (plan?.step === 'size') {
      const h = plan.rect ? handleAt(ptr.x, ptr.y) : -1, g = ctx.groundAt(ptr.x, ptr.y);
      bp.hotHandle(h);
      cur = h >= 0 ? 'grab' : !plan.rect ? 'crosshair' : g && inRect(plan.rect, g.x, g.z) ? 'move' : '';
    } else if (plan?.step === 'door') {
      const i = slotAt(ptr.x, ptr.y), d = plan.slots[i], shown = plan.slots.filter((v) => v.side !== plan!.door?.side || v.at !== plan!.door.at);
      plan.hotSlot = d ? shown.indexOf(d) : -1; showPlan(); cur = d ? 'pointer' : '';
    } else if (plan) cur = planItemAt(ptr.x, ptr.y) ? 'pointer' : '';
    else {
      over = editRoom !== null || sending ? null : hit(ptr.x, ptr.y, !demolish);
      if (editRoom !== null) { const id = ctx.pickItem(ptr.x, ptr.y); if (id !== null && itemOf(id)?.roomId === editRoom) over = { k: 'item', id }; }
      overPlot = plotAt(ptr.x, ptr.y);
      if (overPlot) over = null;
      cur = over || overPlot ? 'pointer' : '';
    }
    canvas.style.cursor = cur;
  };

  /** coloured frame on the floor under what is selected or about to be demolished */
  const showMark = (): void => {
    const s = demolish ? over : (sel ?? (editRoom !== null ? over : null));
    for (const p of plots) {
      const land = plotRect(p.side);
      p.pad.mesh.visible = !!land;
      if (land) { p.pad.set(land.x + 0.3, land.z + 0.3, land.w - 0.6, land.d - 0.6); p.pad.color(overPlot === p.side ? P.orange : P.yellow, overPlot === p.side ? 0.6 : 0.35); }
    }
    let r: Rect | null = null, room = false;
    if (s?.k === 'item' || s?.k === 'planItem') { const i: NewItem | undefined = s.k === 'planItem' ? s.item : itemOf(s.id); if (i) { const [w, d] = footprint(i.type, i.rot); r = { x: i.x, z: i.z, w, d }; } }
    else if (s?.k === 'room') { r = roomOf(s.id)?.rect ?? null; room = true; }
    else if (editRoom !== null) { r = roomOf(editRoom)?.rect ?? null; room = true; }
    mark.mesh.visible = !!r;
    if (r) { const e = room ? 0.2 : 0; mark.set(r.x + e, r.z + e, r.w - e * 2, r.d - e * 2); mark.color(demolish ? P.red : P.yellow, demolish ? 0.4 : room ? 0.1 : 0.35); }
  };

  const head = new THREE.Vector3();
  const floaters = (): void => {
    // reason bubble above the ghost
    let text = '', s: { x: number; y: number } | null = null;
    if (hold?.set && hold.check && !hold.check.ok) {
      const [w, d] = footprint(hold.type, hold.rot);
      text = reason(hold.check, { item: hold.type }); s = screen(hold.x + w / 2, models.height(hold.type) + 0.35, hold.z + d / 2);
    }
    E.bubble.hidden = !s;
    if (s) { if (E.bubble.textContent !== text) E.bubble.textContent = text; float(E.bubble, s, 120); }
    // size of the planned room
    let html = ''; s = null;
    if (plan?.step === 'size' && plan.rect) {
      const r = plan.rect, bad = plan.rectCheck && !plan.rectCheck.ok;
      html = `<b>${tiles(r)}</b>${bad ? `<span>${reason(plan.rectCheck, { room: plan.room })}</span>` : ''}`;
      s = screen(r.x + r.w / 2, 0.1, r.z + r.d / 2);
      if (s && bad) for (const [x, z] of [[r.x, r.z], [r.x + r.w, r.z], [r.x, r.z + r.d], [r.x + r.w, r.z + r.d]]) { const c = screen(x, 1.6, z); if (c) s.y = Math.min(s.y, c.y - 44); } // a long message must not hide a small room
      E.label.classList.toggle('bad', !!bad);
    }
    E.label.hidden = !s;
    if (s) { put(E.label, html); float(E.label, s, 60); }
  };
  const float = (e: HTMLElement, s: { x: number; y: number }, top: number): void => {
    const half = e.offsetWidth / 2 + 8;
    e.style.transform = `translate(${Math.round(clamp(s.x, half, innerWidth - half))}px,${Math.round(Math.max(s.y, top))}px)`;
  };

  if (card !== 'start') praise(hospitalFinds(st(), null, memory)); // what an older game has done already
  void (async () => {
    try { await renderThumbs(models, import.meta.env.BASE_URL + 'models/', loadBodies(import.meta.env.BASE_URL + 'models/'), (k, url) => { thumbs.set(k, url); dirty = true; }, () => !dead); }
    catch (e) { console.warn('[build] no pictures for the cards', e); }
  })();
  draw();

  return {
    get active() { return !!(plan || hold || demolish || editRoom !== null || sending || (drag?.k === 'staff' && drag.moved)); },
    update(t, dt) {
      if (drag) applyDrag(); else hoverFrame();
      carryFrame(dt);
      if (st().layoutRev !== rev) {
        rev = st().layoutRev; dirty = true;
        if (hold?.src.k === 'item' && !itemOf(hold.src.id)) endHold();
        if (hold && hold.set && !down.size) { const [w, d] = footprint(hold.type, hold.rot); if (hold.touch) aim(hold.x + w / 2, hold.z + d / 2); }
      }
      clock += dt;
      if (st().level?.round && card !== 'start') { const v = points(st()); if (v !== given) { given = v; tellPrizes(collect('hospital', st().seed, v), 'hospital', toast); } }
      if (clock > 0.3) { // slow facts: people walk into the way, queues change
        clock = 0; dirty = true;
        if (hold?.set && !drag) { const c = checkHold(hold, hold.x, hold.z, hold.rot); if (c.ok !== hold.check?.ok) { hold.check = c; showHold(); } }
        if (plan?.step === 'items' && !hold) recheck();
        const held = drag?.k === 'staff' ? personOf(drag.pid) : sending && sel?.k === 'person' ? personOf(sel.id) : undefined;
        good = held ? st().rooms.filter((r) => canGo(held, r).ok) : [];
        if (!card && !plan && !hold) news.look();
      }
      ledger.watch(st());
      if (following !== null) { if (ctx.headOf(following, head)) ctx.focus(head.x, head.z); else following = null; }
      for (const o of planGroup.children) if (o.userData.pop < 1) {
        const k = (o.userData.pop = Math.min(1, o.userData.pop + dt * 4)) - 1; o.scale.setScalar(Math.max(0.01, 1 + 2.7 * k * k * k + 1.7 * k * k));
      }
      ghostGroup.position.y = hold ? 0.03 + (calm ? 0 : Math.sin(t * 5) * 0.025 + 0.03) : 0;
      showMark(); bp.update(t, dt); floaters();
      if (dirty) draw();
    },
    onTap,
    onHover(x, y, isMouse) { if (!isMouse) return; touch = false; if (hold) hold.touch = false; ptr = { x, y }; ptrFresh = true; },
    onEvent(e) {
      dirty = true;
      if (e.type === 'paid' || e.type === 'help' || e.type === 'wages') ledger.event(e.type, e.amount, st().tick);
      if (e.type === 'round' || (e.type === 'power' && e.amount)) ledger.event('help', e.amount, st().tick);
      if (card === 'start') return; // only a backdrop
      if (e.type !== 'paid' && e.type !== 'arrived') praise(hospitalFinds(st(), e, memory));
      if (e.type === 'round' || e.type === 'levelLost') noteScore(st());
      if (e.type === 'levelWon' || e.type === 'levelLost') { reset(); money = false; card = e.type === 'levelWon' ? 'won' : 'lost'; if (card === 'won' && st().level) { keepStars(st().level!.id, Math.max(1, st().level!.stars ?? 1)); pick = nextLevel(); } paper = card === 'won' && !calm ? confetti() : ''; if (card === 'won') voice.won(Math.max(1, st().level?.stars ?? 1)); else audio().play('lose'); draw(); return; }
      if (e.type === 'paid') coinAt(e.personId, `+${euro(e.amount)}`);
      news.event(e);
      const bump = e.type === 'paid' ? '.bt-purse' : e.type === 'cured' || e.type === 'leftAngry' ? `[data-s="${e.type}"]` : '';
      if (bump) { drawTop(); const s = E.stats.querySelector(bump); s?.classList.add('bump'); setTimeout(() => s?.classList.remove('bump'), 500); }
    },
    dispose() {
      dead = true;
      if (hold?.src.k === 'item' || plan?.edit) ctx.hide(null);
      ctx.setCameraDragEnabled(true);
      canvas.removeEventListener('pointerdown', onDown, { capture: true });
      canvas.removeEventListener('pointermove', onMove, { capture: true });
      canvas.removeEventListener('pointerup', onUp, { capture: true });
      canvas.removeEventListener('pointercancel', onUp, { capture: true });
      canvas.removeEventListener('pointerleave', onLeave);
      removeEventListener('keydown', onKeys); removeEventListener('keyup', onKeys); removeEventListener('blur', onBlur); removeEventListener('resize', onResize);
      canvas.style.cursor = '';
      line.dispose(); carry.dispose();
      foot.mesh.geometry.dispose(); mark.mesh.geometry.dispose(); (foot.mesh.material as THREE.Material).dispose(); (mark.mesh.material as THREE.Material).dispose();
      bp.dispose(); models.dispose(); ui.remove();
    },
  };
}
