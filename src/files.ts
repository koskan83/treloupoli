/**
 * Games as files, so that they can go to another device or be kept safe. Two kinds: one game (opened in its own saves page) and
 * everything on this device (kept and brought back in the main menu). A file may come from anywhere: nothing in it is trusted.
 */
export type GameKind = 'hospital' | 'park';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
const FORMAT = 'treloupoli', PRE = 'themehospital.';
/** larger than any real file: every saved place full */ export const FILE_MAX = 12_000_000;
export interface GameFile { of: GameKind; title: string; note: string; json: string }
/** belongs to this device or this page only, never to a file */
const STAYS = /\.(owner|broken|go)$|^themehospital\.(counted|seesall|sound)\./;
const travels = (key: string): boolean => /^themehospital\.[a-z0-9.]{1,60}$/.test(key) && !STAYS.test(key);

export const packGame = (g: GameFile): string => JSON.stringify({ format: FORMAT, version: 1, kind: 'game', of: g.of, title: g.title, note: g.note, json: g.json });
const open = (text: string): Record<string, unknown> | null => {
  if (text.length > FILE_MAX) return null;
  try { const d: unknown = JSON.parse(text); return d && typeof d === 'object' && (d as { format?: unknown }).format === FORMAT && (d as { version?: unknown }).version === 1 ? d as Record<string, unknown> : null; } catch { return null; }
};
/** null = not a file of one game. Whether the game itself is sound says its own engine */
export function readGame(text: string): GameFile | null {
  const d = open(text); if (!d || d.kind !== 'game' || (d.of !== 'hospital' && d.of !== 'park') || typeof d.json !== 'string') return null;
  const s = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 80) : '');
  return { of: d.of, title: s(d.title), note: s(d.note), json: d.json };
}
const keys = (store: Store): string[] => { const out: string[] = []; for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(PRE) && travels(k)) out.push(k); } return out.sort(); };
/** Everything the two games keep on this device. */
export function packAll(store: Store = localStorage): string {
  const data: Record<string, string> = {}; for (const k of keys(store)) data[k] = store.getItem(k) ?? '';
  return JSON.stringify({ format: FORMAT, version: 1, kind: 'all', data });
}
/** null = not a file with everything */
export function readAll(text: string): Record<string, string> | null {
  const d = open(text); if (!d || d.kind !== 'all' || !d.data || typeof d.data !== 'object' || Array.isArray(d.data)) return null;
  const list = Object.entries(d.data).filter((e): e is [string, string] => travels(e[0]) && typeof e[1] === 'string');
  return list.length ? Object.fromEntries(list) : null;
}
/** Everything as in the file, nothing of before stays beside it. false = no room: then all is as it was. */
export function putAll(data: Record<string, string>, store: Store = localStorage): boolean {
  const old = new Map(keys(store).map((k) => [k, store.getItem(k) ?? '']));
  try {
    for (const k of old.keys()) store.removeItem(k);
    for (const [k, v] of Object.entries(data)) store.setItem(k, v);
    for (const k of ['themehospital.save.v1.owner', 'themehospital.park.v1.owner']) store.removeItem(k); // a game still open in another tab must not write over it
    return true;
  } catch {
    try { for (const k of keys(store)) store.removeItem(k); for (const [k, v] of old) store.setItem(k, v); } catch { /* it did fit before */ }
    return false;
  }
}

/** "treloupoli-parko-2027-01-31.json" */
export const fileName = (what: string, now = new Date()): string => `treloupoli-${what}-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export function download(name: string, content: Blob): void {
  const a = document.createElement('a'), url = URL.createObjectURL(content); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export const downloadText = (name: string, text: string): void => download(`${name}.json`, new Blob([text], { type: 'application/json' }));
/** Asks for a file; only from a press. Nothing happens when the player changes their mind; '' = it cannot be read. */
export function askFile(then: (text: string) => void): void {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.style.display = 'none';
  i.addEventListener('change', () => { const f = i.files?.[0]; i.remove(); if (!f) return; if (f.size > FILE_MAX * 2) { then(''); return; } f.text().then(then, () => then('')); });
  i.addEventListener('cancel', () => i.remove());
  document.body.append(i); i.click();
}
