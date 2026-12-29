/** Putting the game on a phone, a tablet or a computer like an app, and playing without the internet (src/sw.js). */
interface Ask extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let ask: Ask | null = null, redraw: () => void = () => { /* nothing drawn yet */ };
const inside = (): boolean => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** Safari on a phone never asks: it has to be told how */
const apple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e as Ask; redraw(); });
addEventListener('appinstalled', () => { ask = null; redraw(); });

export const canInstall = (): boolean => !inside() && (!!ask || apple());
export async function install(): Promise<'asked' | 'ios'> {
  if (!ask) return 'ios';
  const a = ask; ask = null; await a.prompt(); await a.userChoice; redraw(); return 'asked';
}
/** `then` = the buttons have to be drawn again */
export function offline(then: () => void): void { redraw = then; }
