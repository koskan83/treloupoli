/** Dragging a portrait in the queue strip of a room card. */
export interface LineUp { /** true while a portrait is in the hand: the card must not be redrawn */ readonly busy: boolean; cancel(): void; dispose(): void }
export function buildLineUp(side: HTMLElement, drop: (station: number, person: number, before: number) => void, over: () => void): LineUp {
  let g: { id: number; el: HTMLElement; box: HTMLElement; x: number; y: number; on: boolean; all: { el: HTMLElement; x: number; y: number }[]; to: number } | null = null, eat = false;
  const end = (): void => { if (!g) return; const was = g; g = null; was.el.style.transform = ''; was.el.classList.remove('held'); was.all.forEach((a) => a.el.classList.remove('into')); if (was.on) over(); };
  const down = (e: PointerEvent): void => {
    eat = false;
    const el = (e.target as HTMLElement).closest<HTMLElement>('.bt-inline'), box = el?.closest<HTMLElement>('[data-station]');
    if (!el || !box || e.button !== 0 || g) return;
    const all = [...box.querySelectorAll<HTMLElement>('.bt-inline')].map((v) => { const r = v.getBoundingClientRect(); return { el: v, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    g = { id: e.pointerId, el, box, x: e.clientX, y: e.clientY, on: false, all, to: all.findIndex((a) => a.el === el) };
  };
  const move = (e: PointerEvent): void => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.on) { if (Math.hypot(dx, dy) < 6) return; g.on = true; g.el.classList.add('held'); }
    g.el.style.transform = `translate(${dx}px,${dy}px) scale(1.12)`;
    const me = g.all.find((a) => a.el === g!.el)!; let bd = 60, to = -1;
    g.all.forEach((a, i) => { const d = Math.hypot(a.x - me.x - dx, a.y - me.y - dy); if (d < bd) { bd = d; to = i; } });
    g.to = to; g.all.forEach((a, i) => a.el.classList.toggle('into', i === to && a.el !== g!.el));
  };
  const up = (e: PointerEvent): void => {
    if (!g || e.pointerId !== g.id) return;
    const { on, all, to, el, box } = g, id = (v: HTMLElement): number => Number(v.dataset.act!.split(':')[1]);
    end(); eat = on;
    if (on && e.type === 'pointerup' && to >= 0 && all[to].el !== el) drop(Number(box.dataset.station), id(el), id(all[to].el));
  };
  // the click that follows a drag is not a tap
  const click = (e: MouseEvent): void => { if (eat) { eat = false; e.stopPropagation(); e.preventDefault(); } };
  side.addEventListener('pointerdown', down); side.addEventListener('click', click, true);
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  return {
    get busy() { return !!g?.on; },
    cancel() { if (g?.on) eat = true; end(); },
    dispose() { side.removeEventListener('pointerdown', down); side.removeEventListener('click', click, true); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); },
  };
}
