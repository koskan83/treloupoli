/** Short messages above the tool bar. The ones with a `go` are buttons, stay longer and are not pushed away by the others. */
export interface ToastOpts { /** an act of index.ts */ go?: string; /** the same key is not shown again for `cool` seconds */ key?: string; cool?: number }
export type Toast = (text: string, icon?: string, tone?: string, o?: ToastOpts) => void;
export function buildToasts(box: HTMLElement): Toast {
  const quiet = new Map<string, number>();
  return (text, icon = '', tone = '', o = {}) => {
    const now = performance.now();
    if (o.key) { if ((quiet.get(o.key) ?? 0) > now) return; quiet.set(o.key, now + (o.cool ?? 20) * 1000); }
    const live = [...box.children].filter((c) => !c.classList.contains('gone')) as HTMLElement[];
    if (live.some((c) => c.dataset.text === text)) return;
    const d = document.createElement(o.go ? 'button' : 'div'), t = document.createElement('span');
    d.className = `bt-toast ${tone}`; d.dataset.text = text; d.innerHTML = icon; t.textContent = text; d.append(t);
    if (o.go) { d.dataset.act = o.go; (d as HTMLButtonElement).type = 'button'; d.insertAdjacentHTML('beforeend', '<i>Δες</i>'); }
    // room for two: plain ones make way first, a plain one never pushes out two important ones
    while (live.length > 1) {
      const plain = live.findIndex((c) => !c.dataset.act);
      if (plain < 0 && !o.go) return;
      live.splice(Math.max(plain, 0), 1)[0].remove();
    }
    box.append(d);
    setTimeout(() => { d.classList.add('gone'); setTimeout(() => d.remove(), 300); }, o.go ? 8000 : 3200);
  };
}
