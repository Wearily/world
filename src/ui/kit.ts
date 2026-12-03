// UI design kit (?ui): how menus, text, overlays and modals look. Mock-up content, no sim.

import { UI, S, T, font, el, img, frame, panel, btn, bar, card, portrait, sectionLabel as label, woodPanel, paperCard, inset, button, dusk } from './parts';
import { ICON_KINDS, icon } from './icons';
import { hash2 } from '../sim/rng';

// ── the page ──────────────────────────────────────────────────────────────────
export function showUiKit() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@400;600&display=swap';
  document.head.appendChild(link);
  // Pixelify Sans joins fi/fl into one glyph that reads as an A ('Aint', 'Arewood'): no ligatures
  const noLig = document.createElement('style');
  noLig.textContent = '* { font-variant-ligatures: none !important; }'; // inline font shorthands reset it per element
  document.head.appendChild(noLig);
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

  // the icon set
  page.appendChild(label('Icons'));
  const sheet = el('div', { display: 'flex', flexWrap: 'wrap', gap: '10px', maxWidth: '1100px' });
  for (const k of ICON_KINDS()) {
    const slot = el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', font: `${T.small} ${font}`, color: '#e8d8b0', width: '78px' });
    const box = el('div', { width: `${16 * S}px`, height: `${16 * S}px`, display: 'flex', alignItems: 'center', justifyContent: 'center' }, undefined, img(icon(k), 12));
    frame(box, inset());
    slot.appendChild(box); slot.appendChild(el('div', {}, k));
    sheet.appendChild(slot);
  }
  page.appendChild(sheet);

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
