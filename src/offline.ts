/** Lets the browser keep the game, so that it opens without the internet (src/sw.js). Only in the built game: while developing, old files would get in the way. */
const app = (): boolean => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const all = (): void => { void navigator.serviceWorker.ready.then((r) => r.active?.postMessage('all')); };
  addEventListener('load', () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then(() => { if (app()) all(); }).catch((e: unknown) => console.warn('[offline]', e)); });
  addEventListener('appinstalled', all);
}
