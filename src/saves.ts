/**
 * Saved games of one of the two games, in the browser's own storage. Shared by hospital, park and the main menu.
 * `key` itself is the game that goes on by itself; beside it there are six places for the player and one, AUTO, that keeps
 * the game that was left for another one. Every place has its game under `key.slot.N` and what the menu shows of it in `key.slots`.
 */
import { packGame, readGame } from './files.ts';

export const HOSPITAL = 'themehospital.save.v1', PARK = 'themehospital.park.v1';
/** set just before a game reloads the page or the main menu opens it, so that it starts at once instead of in its menu */
export const goKey = (key: string): string => (key === PARK ? 'themehospital.park.go' : 'themehospital.go');
export const AUTO = 0, PLACES = 6;
export interface Label { /** the same for every save of one game */ game: string; title: string; note: string; /** small picture, a data address; '' = none */ pic: string }
export interface Slot extends Label { n: number; /** ms since 1970 */ when: number }
export interface Shelf {
  /** the filled places, AUTO included */ list(): Slot[];
  /** false = no room left in the storage, or no storage */ put(n: number, json: string, label: Label): boolean;
  get(n: number): string | null;
  remove(n: number): void;
  /** where the player's next save goes: this game's own place, else the first empty one, else null */ placeFor(game: string): number | null;
}

const picture = (v: unknown): string => (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '');
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
export function buildShelf(key: string, store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null = open()): Shelf {
  const INDEX = `${key}.slots`, at = (n: number): string => `${key}.slot.${n}`;
  const read = (): Slot[] => {
    try {
      const d: unknown = JSON.parse(store?.getItem(INDEX) ?? '[]'); if (!Array.isArray(d)) return [];
      return (d as Partial<Slot>[]).filter((s): s is Slot => !!s && Number.isInteger(s.n) && s.n! >= 0 && s.n! <= PLACES && Number.isFinite(s.when) && store!.getItem(at(s.n!)) !== null)
        .map((s) => ({ n: s.n, when: s.when, game: text(s.game, 80), title: text(s.title, 80), note: text(s.note, 80), pic: picture(s.pic) }))
        .filter((s, i, all) => all.findIndex((o) => o.n === s.n) === i).sort((a, b) => a.n - b.n);
    } catch { return []; }
  };
  const shelf: Shelf = {
    list: read,
    put(n, json, label) {
      if (!store) return false;
      const rest = read().filter((s) => s.n !== n), slot: Slot = { n, when: Date.now(), game: label.game, title: label.title, note: label.note, pic: label.pic };
      let old: string | null = null;
      try {
        old = store.getItem(at(n));
        store.setItem(at(n), json); store.setItem(INDEX, JSON.stringify([...rest, slot]));
        return true;
      } catch { // full: what was there before stays
        try { if (old === null) store.removeItem(at(n)); else store.setItem(at(n), old); } catch { /* nothing more to do */ }
        return false;
      }
    },
    get(n) { try { return store?.getItem(at(n)) ?? null; } catch { return null; } },
    remove(n) { try { const rest = read().filter((s) => s.n !== n); store?.setItem(INDEX, JSON.stringify(rest)); store?.removeItem(at(n)); } catch { /* blocked */ } },
    placeFor(game) {
      const all = read().filter((s) => s.n !== AUTO), own = all.find((s) => s.game === game); if (own) return own.n;
      for (let n = 1; n <= PLACES; n++) if (!all.some((s) => s.n === n)) return n;
      return null;
    },
  };
  return shelf;
}
function open(): Storage | null { try { return localStorage; } catch { return null; } }

/** The whole canvas, on one of its own; the same moment counts as below. A picture from a small screen is made at least 1280 long. */
export function copyOf(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas'), k = Math.max(1, 1280 / Math.max(canvas.width, canvas.height)), g = c.getContext('2d')!; c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k); // the size first: it clears the settings
  g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height); return c;
}
/** Small picture of the canvas. Only right after it was drawn, in the same task: later a WebGPU canvas is empty. */
export function snapshot(canvas: HTMLCanvasElement, w = 288, h = 180): string {
  try {
    const c = document.createElement('canvas'), k = Math.max(w / canvas.width, h / canvas.height), dw = canvas.width * k, dh = canvas.height * k; c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(canvas, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const url = c.toDataURL('image/jpeg', 0.72); return url.startsWith('data:image/jpeg') ? url : '';
  } catch { return ''; }
}
/** "σήμερα 14:05", "χθες 9:30", "3 Ιαν" */
export function whenText(ms: number, now = Date.now()): string {
  const d = new Date(ms), n = new Date(now), day = (v: Date): number => Math.round(new Date(v.getFullYear(), v.getMonth(), v.getDate()).getTime() / 864e5), ago = day(n) - day(d), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return ago === 0 ? `σήμερα ${clock}` : ago === 1 ? `χθες ${clock}` : `${d.getDate()} ${['Ιαν', 'Φεβ', 'Μαρ', 'Απρ', 'Μαΐ', 'Ιουν', 'Ιουλ', 'Αυγ', 'Σεπ', 'Οκτ', 'Νοε', 'Δεκ'][d.getMonth()]}${d.getFullYear() === n.getFullYear() ? '' : ` ${d.getFullYear()}`}`;
}

/** What the menus of a game can do with its saves. */
export interface SaveDesk {
  /** the next picture that is drawn, whole, on a canvas of its own */ photo(then: (c: HTMLCanvasElement) => void): void;
  shelf: Shelf;
  /** the running game, or '' behind the start menu */ game(): string;
  /** saves the running game with a picture, then says how it went */ save(done: (ok: boolean) => void): void;
  /** opens a saved game; the page loads anew. false = it cannot be read */ load(n: number): boolean;
  /** the running game will be kept when another one starts */ keeps(): boolean;
  /** the running game as the text of a file */ pack(): string;
  /** opens a game from a file; the page loads anew. other = it belongs to the other game */ unpack(text: string): 'ok' | 'bad' | 'other';
}
/** what the main menu shows of the game that goes on by itself */
export function readLast(key: string): Label | null {
  try { const d = JSON.parse(localStorage.getItem(`${key}.meta`) ?? 'null') as Partial<Label> | null; return d && { game: '', title: text(d.title, 80), note: text(d.note, 80), pic: picture(d.pic) }; } catch { return null; }
}
const writeLast = (key: string, l: Label | null): void => { try { if (l) localStorage.setItem(`${key}.meta`, JSON.stringify(l)); else localStorage.removeItem(`${key}.meta`); } catch { /* full or blocked: only the picture is missing */ } };
interface Desk { key: string; /** nothing to save: only a backdrop, or a speed test */ idle: boolean; /** seed and level */ game: string; json(): string; label(): Omit<Label, 'game' | 'pic'>; /** throws when it is broken */ check(json: string): void; /** worth keeping when the player starts something else */ worth(): boolean; /** writes the game that goes on by itself */ write(json: string): void; canvas: HTMLCanvasElement; reload(): void }
export interface FullDesk extends SaveDesk { /** call right after every frame; own = not from inside a ride, so good for the saved games */ drawn(own?: boolean): void; /** the running game goes to the AUTO place, before another one takes over */ setAside(): void; /** after every save that happens by itself */ noted(): void }
export function buildDesk(o: Desk, shelf = buildShelf(o.key)): FullDesk {
  let waiting: ((pic: string) => void) | null = null, last = '', stale = true, shot: ((c: HTMLCanvasElement) => void) | null = null;
  const put = (n: number, pic: string): boolean => shelf.put(n, o.json(), { ...o.label(), game: o.game, pic });
  const setAside = (): void => { if (!o.idle && o.worth()) put(AUTO, last); writeLast(o.key, null); };
  return {
    shelf, setAside, photo: (then) => { shot = then; },
    game: () => (o.idle ? '' : o.game),
    keeps: () => !o.idle && o.worth(),
    noted() { if (!o.idle) { writeLast(o.key, { ...o.label(), game: '', pic: last }); stale = true; } },
    save(done) {
      const n = o.idle ? null : shelf.placeFor(o.game); if (n === null) { done(false); return; }
      const go = (pic: string): void => { waiting = null; done(put(n, pic)); };
      waiting = go;
      setTimeout(() => { if (waiting === go) go(last); }, 600); // a hidden window draws nothing
    },
    load(n) {
      const json = shelf.get(n); if (!json) return false;
      try { o.check(json); } catch (e) { console.warn('[save]', e); return false; }
      const slot = shelf.list().find((s) => s.n === n);
      setAside();
      try { o.write(json); if (slot) writeLast(o.key, slot); } catch (e) { console.warn('[save]', e); return false; }
      o.reload(); return true;
    },
    pack: () => packGame({ of: o.key === PARK ? 'park' : 'hospital', ...o.label(), json: o.json() }),
    unpack(text) {
      const g = readGame(text); if (!g) return 'bad';
      if ((g.of === 'park') !== (o.key === PARK)) return 'other';
      try { o.check(g.json); } catch (e) { console.warn('[file]', e); return 'bad'; }
      setAside();
      try { o.write(g.json); writeLast(o.key, { game: '', title: g.title, note: g.note, pic: '' }); } catch (e) { console.warn('[file]', e); return 'bad'; }
      o.reload(); return 'ok';
    },
    drawn(own = true) { if (shot) { const then = shot; shot = null; then(copyOf(o.canvas)); } if (!own) return; if (waiting) waiting((last = snapshot(o.canvas))); else if (stale && !o.idle) { stale = false; last = snapshot(o.canvas); } },
  };
}
