/** What phones and tablets need to stay smooth and cool; shared by the hospital and the park. */
import type { Pipeline, Quality } from './pipeline';

/** played with a finger */
export const TOUCH = matchMedia('(pointer:coarse)').matches;
/** and small enough to be a phone, however it is held */
export const PHONE = TOUCH && Math.min(screen.width, screen.height) < 600;
/** phones draw a smaller shadow map with fewer samples; on a screen that size nobody sees the difference */
export const SHADOW = PHONE ? { size: 1024, taps: 8 } : { size: 2048, taps: 12 };

const KEY = 'trelopoli.quality', SHARPNESS = [1, 0.85, 0.7];

/** Integrated and phone GPUs start one step lower; the governor can still move them down. */
async function isSmallGpu(): Promise<boolean> {
  try { const info = (await navigator.gpu?.requestAdapter())?.info; return !info || /intel|qualcomm|arm|img/i.test(info.vendor); } catch { return true; }
}
/** Every new game reloads the page: what this device could not manage a moment ago is not tried again. */
export async function startQuality(): Promise<Quality> {
  try { const v = sessionStorage.getItem(KEY); if (v === 'medium' || v === 'low') return v; } catch { /* blocked */ }
  return TOUCH || (await isSmallGpu()) ? 'medium' : 'high';
}

/** A 120 Hz phone would draw everything twice as often as needed and run hot: true = leave this frame out. */
export const tooSoon = (since: number): boolean => TOUCH && since < 10;

/** Call once a second with the frames per second. Steps down only after a steady stretch of slowness, never because the tab was in the background. */
export function buildGovernor(pipe: Pipeline): (fps: number) => void {
  const patience = TOUCH ? 2 : 4;
  let warm = 0, slow = 0, sharp = 0;
  return (fps) => {
    if (document.hidden || !document.hasFocus()) { slow = 0; return; }
    if (++warm <= patience) return;
    // below 'low' only the sharpness is left to give; iPhones that save power are held at 30 fps, which is no reason to blur them
    const low = pipe.quality === 'low';
    slow = fps < (low ? 27 : 42) ? slow + 1 : 0;
    if (slow < patience || (low && sharp === SHARPNESS.length - 1)) return;
    slow = warm = 0;
    if (low) { pipe.setSharpness(SHARPNESS[++sharp]); return; }
    pipe.setQuality(pipe.quality === 'high' ? 'medium' : 'low');
    try { sessionStorage.setItem(KEY, pipe.quality); } catch { /* blocked */ }
  };
}
