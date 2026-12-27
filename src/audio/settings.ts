/** The two switches, shared by both games and the main menu. */
const KEY = 'themehospital.sound.v1';
export interface Wanted { sound: boolean; music: boolean }
let kept: Wanted = { sound: true, music: true };
export function readWanted(): Wanted {
  try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Wanted> | null; if (d && typeof d === 'object') kept = { sound: d.sound !== false, music: d.music !== false }; } catch { /* blocked: what was chosen stays until the page is left */ }
  return { ...kept };
}
export function keepWanted(w: Wanted): void { kept = { ...w }; try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* blocked */ } }
