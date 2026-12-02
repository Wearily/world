// UI parts: the kit's building blocks, shared by the ?ui page and the in-game UI.
// Everything is drawn in code at 1 px and scaled up crisp (3x): wood frames, parchment, ink.

import { Painter, hex } from '../render/sprites/painter';
import { bakeTribesman } from '../render/sprites/tribesman';
import type { RGBA } from '../render/sprites/pixelArt';
import { icon } from './icons';

export const S = 3; // UI pixel scale

// ── palette ───────────────────────────────────────────────────────────────────
export const UI = {
  ink: '#2b1d16', woodDark: '#5a3a22', wood: '#8a5a32', woodLight: '#b07a44', woodHi: '#d29a5a',
  paper: '#f2e2b6', paperShade: '#dfc792', paperDeep: '#c8ab72', text: '#3a2616', textSoft: '#7a5a3a',
  ochre: '#d08a2a', moss: '#6a8a3a', berry: '#a83a3a', sky: '#4a7aa0', gold: '#e8c050', night: '#1e2a3a',
};
export const C = (h: string): RGBA => hex(h);

// ── 9-slice painters ──────────────────────────────────────────────────────────
export interface Nine { url: string; slice: number }
export const cache = new Map<string, Nine>();
export function nine(key: string, size: number, slice: number, draw: (p: Painter, n: number) => void): Nine {
  let v = cache.get(key);
  if (!v) {
    const p = new Painter(size, size);
    draw(p, size);
    v = { url: p.toCanvas().toDataURL(), slice };
    cache.set(key, v);
  }
  return v;
}
export function frame(el: HTMLElement, n: Nine, pad = 0) {
  const b = n.slice * S;
  Object.assign(el.style, {
    borderStyle: 'solid', borderWidth: `${b}px`, borderImage: `url(${n.url}) ${n.slice} fill / ${b}px / 0 round`,
    imageRendering: 'pixelated', padding: `${pad}px`, boxSizing: 'border-box',
  });
}

/** Wood frame round a parchment page: the main panel. Planks run along each side, with a lit
 * outer edge, a nail at each corner and a soft shadow where the wood meets the page. */
export const woodPanel = () => nine('wood2', 30, 10, (p, n) => {
  const plank = [UI.woodHi, UI.woodLight, UI.wood, UI.wood, UI.woodLight, UI.wood, UI.woodDark]; // across the plank, outside → in
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.min(x, y, n - 1 - x, n - 1 - y); // depth from the outer edge
    let c: string;
    if (d === 0 || d === 8) c = UI.ink;
    else if (d < 8) {
      const along = d === x || d === n - 1 - x ? y : x; // position along the plank
      c = plank[d - 1];
      if (d >= 2 && d <= 6 && (along * 7 + d * 3) % 11 === 0) c = UI.woodDark; // a knot or grain mark now and then
    } else c = d === 9 ? UI.paperShade : UI.paper; // shadow just inside the frame, then plain page
    p.set(x, y, C(c));
  }
  for (const [cx, cy] of [[4, 4], [n - 5, 4], [4, n - 5], [n - 5, n - 5]]) { p.set(cx, cy, C(UI.gold)); p.set(cx + 1, cy + 1, C(UI.woodDark)); }
});

/** Plain parchment card with an ink edge and soft bevel (tooltips, cards inside panels). */
export const paperCard = () => nine('paper', 12, 4, (p, n) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const corner = (x === 0 || x === n - 1) && (y === 0 || y === n - 1);
    if (corner) continue;
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
    const c = edge ? UI.ink : x === 1 || y === 1 ? '#fbf0cc' : x === n - 2 || y === n - 2 ? UI.paperDeep : UI.paper;
    p.set(x, y, C(c));
  }
});

/** Sunken slot (inventory cells, bar tracks, text fields). */
export const inset = () => nine('inset', 12, 4, (p, n) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
    const c = edge ? UI.woodDark : x === 1 || y === 1 ? UI.paperDeep : x === n - 2 || y === n - 2 ? '#f7ebc4' : UI.paperShade;
    p.set(x, y, C(c));
  }
});

/** A wooden button: normal, hover (lighter), pressed (bevel flipped). */
export const button = (state: 'normal' | 'hover' | 'pressed' | 'off') => nine(`btn:${state}`, 12, 4, (p, n) => {
  const base = state === 'hover' ? UI.woodHi : state === 'off' ? '#9a8a74' : UI.woodLight;
  const hi = state === 'pressed' ? UI.wood : state === 'off' ? '#b4a690' : '#e8b878';
  const lo = state === 'pressed' ? '#e8b878' : state === 'off' ? '#7a6e5e' : UI.wood;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const corner = (x === 0 || x === n - 1) && (y === 0 || y === n - 1);
    if (corner) continue;
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
    const c = edge ? UI.ink : y === 1 || x === 1 ? hi : y >= n - 3 || x === n - 2 ? lo : base;
    p.set(x, y, C(c));
  }
});

/** Dark night-sky frame for overlays shown over the map (toasts, the speed label strip). */
export const dusk = () => nine('dusk', 12, 4, (p, n) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const corner = (x === 0 || x === n - 1) && (y === 0 || y === n - 1);
    if (corner) continue;
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
    p.set(x, y, C(edge ? UI.ink : x === 1 || y === 1 ? '#3a4a5c' : '#24303e'));
  }
});

// ── tiny DOM helpers ──────────────────────────────────────────────────────────
export type Props = Partial<CSSStyleDeclaration>;
export function el(tag: string, style: Props = {}, text?: string, ...kids: HTMLElement[]): HTMLElement {
  const e = document.createElement(tag);
  Object.assign(e.style, style);
  if (text) e.textContent = text;
  for (const k of kids) e.appendChild(k);
  return e;
}
export const img = (src: string, px = 12) => { const i = el('img', { width: `${px * S}px`, height: `${px * S}px`, imageRendering: 'pixelated', display: 'block' }) as HTMLImageElement; i.src = src; return i; };
export const T = { title: '30px', head: '22px', body: '18px', small: '15px' };
export const font = "'Pixelify Sans', monospace";

export function panel(title: string | null, w: string, ...kids: HTMLElement[]): HTMLElement {
  const p = el('div', { width: w, display: 'flex', flexDirection: 'column', gap: '10px', color: UI.text, font: `${T.body} ${font}` });
  frame(p, woodPanel(), 6);
  if (title) p.appendChild(el('div', { font: `600 ${T.head} ${font}`, color: UI.text, borderBottom: `3px solid ${UI.paperDeep}`, paddingBottom: '6px' }, title));
  for (const k of kids) p.appendChild(k);
  return p;
}
export function btn(label: string, state: 'normal' | 'hover' | 'pressed' | 'off' = 'normal', ic?: string): HTMLElement {
  const b = el('div', { display: 'inline-flex', alignItems: 'center', gap: '6px', font: `600 ${T.body} ${font}`, color: state === 'off' ? '#5e5446' : UI.ink, cursor: 'pointer', transform: state === 'pressed' ? 'translateY(3px)' : '' });
  frame(b, button(state), 2);
  if (ic) b.appendChild(img(icon(ic), 12));
  b.appendChild(el('span', {}, label));
  return b;
}
export function bar(label: string, value: number, color: string, ic: string): HTMLElement {
  const track = el('div', { flex: '1', height: '42px', position: 'relative' });
  frame(track, inset());
  const fill = el('div', { position: 'absolute', left: '0', top: '0', bottom: '0', width: `${value * 100}%`, background: color, boxShadow: `inset 0 3px 0 rgba(255,255,255,0.35), inset 0 -3px 0 rgba(0,0,0,0.2)` });
  track.appendChild(fill);
  return el('div', { display: 'flex', alignItems: 'center', gap: '8px' }, undefined, img(icon(ic), 12), el('div', { width: '78px', font: `${T.small} ${font}`, color: UI.textSoft }, label), track);
}
export function card(...kids: HTMLElement[]): HTMLElement { const c = el('div', { color: UI.text, font: `${T.body} ${font}` }, undefined, ...kids); frame(c, paperCard(), 4); return c; }
const portraits = new Map<string, string>();
export function portrait(look: number, band: number, role: 'gatherer' | 'hunter' | 'elder' = 'gatherer'): HTMLElement {
  // baked once per look and cached as a data URL (the card redraws every second)
  const key = `${look}:${band}:${role}`;
  let src = portraits.get(key);
  if (!src) {
    const set = bakeTribesman({ skin: look & 3, hair: (look >> 2) & 7, hairStyle: look & 32 ? 'long' : 'short', role, hide: look % 4, band });
    src = (set.down[0].source.resource as HTMLCanvasElement).toDataURL();
    for (const t of new Set(Object.values(set).flatMap((v) => (Array.isArray(v) ? v : Object.values(v).flat())))) (t as { destroy?: (b: boolean) => void }).destroy?.(true);
    portraits.set(key, src);
  }
  const slot = el('div', { width: `${16 * S}px`, height: `${18 * S}px`, display: 'flex', alignItems: 'center', justifyContent: 'center' });
  frame(slot, inset());
  const i = el('img', { width: `${10 * S}px`, height: `${15 * S}px`, imageRendering: 'pixelated' }) as HTMLImageElement;
  i.src = src;
  slot.appendChild(i);
  return slot;
}
export const sectionLabel = (t: string) => el('div', { font: `${T.small} ${font}`, color: '#e8d8b0', margin: '28px 0 10px', letterSpacing: '1px' }, t.toUpperCase());

