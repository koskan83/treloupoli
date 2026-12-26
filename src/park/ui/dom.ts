/** Small helpers for the menus: escaping, buttons, meters, and redrawing that leaves everything alone that did not change. */
export const esc = (v: string): string => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const clamp = (v: number, a: number, b: number): number => Math.min(Math.max(v, a), Math.max(a, b));
/** 0..1 to steps of 5 percent, so that a meter does not tremble */
export const pct = (v: number): number => Math.round(clamp(v || 0, 0, 1) * 20) * 5;

export interface BtnOpts { cls?: string; tip?: string; key?: string; on?: boolean; off?: boolean; label?: string; x?: string }
export type Btn = (act: string, inner: string, o?: BtnOpts) => string;
export const btn: Btn = (act, inner, o = {}) =>
  `<button type="button" data-act="${act}" class="${o.cls ?? ''}"${o.tip ? ` data-tip="${esc(o.tip)}${o.key ? ` · ${o.key}` : ''}"` : ''}${o.label ?? o.tip ? ` aria-label="${esc(o.label ?? o.tip!)}"` : ''}${o.on === undefined ? '' : ` aria-pressed="${o.on}"`}${o.off ? ' aria-disabled="true"' : ''}${o.x ?? ''}>${inner}</button>`;
export const meter = (name: string, v: number, tone = ''): string =>
  `<div class="bt-meter ${tone}" role="meter" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"><i style="width:${Math.max(v, 4)}%"></i></div>`;

/** Makes the children of `a` equal to those of `b`, keeping every element that still fits. */
function morph(a: Element, b: ParentNode & Node): void {
  const want = [...b.childNodes];
  want.forEach((n, i) => {
    const o = a.childNodes[i];
    if (!o) { a.append(n); return; }
    if (o instanceof Element && n instanceof Element && o.nodeName === n.nodeName && o.getAttribute('data-act') === n.getAttribute('data-act')) {
      for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const { name, value } of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      morph(o, n);
    } else if (o.nodeType === 3 && n.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; } else o.replaceWith(n);
  });
  while (a.childNodes.length > want.length) a.lastChild!.remove();
}
/** Writes html only when it changed. Same `kind` as before: only the differences, so presses, focus, scroll and animations go on. True = built anew. */
export type Put = (e: HTMLElement, html: string, kind?: string) => boolean;
export function buildPut(): Put {
  const drawn = new Map<HTMLElement, string>(), kinds = new Map<HTMLElement, string>();
  return (e, html, kind = '') => {
    if (drawn.get(e) === html) return false;
    drawn.set(e, html);
    if (kinds.get(e) !== kind || !e.firstChild) { kinds.set(e, kind); e.innerHTML = html; return true; }
    const t = document.createElement('template'); t.innerHTML = html;
    morph(e, t.content);
    return false;
  };
}
