// UI design kit (?ui): how menus, text, overlays and modals could look. Mock-up only, no sim.
// Same rules as the art: everything is drawn in code at 1 px and scaled up crisp (3x) — wood
// frames, parchment, buttons and bars are 9-slice images painted with Painter, so the UI matches
// the pixel world. Palette: warm woods, parchment and ink, with a few earthy accents.

import { Painter, hex } from '../render/sprites/painter';
import { bakeTribesman } from '../render/sprites/tribesman';
import type { RGBA } from '../render/sprites/pixelArt';
import { hash2 } from '../sim/rng';

const S = 3; // UI pixel scale

// ── palette ───────────────────────────────────────────────────────────────────
export const UI = {
  ink: '#2b1d16', woodDark: '#5a3a22', wood: '#8a5a32', woodLight: '#b07a44', woodHi: '#d29a5a',
  paper: '#f2e2b6', paperShade: '#dfc792', paperDeep: '#c8ab72', text: '#3a2616', textSoft: '#7a5a3a',
  ochre: '#d08a2a', moss: '#6a8a3a', berry: '#a83a3a', sky: '#4a7aa0', gold: '#e8c050', night: '#1e2a3a',
};
const C = (h: string): RGBA => hex(h);

// ── 9-slice painters ──────────────────────────────────────────────────────────
interface Nine { url: string; slice: number }
const cache = new Map<string, Nine>();
function nine(key: string, size: number, slice: number, draw: (p: Painter, n: number) => void): Nine {
  let v = cache.get(key);
  if (!v) {
    const p = new Painter(size, size);
    draw(p, size);
    v = { url: p.toCanvas().toDataURL(), slice };
    cache.set(key, v);
  }
  return v;
}
function frame(el: HTMLElement, n: Nine, pad = 0) {
  const b = n.slice * S;
  Object.assign(el.style, {
    borderStyle: 'solid', borderWidth: `${b}px`, borderImage: `url(${n.url}) ${n.slice} fill / ${b}px / 0 round`,
    imageRendering: 'pixelated', padding: `${pad}px`, boxSizing: 'border-box',
  });
}

/** Wood frame round a parchment page: the main panel. Planks run along each side, with a lit
 * outer edge, a nail at each corner and a soft shadow where the wood meets the page. */
const woodPanel = () => nine('wood2', 30, 10, (p, n) => {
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
const paperCard = () => nine('paper', 12, 4, (p, n) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const corner = (x === 0 || x === n - 1) && (y === 0 || y === n - 1);
    if (corner) continue;
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
    const c = edge ? UI.ink : x === 1 || y === 1 ? '#fbf0cc' : x === n - 2 || y === n - 2 ? UI.paperDeep : UI.paper;
    p.set(x, y, C(c));
  }
});

/** Sunken slot (inventory cells, bar tracks, text fields). */
const inset = () => nine('inset', 12, 4, (p, n) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
    const c = edge ? UI.woodDark : x === 1 || y === 1 ? UI.paperDeep : x === n - 2 || y === n - 2 ? '#f7ebc4' : UI.paperShade;
    p.set(x, y, C(c));
  }
});

/** A wooden button: normal, hover (lighter), pressed (bevel flipped). */
const button = (state: 'normal' | 'hover' | 'pressed' | 'off') => nine(`btn:${state}`, 12, 4, (p, n) => {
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
const dusk = () => nine('dusk', 12, 4, (p, n) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const corner = (x === 0 || x === n - 1) && (y === 0 || y === n - 1);
    if (corner) continue;
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
    p.set(x, y, C(edge ? UI.ink : x === 1 || y === 1 ? '#3a4a5c' : '#24303e'));
  }
});

// ── icons (12x12, drawn) ──────────────────────────────────────────────────────
function icon(kind: string): string {
  const p = new Painter(12, 12);
  const I = C(UI.ink);
  const put = (pts: [number, number][], c: RGBA) => { for (const [x, y] of pts) p.set(x, y, c); };
  if (kind === 'food') { p.ellipse(6, 7, 4, 3, C('#a0343c')); p.set(5, 5, C('#e06060')); p.vline(6, 1, 3, C(UI.moss)); p.set(7, 2, C(UI.moss)); }
  else if (kind === 'water') { for (let y = 2; y < 11; y++) { const w = Math.max(0, Math.round((y - 2) * 0.6)); p.hline(6 - w, 6 + w, y, C(UI.sky)); } p.set(5, 7, C('#9ccaf0')); }
  else if (kind === 'rest') { p.ellipse(5, 6, 4, 4, C(UI.gold)); for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if ((x - 8) ** 2 + (y - 4.5) ** 2 < 11) p.set(x, y, null); }
  else if (kind === 'warm') { put([[6, 2], [5, 4], [6, 4], [7, 4], [4, 6], [5, 6], [6, 6], [7, 6], [8, 6], [4, 8], [5, 8], [6, 8], [7, 8], [8, 8], [5, 9], [6, 9], [7, 9]], C(UI.ochre)); put([[6, 6], [6, 8], [5, 8], [7, 8]], C(UI.gold)); }
  else if (kind === 'spear') { p.line(2, 10, 9, 3, C(UI.wood)); put([[9, 2], [10, 1], [10, 2], [9, 3]], C('#a29c94')); }
  else if (kind === 'basket') { p.rect(2, 5, 8, 5, (x, y) => ((x + y) & 1 ? C('#c49a55') : C('#8e6a34'))); p.hline(3, 8, 3, C('#8e6a34')); p.set(2, 4, C('#8e6a34')); p.set(9, 4, C('#8e6a34')); }
  else if (kind === 'fire') { put([[6, 2], [5, 4], [6, 4], [7, 4], [4, 6], [5, 6], [6, 6], [7, 6], [8, 6], [5, 8], [6, 8], [7, 8]], C('#e8822c')); put([[6, 6], [6, 8]], C(UI.gold)); p.hline(3, 9, 10, C(UI.woodDark)); }
  else if (kind === 'people') { p.ellipse(4, 4, 1.6, 1.6, C('#d9a477')); p.ellipse(8, 4, 1.6, 1.6, C('#b07a50')); p.rect(2, 7, 4, 4, C(UI.wood)); p.rect(6, 7, 4, 4, C(UI.woodLight)); }
  else if (kind === 'close') { for (let k = 2; k < 10; k++) { p.set(k, k, C(UI.ink)); p.set(11 - k, k, C(UI.ink)); } }
  else if (kind === 'leaf') { p.ellipse(6, 6, 4, 2.5, C(UI.moss)); p.line(2, 9, 9, 3, C('#4a6a2a')); }
  if (kind !== 'close') p.outline(I);
  return p.toCanvas().toDataURL();
}

// ── tiny DOM helpers ──────────────────────────────────────────────────────────
type Props = Partial<CSSStyleDeclaration>;
function el(tag: string, style: Props = {}, text?: string, ...kids: HTMLElement[]): HTMLElement {
  const e = document.createElement(tag);
  Object.assign(e.style, style);
  if (text) e.textContent = text;
  for (const k of kids) e.appendChild(k);
  return e;
}
const img = (src: string, px = 12) => { const i = el('img', { width: `${px * S}px`, height: `${px * S}px`, imageRendering: 'pixelated', display: 'block' }) as HTMLImageElement; i.src = src; return i; };
const T = { title: '30px', head: '22px', body: '18px', small: '15px' };
const font = "'Pixelify Sans', monospace";

function panel(title: string | null, w: string, ...kids: HTMLElement[]): HTMLElement {
  const p = el('div', { width: w, display: 'flex', flexDirection: 'column', gap: '10px', color: UI.text, font: `${T.body} ${font}` });
  frame(p, woodPanel(), 6);
  if (title) p.appendChild(el('div', { font: `600 ${T.head} ${font}`, color: UI.text, borderBottom: `3px solid ${UI.paperDeep}`, paddingBottom: '6px' }, title));
  for (const k of kids) p.appendChild(k);
  return p;
}
function btn(label: string, state: 'normal' | 'hover' | 'pressed' | 'off' = 'normal', ic?: string): HTMLElement {
  const b = el('div', { display: 'inline-flex', alignItems: 'center', gap: '6px', font: `600 ${T.body} ${font}`, color: state === 'off' ? '#5e5446' : UI.ink, cursor: 'pointer', transform: state === 'pressed' ? 'translateY(3px)' : '' });
  frame(b, button(state), 2);
  if (ic) b.appendChild(img(icon(ic), 12));
  b.appendChild(el('span', {}, label));
  return b;
}
function bar(label: string, value: number, color: string, ic: string): HTMLElement {
  const track = el('div', { flex: '1', height: '42px', position: 'relative' });
  frame(track, inset());
  const fill = el('div', { position: 'absolute', left: '0', top: '0', bottom: '0', width: `${value * 100}%`, background: color, boxShadow: `inset 0 3px 0 rgba(255,255,255,0.35), inset 0 -3px 0 rgba(0,0,0,0.2)` });
  track.appendChild(fill);
  return el('div', { display: 'flex', alignItems: 'center', gap: '8px' }, undefined, img(icon(ic), 12), el('div', { width: '78px', font: `${T.small} ${font}`, color: UI.textSoft }, label), track);
}
function card(...kids: HTMLElement[]): HTMLElement { const c = el('div', { color: UI.text, font: `${T.body} ${font}` }, undefined, ...kids); frame(c, paperCard(), 4); return c; }
function portrait(look: number, band: number, role: 'gatherer' | 'hunter' | 'elder' = 'gatherer'): HTMLElement {
  const set = bakeTribesman({ skin: look & 3, hair: (look >> 2) & 3, hairStyle: look & 32 ? 'long' : 'short', role, hide: look % 4, band });
  const src = (set.down[0].source.resource as HTMLCanvasElement).toDataURL();
  const slot = el('div', { width: `${16 * S}px`, height: `${18 * S}px`, display: 'flex', alignItems: 'center', justifyContent: 'center' });
  frame(slot, inset());
  const i = el('img', { width: `${10 * S}px`, height: `${15 * S}px`, imageRendering: 'pixelated' }) as HTMLImageElement;
  i.src = src;
  slot.appendChild(i);
  return slot;
}
const label = (t: string) => el('div', { font: `${T.small} ${font}`, color: '#e8d8b0', margin: '28px 0 10px', letterSpacing: '1px' }, t.toUpperCase());

// ── the page ──────────────────────────────────────────────────────────────────
export function showUiKit() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@400;600&display=swap';
  document.head.appendChild(link);
  // the game page locks scrolling; this page scrolls
  for (const e of [document.documentElement, document.body]) Object.assign(e.style, { margin: '0', overflow: 'auto', height: 'auto', background: '#1c2414' });
  const app = document.getElementById('app');
  if (app) app.style.display = 'none';

  // a dim grass-and-earth backdrop, like the map behind the UI
  const bg = document.createElement('canvas');
  bg.width = 160; bg.height = 100;
  const g = bg.getContext('2d')!;
  for (let y = 0; y < 100; y++) for (let x = 0; x < 160; x++) {
    const h = hash2(x >> 2, y >> 2, 11), d = hash2(x, y, 12);
    g.fillStyle = h < 0.15 ? '#3e5a2c' : d < 0.1 ? '#4a6a34' : '#56783a';
    g.fillRect(x, y, 1, 1);
  }
  const page = el('div', {
    minHeight: '100vh', padding: '28px 36px 80px', boxSizing: 'border-box', font: `${T.body} ${font}`,
    background: `linear-gradient(rgba(20,26,16,0.55), rgba(20,26,16,0.75)), url(${bg.toDataURL()})`, backgroundSize: 'auto, 480px 300px', imageRendering: 'pixelated',
  });
  document.body.appendChild(page);
  const row = (...k: HTMLElement[]) => el('div', { display: 'flex', gap: '24px', alignItems: 'flex-start', flexWrap: 'wrap' }, undefined, ...k);

  page.appendChild(el('div', { font: `600 ${T.title} ${font}`, color: UI.paper, textShadow: `3px 3px 0 ${UI.ink}` }, 'Island — UI kit (mock-up)'));
  page.appendChild(el('div', { font: `${T.small} ${font}`, color: '#cdbf98', marginTop: '6px' }, 'Drawn in code at 1 px, shown at 3x. Wood frames, parchment, ink. Nothing here is wired to the sim yet.'));

  // palette + type
  page.appendChild(label('Palette'));
  const sw = (n: string, c: string) => el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', font: `${T.small} ${font}`, color: '#e8d8b0' }, undefined,
    el('div', { width: '54px', height: '54px', background: c, border: `3px solid ${UI.ink}` }), el('div', {}, n));
  page.appendChild(row(...Object.entries(UI).map(([n, c]) => sw(n, c))));

  page.appendChild(label('Type'));
  page.appendChild(row(panel(null, '640px',
    el('div', { font: `600 ${T.title} ${font}` }, 'Riko’s people'),
    el('div', { font: `600 ${T.head} ${font}` }, 'Autumn camp by the river'),
    el('div', { font: `${T.body} ${font}` }, 'The band agreed to move camp tomorrow: it is time for the autumn camp they know.'),
    el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, 'Day 64 • Year 2, autumn • 17 people'),
  )));

  // controls
  page.appendChild(label('Buttons, toggles, tabs'));
  const tabs = el('div', { display: 'flex', gap: '0' }, undefined, ...['Person', 'Family', 'Knows', 'Diary'].map((t, k) => {
    const tb = el('div', { font: `600 ${T.body} ${font}`, color: UI.ink, marginRight: '-3px', position: 'relative', top: k === 0 ? '0' : '3px' }, t);
    frame(tb, k === 0 ? paperCard() : button('normal'), 2);
    return tb;
  }));
  const toggle = (on: boolean, t: string) => {
    const box = el('div', { width: `${10 * S}px`, height: `${10 * S}px`, display: 'flex', alignItems: 'center', justifyContent: 'center' });
    frame(box, inset());
    if (on) box.appendChild(el('div', { width: '12px', height: '12px', background: UI.moss, boxShadow: `3px 3px 0 #4a6a2a` }));
    return el('div', { display: 'flex', alignItems: 'center', gap: '10px', color: UI.paper }, undefined, box, el('span', {}, t));
  };
  page.appendChild(row(btn('Follow'), btn('Follow', 'hover'), btn('Follow', 'pressed'), btn('Follow', 'off'), btn('Hunt', 'normal', 'spear'), btn('Gather', 'normal', 'basket'), tabs));
  page.appendChild(el('div', { height: '14px' }));
  page.appendChild(row(toggle(true, 'Day and night shading'), toggle(false, 'Bubbles over heads'), toggle(true, 'Band colours')));

  // HUD + toasts over the map
  page.appendChild(label('Over the map: top bar, toasts, bubbles'));
  const hud = el('div', { display: 'flex', gap: '18px', alignItems: 'center', color: UI.paper, font: `600 ${T.body} ${font}` });
  frame(hud, dusk(), 2);
  for (const [ic, t] of [['leaf', 'Autumn'], ['people', '17'], ['fire', 'Lit'], ['food', '6 days']] as const) hud.appendChild(el('div', { display: 'flex', alignItems: 'center', gap: '6px' }, undefined, img(icon(ic), 10), el('span', {}, t)));
  hud.appendChild(el('span', { color: UI.gold }, 'Day 64 • 4x'));
  const toast = (ic: string, t: string, accent: string) => {
    const b = el('div', { display: 'flex', alignItems: 'center', gap: '10px', color: UI.paper, font: `${T.body} ${font}`, maxWidth: '520px', borderLeft: `6px solid ${accent}` });
    frame(b, dusk(), 2);
    b.appendChild(img(icon(ic), 12)); b.appendChild(el('span', {}, t));
    return b;
  };
  page.appendChild(row(hud));
  page.appendChild(el('div', { height: '14px' }));
  page.appendChild(el('div', { display: 'flex', flexDirection: 'column', gap: '8px' }, undefined,
    toast('spear', 'The hunters brought down a red deer; Taip’s spear struck first.', UI.ochre),
    toast('people', 'Yizego’s people came to visit and were made welcome.', UI.moss),
    toast('fire', 'The fire went out. No one here knows how to make it.', UI.berry)));

  // person card + tooltip + chronicle
  page.appendChild(label('Panels: a person, a tooltip, the chronicle'));
  const person = panel(null, '420px',
    el('div', { display: 'flex', gap: '14px', alignItems: 'center' }, undefined, portrait(5, 1, 'hunter'),
      el('div', {}, undefined, el('div', { font: `600 ${T.head} ${font}` }, 'Taip, 27'), el('div', { color: UI.textSoft, font: `${T.small} ${font}` }, 'Riko’s people • partner of Nesawa'))),
    card(el('div', {}, 'Hunting a red deer with Arko and Ipne'), el('div', { color: UI.textSoft, font: `${T.small} ${font}`, marginTop: '4px' }, 'Why: the food store is low')),
    bar('Food', 0.62, UI.berry, 'food'), bar('Water', 0.8, UI.sky, 'water'), bar('Rest', 0.35, UI.gold, 'rest'), bar('Warmth', 0.9, UI.ochre, 'warm'),
    el('div', { display: 'flex', gap: '8px' }, undefined, btn('Follow'), btn('Diary'), btn('Family')),
  );
  const tip = el('div', { display: 'flex', flexDirection: 'column', gap: '2px', font: `${T.small} ${font}`, color: UI.text, maxWidth: '260px' });
  frame(tip, paperCard(), 2);
  tip.appendChild(el('div', { font: `600 ${T.body} ${font}` }, 'Drying rack'));
  tip.appendChild(el('div', {}, 'Strips of deer meat, two days in the smoke. Keeps through the winter.'));
  const diary = panel('Chronicle', '460px', ...[
    ['Day 61', 'Nako and Riol quarrelled over an old grudge; Nesawa talked them round at the fire.'],
    ['Day 62', 'Unko learned hafted spear from Nako of Yizego’s people.'],
    ['Day 63', 'Saen was buried at the edge of the camp. Their family mourned.'],
    ['Day 64', 'The band agreed to move camp tomorrow.'],
  ].map(([d, t]) => el('div', { display: 'flex', gap: '10px' }, undefined, el('div', { color: UI.textSoft, minWidth: '70px', font: `${T.small} ${font}`, paddingTop: '2px' }, d), el('div', {}, t))));
  page.appendChild(row(person, el('div', { display: 'flex', flexDirection: 'column', gap: '18px' }, undefined, tip, diary)));

  // modal
  page.appendChild(label('Modal (over a dimmed map)'));
  const shade = el('div', { position: 'relative', padding: '40px', background: 'rgba(10,12,8,0.55)', display: 'inline-block' });
  const modal = panel('The band has split', '560px',
    el('div', { display: 'flex', gap: '12px', alignItems: 'center' }, undefined, portrait(9, 1), portrait(14, 4), portrait(22, 4, 'elder')),
    el('div', {}, 'The band had grown to 31. Nine people, the families of Riko and Nako, left to make their own band: Riko’s people.'),
    el('div', { color: UI.textSoft, font: `${T.small} ${font}` }, 'They carry embers and a share of the stores. Their customs will drift from yours.'),
    el('div', { display: 'flex', gap: '10px', justifyContent: 'flex-end' }, undefined, btn('Follow them'), btn('Stay with the band', 'hover')),
  );
  const close = el('div', { position: 'absolute', right: '28px', top: '28px' });
  frame(close, button('normal'), 0);
  close.appendChild(img(icon('close'), 10));
  shade.appendChild(modal); shade.appendChild(close);
  page.appendChild(shade);

  // overlays: heatmap legend, minimap
  page.appendChild(label('Overlays: map legend, minimap'));
  const legend = el('div', { display: 'flex', flexDirection: 'column', gap: '6px', color: UI.paper, font: `${T.small} ${font}` });
  frame(legend, dusk(), 2);
  legend.appendChild(el('div', { font: `600 ${T.body} ${font}` }, 'Soil water'));
  const grad = el('div', { width: '220px', height: '18px', background: `linear-gradient(90deg, #c8a060, #8aa04a, ${UI.sky})`, border: `3px solid ${UI.ink}`, imageRendering: 'pixelated' });
  legend.appendChild(grad);
  legend.appendChild(el('div', { display: 'flex', justifyContent: 'space-between' }, undefined, el('span', {}, 'dry'), el('span', {}, 'wet')));
  const mini = el('div', { width: '220px', height: '220px', position: 'relative' });
  frame(mini, woodPanel());
  const mc = document.createElement('canvas'); mc.width = 64; mc.height = 64;
  const m = mc.getContext('2d')!;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const d = Math.hypot(x - 32, y - 30) / 30 + (hash2(x >> 2, y >> 2, 4) - 0.5) * 0.35;
    m.fillStyle = d > 1 ? '#2a5a80' : d > 0.9 ? '#dcc78d' : hash2(x >> 3, y >> 3, 6) < 0.4 ? '#4a7a3a' : '#7aa04a';
    m.fillRect(x, y, 1, 1);
  }
  m.fillStyle = UI.gold; m.fillRect(30, 28, 3, 3);
  const mi = el('img', { width: '100%', height: '100%', imageRendering: 'pixelated', display: 'block' }) as HTMLImageElement;
  mi.src = mc.toDataURL();
  mini.appendChild(mi);
  page.appendChild(row(legend, mini));
  document.body.dataset.ready = '1';
}
