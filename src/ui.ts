import './ui.css';

const ICON = {
  sun: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="14" cy="14" r="5" fill="#FFD25E" stroke="#FF9F45"/><path stroke="#FF9F45" d="M14 3v2M14 23v2M3 14h2M23 14h2M6.2 6.2l1.4 1.4M20.4 20.4l1.4 1.4M6.2 21.8l1.4-1.4M20.4 7.6l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 28 28"><path d="M22.5 17.6A9.6 9.6 0 0 1 10.4 5.5a9.6 9.6 0 1 0 12.1 12.1z" fill="#8566C9"/><circle cx="20" cy="7.5" r="1.7" fill="#8566C9"/></svg>',
  pause: '<svg viewBox="0 0 28 28" fill="currentColor"><rect x="6" y="5" width="6" height="18" rx="3"/><rect x="16" y="5" width="6" height="18" rx="3"/></svg>',
  play: '<svg viewBox="0 0 28 28" fill="currentColor"><path d="M8 6.8c0-1.8 1.9-2.9 3.5-2l11 6.6c1.5.9 1.5 3.1 0 4l-11 6.700c-1.600.900-3.500-.200-3.500-2z"/></svg>',
};
const LOGO = '<svg viewBox="0 0 42 42" aria-hidden="true"><rect width="42" height="42" rx="21" fill="#2FA7A0"/><circle cx="21" cy="21" r="14" fill="#FFD25E"/><circle cx="16" cy="19" r="2.100" fill="#34507A"/><circle cx="26" cy="19" r="2.100" fill="#34507A"/><path d="M14.500 24.500c2.500 5.500 10.500 5.500 13 0z" fill="#E5484D"/><g transform="rotate(24 27 11)"><rect x="20" y="8" width="14" height="6.500" rx="3.200" fill="#FFD9B8"/><rect x="25" y="9.300" width="4" height="4" rx="1" fill="#FBFBF7"/></g></svg>';

export interface Ui { ready(): void; hideHint(): void }

export function buildUi(on: { evening(v: boolean): void; pause(v: boolean): void }, start: { evening: boolean; still: boolean }): Ui {
  const ui = document.getElementById('ui')!;
  ui.innerHTML = `
    <header class="title">${LOGO}<h1>Νοσοκομείο Τρελούπολης</h1></header>
    <div class="buttons"><button id="b-light" type="button"></button><button id="b-pause" type="button"></button></div>
    <p class="hint" style="margin:0"><span class="mouse"><b>Σύρε</b> για μετακίνηση, <b>ροδέλα</b> για ζουμ, <b>δεξί κλικ</b> ή <b>Q / E</b> για περιστροφή. <b>Πάτα</b> κάποιον να χαρεί!</span><span class="touch"><b>Σύρε</b> για μετακίνηση, με <b>δύο δάχτυλα</b> ζουμ και περιστροφή. <b>Πάτα</b> κάποιον να χαρεί!</span></p>`;
  const load = document.createElement('div');
  load.id = 'load'; load.innerHTML = '<i></i>'; load.setAttribute('aria-label', 'Φορτώνει');
  document.body.append(load);
  const light = ui.querySelector<HTMLButtonElement>('#b-light')!, pause = ui.querySelector<HTMLButtonElement>('#b-pause')!;
  const hint = ui.querySelector<HTMLElement>('.hint')!;
  let evening = start.evening, paused = false;
  const draw = (): void => {
    light.innerHTML = evening ? ICON.sun : ICON.moon;
    light.ariaLabel = light.title = evening ? 'Μέρα' : 'Βράδυ';
    pause.innerHTML = paused ? ICON.play : ICON.pause;
    pause.ariaLabel = pause.title = paused ? 'Συνέχεια' : 'Παύση';
    pause.setAttribute('aria-pressed', String(paused));
  };
  light.onclick = () => { evening = !evening; draw(); on.evening(evening); };
  pause.onclick = () => { paused = !paused; draw(); on.pause(paused); };
  addEventListener('keydown', (e) => { if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); pause.click(); } });
  draw();
  return {
    ready() { load.style.opacity = '0'; setTimeout(() => load.remove(), start.still ? 0 : 650); },
    hideHint() { hint.classList.add('gone'); },
  };
}
