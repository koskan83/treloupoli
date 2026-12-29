/** A coaster as a short text that can be told to a friend: TR-XXXX-XXXX. Case, spaces, Greek letters that look Latin, and O for 0 do not matter; a slip of the finger is noticed. Pure. */
import { MAX_PIECES, isPiece } from './coaster.ts';

const KINDS = 'slrLRuUcdDoO', ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', GREEK: Record<string, string> = { Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X' };
const check = (t: string): string => { let h = 7; for (const c of t) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return ABC[h % 32] + ABC[(h >>> 11) % 32]; };
export function trackCode(track: string): string {
  let n = 1n; for (const c of track) n = n * 12n + BigInt(KINDS.indexOf(c)); // the leading 1 keeps straight pieces at the start
  let t = ''; for (; n > 0n; n /= 32n) t = ABC[Number(n % 32n)] + t;
  return `TR-${(check(t) + t).match(/.{1,4}/g)!.join('-')}`;
}
/** null = not such a code */
export function readTrackCode(text: string): string | null {
  if (text.length > 400) return null;
  const all = [...text.normalize('NFD').toUpperCase()].map((c) => GREEK[c] ?? c).join('').replace(/[^A-Z0-9]/g, ''); if (!all.startsWith('TR')) return null;
  const t = all.slice(2).replace(/O/g, '0').replace(/[IL]/g, '1'); if (t.length < 3 || [...t].some((c) => !ABC.includes(c)) || check(t.slice(2)) !== t.slice(0, 2)) return null;
  let n = 0n; for (const c of t.slice(2)) n = n * 32n + BigInt(ABC.indexOf(c));
  let track = ''; for (; n > 1n; n /= 12n) { track = KINDS[Number(n % 12n)] + track; if (track.length > MAX_PIECES) return null; }
  return n === 1n && track && [...track].every(isPiece) ? track : null;
}
