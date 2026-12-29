/**
 * The photo camera of both games: everything else on the screen makes way, a funny frame lies over the picture, and one press keeps it.
 * The same code draws the frame over the living game and into the file, so what is seen is what comes out.
 */
import type { SfxName } from '../audio/types';
import { download } from '../files';
import { btn } from '../park/ui/dom';
import { I } from './icons';
import './photo.css';

export type Frame = 'card' | 'balloons' | 'ducks' | 'stars' | 'none';
const FRAMES: [Frame, string, string][] = [['card', 'Κάρτα', '#FFF4E0'], ['balloons', 'Μπαλόνια', '#FF7F6B'], ['ducks', 'Παπάκια', '#FFD25E'], ['stars', 'Αστέρια', '#8566C9'], ['none', 'Χωρίς', '#cfd8e8']];
type G = CanvasRenderingContext2D;

function star(g: G, x: number, y: number, r: number, turn: number, fill: string): void {
  g.beginPath(); for (let i = 0; i < 10; i++) { const a = turn + (i * Math.PI) / 5, q = i % 2 ? r * 0.48 : r; g[i ? 'lineTo' : 'moveTo'](x + Math.sin(a) * q, y - Math.cos(a) * q); } g.closePath();
  g.lineJoin = 'round'; g.lineWidth = r * 0.28; g.strokeStyle = g.fillStyle = fill; g.stroke(); g.fill();
}
function balloon(g: G, x: number, y: number, r: number, fill: string, tx: number, ty: number): void {
  g.strokeStyle = 'rgba(251,251,247,.9)'; g.lineWidth = r * 0.07; g.beginPath(); g.moveTo(x, y + r); g.quadraticCurveTo(x + r * 0.4, (y + ty) / 2, tx, ty); g.stroke();
  g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, r * 0.86, r, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(x, y + r * 0.9); g.lineTo(x - r * 0.16, y + r * 1.18); g.lineTo(x + r * 0.16, y + r * 1.18); g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(x - r * 0.34, y - r * 0.42, r * 0.15, r * 0.25, 0.5, 0, 7); g.fill();
}
function duck(g: G, x: number, y: number, r: number): void {
  g.fillStyle = '#FFD25E'; g.beginPath(); g.ellipse(x, y, r, r * 0.72, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - r * 0.7, y - r * 0.2); g.quadraticCurveTo(x - r * 1.3, y - r * 0.5, x - r * 1.22, y - r * 0.75); g.quadraticCurveTo(x - r * 0.7, y - r * 0.8, x - r * 0.3, y - r * 0.4); g.fill();
  g.beginPath(); g.arc(x + r * 0.55, y - r * 0.85, r * 0.56, 0, 7); g.fill(); g.fillStyle = '#FF9F45'; g.beginPath(); g.ellipse(x + r * 1.17, y - r * 0.76, r * 0.28, r * 0.15, 0, 0, 7); g.fill();
  g.fillStyle = '#34507A'; g.beginPath(); g.arc(x + r * 0.7, y - r * 0.98, r * 0.09, 0, 7); g.fill(); g.fillStyle = '#F2BC3A'; g.beginPath(); g.ellipse(x - r * 0.15, y - r * 0.02, r * 0.48, r * 0.32, -0.25, 0, 7); g.fill();
}
/** a border with round corners inside */
function border(g: G, w: number, h: number, a: number, foot: number, r: number, fill: string): void { g.fillStyle = fill; g.beginPath(); g.rect(0, 0, w, h); g.roundRect(a, a, w - 2 * a, h - a - foot, r); g.fill('evenodd'); }
export function drawFrame(g: G, w: number, h: number, kind: Frame, title: string, day: string): void {
  const m = Math.min(w, h), text = (t: string, x: number, y: number, size: number, fill: string, align: CanvasTextAlign, most: number): void => { g.font = `800 ${size}px ui-rounded, "Nunito", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(t, x, y, most); };
  if (kind === 'none') return;
  const COL = ['#FF7F6B', '#FFD25E', '#5AA9E6', '#7CC96B', '#8566C9', '#FFB3C1'], a = m * 0.035;
  if (kind === 'card') {
    const f = m * 0.13; border(g, w, h, a, f, m * 0.04, '#FFF4E0'); text(title, a * 1.4, h - f / 2, m * 0.052, '#1F6F78', 'left', w * 0.55); text(day, w - a * 1.4, h - f / 2, m * 0.034, '#5D6B7C', 'right', w * 0.29);
  } else if (kind === 'balloons') {
    border(g, w, h, a * 0.7, a * 0.7, m * 0.05, '#FBFBF7'); const r = m * 0.075;
    for (const s of [0, 1]) { const X = (v: number): number => (s ? w - v : v); [[0.8, 3.9], [2.1, 2.6], [0.9, 1.6], [2.5, 1.1], [3.8, 1.5]].forEach(([x, y], i) => balloon(g, X(x * r), y * r, r, COL[(i + s * 2) % 6], X(r * 0.8), r * 7.2)); }
    text(title, w / 2, h - a * 1.9, m * 0.052, '#FBFBF7', 'center', w * 0.8);
  } else if (kind === 'ducks') {
    border(g, w, h, a * 0.7, 0, m * 0.05, '#BDE3FA'); const r = m * 0.052, y = h - r * 1.7, n = Math.max(4, Math.round(w / (r * 4.4)));
    for (let i = 0; i < n; i++) duck(g, ((i + 0.45) * w) / n, y + (i % 2 ? r * 0.35 : 0), r);
    g.fillStyle = '#5AA9E6'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h - r * 1.25); const k = Math.round(w / (r * 1.6)); for (let i = 0; i < k; i++) g.quadraticCurveTo(((i + 0.5) * w) / k, h - r * 0.75, ((i + 1) * w) / k, h - r * 1.25); g.lineTo(w, h); g.fill();
  } else {
    border(g, w, h, a, a * 2.3, m * 0.06, '#644AA3'); const n = Math.round((w + h) / (m * 0.11));
    for (let i = 0; i < n; i++) { const d = ((i + 0.5) / n) * 2 * (w + h), e = a * 0.95, [x, y] = d < w ? [d, e] : d < w + h ? [w - e, d - w] : d < 2 * w + h ? [2 * w + h - d, h - e] : [e, 2 * (w + h) - d]; if (!(y > h - a * 2.5 && x > w * 0.2 && x < w * 0.8)) star(g, x, y, m * (0.018 + (i % 3) * 0.009), i, i % 3 ? '#FFD25E' : '#FBFBF7'); }
    text(title, w / 2, h - a * 1.1, m * 0.046, '#FFD25E', 'center', w * 0.56);
  }
}

export interface PhotoCtx {
  /** the menus of the game; they are hidden meanwhile */ ui: HTMLElement;
  /** gives the next picture that is drawn */ grab(then: (c: HTMLCanvasElement) => void): void;
  title(): string; say(name: SfxName): void;
  /** a picture was made; once per picture */ taken(): void;
  /** the camera is put away */ closed(): void;
}
export interface Photo { readonly open: boolean; start(): void; stop(): void; /** a picture that was made by itself */ show(pic: HTMLCanvasElement): void; /** true = used */ key(e: KeyboardEvent): boolean }

export function buildPhoto(o: PhotoCtx): Photo {
  const root = document.createElement('div'); root.className = 'bt ph'; root.hidden = true; document.body.append(root);
  root.innerHTML = '<canvas class="ph-frame" aria-hidden="true"></canvas><div class="ph-flash"></div><div class="ph-shot" role="img" aria-label="Η φωτογραφία σου"><canvas></canvas></div><div class="ph-bar"></div><p class="bt-sr" role="status"></p>';
  const over = root.querySelector<HTMLCanvasElement>('.ph-frame')!, box = root.querySelector<HTMLElement>('.ph-shot')!, out = box.querySelector('canvas')!, bar = root.querySelector<HTMLElement>('.ph-bar')!, live = root.querySelector<HTMLElement>('[role="status"]')!, flash = root.querySelector<HTMLElement>('.ph-flash')!;
  let frame: Frame = 'card', raw: HTMLCanvasElement | null = null, busy = false, back: HTMLElement | null = null;
  const day = (): string => new Date().toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });
  const file = (): Promise<Blob | null> => new Promise((r) => out.toBlob(r, 'image/jpeg', 0.92)), name = (): string => `treloupoli-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`;
  const shares = ((): boolean => { try { return !!navigator.canShare?.({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }); } catch { return false; } })();
  const paint = (): void => {
    if (raw) { out.width = raw.width; out.height = raw.height; const g = out.getContext('2d')!; g.drawImage(raw, 0, 0); drawFrame(g, out.width, out.height, frame, o.title(), day()); return; }
    const k = Math.min(2, devicePixelRatio); over.width = innerWidth * k; over.height = innerHeight * k; drawFrame(over.getContext('2d')!, over.width, over.height, frame, o.title(), day());
  };
  const draw = (): void => {
    box.hidden = !raw; over.hidden = !!raw; root.classList.toggle('done', !!raw);
    bar.innerHTML = `<div class="ph-frames" role="group" aria-label="Κορνίζα">${FRAMES.map(([k, n, c]) => btn(`frame:${k}`, `<i style="background:${c}"></i><span>${n}</span>`, { on: frame === k, label: `Κορνίζα: ${n}` })).join('')}</div><div class="ph-acts">${raw
      ? `${btn('again', `${I.camera}<span>Κι άλλη</span>`, { cls: 'bt-wide' })}${shares ? btn('send', `${I.share}<span>Στείλε τη</span>`, { cls: 'bt-wide' }) : ''}${btn('keep', `${I.save}<span>Κράτα τη</span>`, { cls: 'bt-wide bt-go' })}${btn('off', I.x, { cls: 'bt-sq', label: 'Κλείσε τη μηχανή' })}`
      : `${btn('off', I.x, { cls: 'bt-sq', label: 'Κλείσε τη μηχανή' })}${btn('shoot', I.camera, { cls: 'ph-button', label: 'Βγάλε φωτογραφία' })}`}</div>`;
    paint();
  };
  const show = (pic: HTMLCanvasElement | null): void => {
    if (root.hidden) { back = document.activeElement as HTMLElement | null; root.hidden = false; o.ui.classList.add('shooting'); }
    raw = pic; draw(); bar.querySelector<HTMLElement>(raw ? '[data-act="keep"]' : '[data-act="shoot"]')?.focus({ focusVisible: false } as FocusOptions);
  };
  const stop = (): void => { if (root.hidden) return; root.hidden = true; raw = null; o.ui.classList.remove('shooting'); back?.focus?.({ focusVisible: false } as FocusOptions); o.closed(); };
  const act = (a: string): void => {
    if (a.startsWith('frame:')) { frame = a.slice(6) as Frame; o.say('switch'); draw(); bar.querySelector<HTMLElement>(`[data-act="${a}"]`)?.focus({ focusVisible: false } as FocusOptions); return; }
    if (a === 'off') { o.say('close'); stop(); return; }
    if (a === 'again') { o.say('tap'); show(null); return; }
    if (a === 'shoot') {
      if (busy || raw) return; busy = true; o.say('stamp');
      o.grab((c) => { busy = false; if (root.hidden) return; flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); show(c); live.textContent = 'Η φωτογραφία βγήκε!'; o.taken(); }); return;
    }
    void file().then((b) => {
      if (!b) { o.say('nope'); return; }
      if (a === 'keep') { download(name(), b); o.say('save'); live.textContent = 'Η φωτογραφία κατέβηκε'; }
      else if (a === 'send') navigator.share({ files: [new File([b], name(), { type: 'image/jpeg' })], title: 'Τρελούπολη' }).catch(() => { /* the player thought better of it */ });
    });
  };
  root.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (b) act(b.dataset.act!); });
  addEventListener('resize', () => { if (!root.hidden) paint(); });
  return {
    get open() { return !root.hidden; }, start: () => { o.say('open'); show(null); }, stop, show,
    key(e) {
      if (root.hidden) return false;
      const on = (e.target as HTMLElement).closest?.('button');
      if (e.code === 'Escape') act('off'); else if ((e.code === 'Space' || e.code === 'Enter') && !on && !raw) { e.preventDefault(); act('shoot'); }
      return true;
    },
  };
}
