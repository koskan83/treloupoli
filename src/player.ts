/**
 * Who plays and how often. The name never leaves the device; the counter on the internet only gets an anonymous "one more".
 * One play = one game (or level) whose time started running. Reloading the page or a pause does not count it again.
 */
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export type GameId = 'hospital' | 'park';
const NAME = 'themehospital.player.v1', MINE = 'themehospital.plays.v1', NOW = 'themehospital.play.';
export const NAME_MAX = 16;
/** Free public counter without accounts: /hit adds one, /get reads. Only the published game counts, never a test on this computer. */
const COUNTER = 'https://abacus.jasoncameron.dev', SPACE = 'treloupoli', HOME = 'koskan83.github.io';
const isLive = (): boolean => typeof location !== 'undefined' && location.hostname === HOME;
const local = (): Store | null => { try { return localStorage; } catch { return null; } };
const session = (): Store | null => { try { return sessionStorage; } catch { return null; } };

export const cleanName = (v: string): string => [...v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()].slice(0, NAME_MAX).join('').trim();
/** null = never asked; '' = plays without a name (or the storage is blocked, then asking every time would only annoy) */
export function readName(store = local()): string | null { try { if (!store) return ''; const v = store.getItem(NAME); return v === null ? null : cleanName(v); } catch { return ''; } }
export function keepName(v: string, store = local()): void { try { store?.setItem(NAME, cleanName(v)); } catch { /* full or blocked */ } }

type Plays = Record<GameId, number>;
function readMine(store: Store | null): Plays {
  const n = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);
  try { const d = JSON.parse(store?.getItem(MINE) ?? 'null') as Partial<Plays> | null; return { hospital: n(d?.hospital), park: n(d?.park) }; } catch { return { hospital: 0, park: 0 }; }
}
/** plays on this device */
export const myPlays = (store = local()): number => { const m = readMine(store); return m.hospital + m.park; };

const quiet: RequestInit = { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' };
/** Time runs in this game. `game` is the same for one game however often it is called. */
export function played(id: GameId, game: string, o: { store?: Store | null; tab?: Store | null; live?: boolean; get?: typeof fetch } = {}): void {
  const { store = local(), tab = session(), live = isLive(), get = fetch } = o;
  try { if (!tab || tab.getItem(NOW + id) === game) return; tab.setItem(NOW + id, game); } catch { return; } // cannot remember it: better not counted than counted at every pause
  const mine = readMine(store); mine[id]++;
  try { store?.setItem(MINE, JSON.stringify(mine)); } catch { /* full or blocked */ }
  if (live) get(`${COUNTER}/hit/${SPACE}/${id}`, { ...quiet, keepalive: true }).catch(() => { /* offline: the game goes on */ });
}
/** plays of everybody, null = not known now */
export async function allPlays(live = isLive(), get: typeof fetch = fetch): Promise<number | null> {
  if (!live) return null;
  const one = async (id: GameId): Promise<number> => {
    const r = await get(`${COUNTER}/get/${SPACE}/${id}`, { ...quiet, signal: AbortSignal.timeout(6000) });
    if (r.status === 404) return 0; // nobody has played it yet
    const v = r.ok ? ((await r.json()) as { value?: unknown }).value : null;
    if (!Number.isSafeInteger(v)) throw new Error('no count');
    return v as number;
  };
  try { const [a, b] = await Promise.all([one('hospital'), one('park')]); return a + b; } catch { return null; }
}
