// In-game UI, built from the kit (parts.ts, icons.ts): a row of icon buttons top-left that open
// modals — Knowledge, Chronicle, Bands, Settings — and a pixel tooltip for hovering icons.
// Icons first, words second: names and dates live in tooltips. Reads SocietyDetail snapshots.

import { ALL_KNOWLEDGE as KNOWLEDGE } from '../sim/knowledge';
import type { SocietyDetail } from '../sim/protocol';
import { BAND_COLORS } from '../render/sprites/tribesman';
import { UI, S, T, font, el, img, frame, woodPanel, paperCard, inset, button, dusk } from './parts';
import { KNOWLEDGE_ICON, eventIcon, icon } from './icons';

const ERA_LABELS = ['Band', 'Camp', 'Hamlet', 'Village', 'Chiefdom', 'Town', 'City', 'Borough', 'Capital'];
/** the era strip under the history chart: earth tones darkening toward the cities */
const ERA_COLOURS = ['#c8b07a', '#b8a060', '#8aa04c', '#6a8a3a', '#a07a3a', '#c08a2a', '#a8582a', '#8a3a2a', '#5a2a3a'];

type Modal = 'knowledge' | 'chronicle' | 'bands' | 'settings';
const MENU: { id: Modal; icon: string; name: string; key: string }[] = [
  { id: 'knowledge', icon: 'knowledge', name: 'Knowledge', key: 'K' },
  { id: 'chronicle', icon: 'chronicle', name: 'Chronicle', key: 'C' },
  { id: 'bands', icon: 'band', name: 'Bands', key: 'B' },
  { id: 'settings', icon: 'settings', name: 'Settings', key: 'O' },
];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const SEASON_ICON = ['season', 'day', 'season', 'cold'];
const colorCss = (c: number) => { const [r, g, b] = BAND_COLORS[c % BAND_COLORS.length]; return `rgb(${r},${g},${b})`; };
export const when = (day: number) => ({ year: Math.floor(day / 40) + 1, season: Math.floor((day % 40) / 10), d: (day % 10) + 1 });

export interface HudHooks {
  /** world point (tiles) at the centre of the view: the band nearest it is "the one you look at" */
  viewTile(): { x: number; y: number };
  panTo(tileX: number, tileY: number): void;
  toggles: { name: string; icon: string; key: string; get(): boolean; set(v: boolean): void }[];
  /** settings with a few named options (e.g. history pace) */
  choices?: { name: string; icon: string; options: { name: string; tip: string }[]; get(): number; set(i: number): void }[];
}

export class Hud {
  private root = el('div', { position: 'fixed', inset: '0', pointerEvents: 'none', font: `${T.body} ${font}`, zIndex: '10' });
  private tip = el('div', { position: 'fixed', display: 'none', pointerEvents: 'none', zIndex: '30', maxWidth: '300px', color: UI.text, font: `${T.small} ${font}` });
  private shade = el('div', { position: 'fixed', inset: '0', background: 'rgba(10,12,8,0.45)', display: 'none', pointerEvents: 'auto', zIndex: '20' });
  private modal = el('div', { position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', display: 'none', pointerEvents: 'auto', zIndex: '21', maxHeight: '86vh', font: `${T.body} ${font}`, color: UI.text });
  private open: Modal | null = null;
  private detail: SocietyDetail | null = null;
  private bandSel = -1; // chosen band id (-1: the nearest to the view)

  constructor(private hooks: HudHooks) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@400;600&display=swap';
    document.head.appendChild(link);
    // Pixelify Sans joins fi/fl into one glyph that reads as an A ('Aint', 'Arewood'): no ligatures
    const noLig = document.createElement('style');
    noLig.textContent = '* { font-variant-ligatures: none !important; }'; // inline font shorthands reset it per element
    document.head.appendChild(noLig);
    frame(this.tip, paperCard(), 2);
    // the menu: icon buttons, top-left
    const bar = el('div', { position: 'fixed', left: '10px', top: '10px', display: 'flex', gap: '6px', pointerEvents: 'auto' });
    for (const m of MENU) {
      const b = el('div', { cursor: 'pointer' }, undefined, img(icon(m.icon), 12));
      frame(b, button('normal'), 0);
      b.onmouseenter = () => { frame(b, button('hover'), 0); this.showTip(b, [m.name], m.key); };
      b.onmouseleave = () => { frame(b, button(this.open === m.id ? 'pressed' : 'normal'), 0); this.hideTip(); };
      b.onclick = () => this.toggle(m.id);
      b.dataset.menu = m.id;
      bar.appendChild(b);
    }
    this.root.appendChild(bar);
    this.shade.onclick = () => this.close();
    document.body.append(this.root, this.shade, this.modal, this.tip);
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape' && this.open) { this.close(); return; }
      const m = MENU.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (m) this.toggle(m.id);
    });
  }

  setDetail(d: SocietyDetail) {
    this.detail = d;
    // keep an open panel live, but only rebuild it when what it shows has changed (a rebuild under
    // the pointer would drop the tooltip)
    if (this.open && this.open !== 'settings') {
      const sig = this.signature();
      if (sig !== this.shownSig) this.render();
    }
  }
  private shownSig = '';
  private signature(): string {
    const d = this.detail;
    if (!d) return '';
    const b = this.band();
    if (this.open === 'knowledge') return `k${b?.id}:${b?.known.join(',')}:${b?.adults}:${b?.children}`;
    if (this.open === 'chronicle') { const ev = (b && d.bandEvents?.[b.id]) || d.events; return `c${b?.id}:${ev.length}:${ev[ev.length - 1]?.day}:${ev[ev.length - 1]?.text}:${d.annals?.length}`; }
    return `b${d.bands.map((x) => `${x.id}/${x.adults}/${x.children}/${x.known.filter((k) => k >= 0).length}/${x.era}/${x.herd ?? ''}/${x.leader}/${x.goods}/${x.feud}/${x.captives}/${x.raiding}/${x.scouts}/${x.trek}/${x.sick}/${x.identity}/${x.builds}/${x.rule}/${x.ties}/${x.faith}/${x.estates}/${x.house}/${x.rulers}/${x.mood}/${x.crafts}/${JSON.stringify(x.next)}`).join(',')}`;
  }

  // ── open / close ──────────────────────────────────────────────────────────
  private toggle(m: Modal) { if (this.open === m) this.close(); else { this.open = m; this.bandSel = -1; this.render(); } }
  private close() {
    this.open = null;
    this.modal.style.display = this.shade.style.display = 'none';
    this.hideTip();
    this.refreshMenu();
  }
  private refreshMenu() {
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-menu]')) frame(b, button(this.open === b.dataset.menu ? 'pressed' : 'normal'), 0);
  }

  private render() {
    if (!this.open) return;
    this.shownSig = this.signature();
    const keepScroll = (this.modal.querySelector('[data-scroll]') as HTMLElement | null)?.scrollTop ?? 0;
    this.modal.replaceChildren();
    const m = MENU.find((x) => x.id === this.open)!;
    const body = this.open === 'knowledge' ? this.knowledge() : this.open === 'chronicle' ? this.chronicle() : this.open === 'bands' ? this.bands() : this.settings();
    const p = el('div', { display: 'flex', flexDirection: 'column', gap: '12px', color: UI.text, width: this.open === 'settings' ? '420px' : '620px', maxHeight: '80vh' });
    frame(p, woodPanel(), 6);
    const x = el('div', { cursor: 'pointer', marginLeft: 'auto' }, undefined, img(icon('close'), 8));
    frame(x, button('normal'), 0);
    x.onclick = () => this.close();
    p.appendChild(el('div', { display: 'flex', alignItems: 'center', gap: '10px', borderBottom: `3px solid ${UI.paperDeep}`, paddingBottom: '8px' }, undefined,
      img(icon(m.icon), 12), el('div', { font: `600 ${T.head} ${font}` }, this.open === 'bands' ? `${m.name} (${(this.detail?.bands ?? []).filter((b) => b.size > 0).length})` : m.name), x));
    p.appendChild(body);
    this.modal.appendChild(p);
    this.modal.style.display = this.shade.style.display = 'block';
    const sc = this.modal.querySelector('[data-scroll]') as HTMLElement | null;
    if (sc) sc.scrollTop = keepScroll;
    this.refreshMenu();
  }

  // ── the band being looked at ──────────────────────────────────────────────
  private band() {
    const bands = this.detail?.bands ?? [];
    if (!bands.length) return null;
    const chosen = bands.find((b) => b.id === this.bandSel);
    if (chosen) return chosen;
    const v = this.hooks.viewTile();
    return bands.reduce((a, b) => (Math.hypot(b.x - v.x, b.y - v.y) < Math.hypot(a.x - v.x, a.y - v.y) ? b : a));
  }
  private bandHeader(b: NonNullable<ReturnType<Hud['band']>>) {
    const bands = this.detail?.bands ?? [];
    const sw = el('div', { width: '18px', height: '18px', background: colorCss(b.color), border: `3px solid ${UI.ink}` });
    const row = el('div', { display: 'flex', alignItems: 'center', gap: '10px' }, undefined, sw,
      el('div', { font: `600 ${T.body} ${font}` }, b.name),
      this.stat('people', `${b.adults}`, 'Adults'), this.stat('birth', `${b.children}`, 'Children'));
    if (bands.length > 1) {
      const next = el('div', { cursor: 'pointer', marginLeft: 'auto', font: `600 ${T.body} ${font}` }, '›');
      frame(next, button('normal'), 0);
      next.onmouseenter = () => this.showTip(next, ['Next band']);
      next.onmouseleave = () => this.hideTip();
      next.onclick = () => { const k = bands.findIndex((x) => x.id === b.id); this.bandSel = bands[(k + 1) % bands.length].id; this.render(); };
      row.appendChild(next);
    }
    return row;
  }
  private stat(ic: string, v: string, name: string) {
    const s = el('div', { display: 'flex', alignItems: 'center', gap: '4px', font: `${T.small} ${font}`, color: UI.textSoft }, undefined, img(icon(ic), 8), el('span', {}, v));
    s.onmouseenter = () => this.showTip(s, [name]);
    s.onmouseleave = () => this.hideTip();
    return s;
  }

  // ── Knowledge: one icon per thing this band knows; hover for what and when ─
  private knowledge() {
    const b = this.band();
    if (!b) return el('div', {}, '…');
    const known = KNOWLEDGE.map((d, k) => ({ d, k, day: b.known[k] ?? -1 })).filter((x) => x.day >= 0).sort((a, c) => a.day - c.day || a.k - c.k);
    const grid = el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px' });
    for (const { d, day } of known) {
      const slot = el('div', { width: `${18 * S}px`, height: `${18 * S}px`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'help' }, undefined, img(icon(KNOWLEDGE_ICON[d.key] ?? 'idea'), 12));
      frame(slot, inset());
      const w = when(day);
      slot.onmouseenter = () => this.showTip(slot, [d.name, d.how], day === 0 ? 'Known from the start' : `Year ${w.year}, day ${(day % 40) + 1} (${SEASONS[w.season]})`);
      slot.onmouseleave = () => this.hideTip();
      grid.appendChild(slot);
    }
    return el('div', { display: 'flex', flexDirection: 'column', gap: '12px' }, undefined, this.bandHeader(b),
      el('div', { display: 'flex', alignItems: 'center', gap: '6px', font: `${T.small} ${font}`, color: UI.textSoft }, undefined, img(icon('idea'), 8), el('span', {}, `${known.length}`)),
      grid);
  }

  // ── Chronicle: what happened, newest first, an icon per kind of event ──────
  private chronicle() {
    const b = this.band();
    const multi = (this.detail?.bands.length ?? 0) > 1;
    // a band's own chronicle (kept per band in the sim, so a busy island does not push it out)
    const own = multi && b ? this.detail?.bandEvents?.[b.id] : undefined;
    const rows = (own ?? this.detail?.events ?? []).slice().reverse()
      .filter((e) => !/ set off after a /.test(e.text)); // departures are noise; the kills are kept
    const list = el('div', { display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', maxHeight: '58vh', paddingRight: '6px' });
    list.dataset.scroll = '1';
    for (const e of rows) {
      const text = e.text.replace(/^[^:]{1,40}'s people: |^The band: /, '');
      const w = when(e.day);
      const date = el('div', { display: 'flex', alignItems: 'center', gap: '3px', minWidth: '78px', font: `${T.small} ${font}`, color: UI.textSoft }, undefined, img(icon(SEASON_ICON[w.season]), 7), el('span', {}, `${w.year}·${(e.day % 40) + 1}`));
      date.onmouseenter = () => this.showTip(date, [`Year ${w.year}, day ${(e.day % 40) + 1}`, SEASONS[w.season]]);
      date.onmouseleave = () => this.hideTip();
      list.appendChild(el('div', { display: 'flex', gap: '8px', alignItems: 'flex-start' }, undefined, img(icon(eventIcon(text)), 9), date, el('div', { flex: '1' }, text)));
    }
    const chart = this.history();
    if (chart) list.style.maxHeight = '42vh';
    return el('div', { display: 'flex', flexDirection: 'column', gap: '12px' }, undefined, ...(chart ? [chart] : []), ...(b ? [this.bandHeader(b)] : []), list);
  }

  /** The island year by year: people alive as a filled line, the highest era as a coloured strip under it. */
  private history(): HTMLElement | null {
    const a = this.detail?.annals ?? [];
    if (a.length < 2) return null;
    const W = 270, H = 40, S2 = 2; // about 2 px per pixel, like the rest of the kit
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    Object.assign(cv.style, { width: '100%', height: `${H * S2}px`, imageRendering: 'pixelated', display: 'block' });
    const g = cv.getContext('2d')!;
    const peak = Math.max(...a.map((x) => x.people), 1);
    // hard years, marked along the top: war (many killed), plague (many sick dead), famine (many
    // starved, or harvests failed in many homes), cold (a cold spell, a year without a summer)
    const hard = (y: (typeof a)[number]) => ((y.killed ?? 0) >= 3 ? 'war' : (y.ill ?? 0) >= 4 ? 'plague' : (y.starved ?? 0) >= 4 || (y.lean ?? 0) >= 3 ? 'famine' : y.cold ? 'cold' : '');
    const MARK: Record<string, string> = { war: '#9a3a2a', plague: '#6a4a8a', famine: '#8a6a2a', cold: '#5a7a9a' };
    const strip = 5, top = 5, base = H - strip - 1;
    for (let x = 0; x < W; x++) {
      const k = Math.round((x / (W - 1)) * (a.length - 1)), y = a[k];
      const h = Math.round((y.people / peak) * (base - top));
      g.fillStyle = UI.paperDeep; g.fillRect(x, base - h, 1, h);
      g.fillStyle = UI.woodDark; g.fillRect(x, base - h, 1, 1);
      g.fillStyle = ERA_COLOURS[y.era] ?? UI.ink; g.fillRect(x, H - strip, 1, strip);
      const m = hard(y);
      if (m) { g.fillStyle = MARK[m]; g.fillRect(x, 0, 1, 3); }
    }
    g.fillStyle = UI.woodDark; g.fillRect(0, base, W, 1);
    cv.onmousemove = (e) => {
      const r = cv.getBoundingClientRect();
      const k = Math.max(0, Math.min(a.length - 1, Math.round(((e.clientX - r.left) / r.width) * (a.length - 1)))), y = a[k];
      const deaths = [(y.killed ?? 0) ? `${y.killed} killed` : '', (y.ill ?? 0) ? `${y.ill} died of sickness` : '', (y.starved ?? 0) ? `${y.starved} starved` : ''].filter(Boolean).join(', ');
      const year = [y.cold === 2 ? 'a year without a summer' : y.cold ? 'a cold year' : '', y.lean ? `harvests failed in ${y.lean} home${y.lean === 1 ? '' : 's'}` : ''].filter(Boolean).join('; ');
      this.showTip(cv, [`Year ${y.year}`, `${y.people} people in ${y.bands} band${y.bands === 1 ? '' : 's'}`, `The most settled: ${ERA_LABELS[y.era] ?? 'Band'}`, ...(deaths ? [deaths] : []), ...(year ? [year[0].toUpperCase() + year.slice(1)] : [])]);
    };
    cv.onmouseleave = () => this.hideTip();
    const last = a[a.length - 1];
    const label = (t: string) => el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, t);
    return el('div', { display: 'flex', flexDirection: 'column', gap: '4px' }, undefined,
      el('div', { display: 'flex', justifyContent: 'space-between' }, undefined, el('div', { font: `600 ${T.body} ${font}` }, 'The island'), label(`${last.people} people now, ${peak} at most`)),
      cv,
      el('div', { display: 'flex', justifyContent: 'space-between' }, undefined, label(`Year ${a[0].year}`), el('div', { display: 'flex', gap: '8px' }, undefined, ...Object.entries(MARK).filter(([k]) => a.some((y) => hard(y) === k)).map(([k, c]) => el('span', { font: `${T.small} ${font}`, color: c }, `▀ ${k}`))), label(`Year ${last.year}`)));
  }

  // ── Bands: every band of the people, and a button to go and look ──────────
  private bands() {
    const list = el('div', { display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto', maxHeight: '60vh' });
    list.dataset.scroll = '1';
    for (const b of this.detail?.bands ?? []) {
      const go = el('div', { cursor: 'pointer', marginLeft: 'auto' }, undefined, img(icon('eye'), 9));
      frame(go, button('normal'), 0);
      go.onmouseenter = () => this.showTip(go, ['Go to their camp']);
      go.onmouseleave = () => this.hideTip();
      go.onclick = () => { this.hooks.panTo(b.x, b.y); this.close(); };
      const known = b.known.filter((d) => d >= 0).length;
      const card = el('div', { display: 'flex', alignItems: 'center', gap: '12px' }, undefined,
        el('div', { width: '18px', height: '18px', background: colorCss(b.color), border: `3px solid ${UI.ink}` }),
        el('div', { minWidth: '180px' }, undefined,
          el('div', { font: `600 ${T.body} ${font}` }, b.identity ? `${b.name}, ${b.identity}` : b.name),
          b.leader ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, `Led by ${b.leader}`) : el('div', {}),
          b.goods ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, b.goods) : el('div', {}),
          b.builds ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, `Build ${b.builds}`) : el('div', {}),
          b.rule ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, b.rule) : el('div', {}),
          b.ties ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, b.ties) : el('div', {}),
          b.faith ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, b.faith) : el('div', {}),
          b.estates ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, b.estates) : el('div', {}),
          b.house ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, b.house) : el('div', {}),
          b.rulers.includes(',') ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, `${b.era >= 4 ? 'Rulers' : 'Leaders'}: ${b.rulers}`) : el('div', {}),
          b.mood ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, `Mood: ${b.mood}`) : el('div', {}),
          b.crafts ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, `Specialists: ${b.crafts}`) : el('div', {}),
          el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, `${ERA_LABELS[b.era] ?? 'Band'}${b.herd ? ` • ${b.herd}` : ''} • knows ${b.land}% of the land${b.trek ? ' • on the trek' : b.scouts ? ' • scouts out' : ''}${b.raiding ? ' • war party out' : ''}`),
          b.next ? el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, undefined,
            el('span', {}, `To become a ${ERA_LABELS[b.next.era].toLowerCase()}: `),
            ...b.next.parts.map(([text, ok], k) => el('span', { color: ok ? '#3c6a2a' : '#9a3a2a' }, `${ok ? '✓' : '✗'} ${text}${k < b.next!.parts.length - 1 ? ', ' : ''}`))) : el('div', {}),
          b.feud || b.captives || b.sick ? el('div', { font: `${T.small} ${font}`, color: '#9a3a2a' }, [b.sick ? `Sick with ${b.sick}` : '', b.feud ? `Feud with ${b.feud}` : '', b.captives ? `${b.captives} captive${b.captives > 1 ? 's' : ''}` : ''].filter(Boolean).join(' • ')) : el('div', {})),
        this.stat('people', `${b.adults}`, 'Adults'), this.stat('birth', `${b.children}`, 'Children'), this.stat('idea', `${known}`, 'Things they know'), go);
      frame(card, paperCard(), 4);
      list.appendChild(card);
    }
    return list;
  }

  // ── Settings: the view toggles, with their keys ───────────────────────────
  private settings() {
    const col = el('div', { display: 'flex', flexDirection: 'column', gap: '10px' });
    for (const t of this.hooks.toggles) {
      const box = el('div', { width: `${10 * S}px`, height: `${10 * S}px`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' });
      frame(box, inset());
      if (t.get()) box.appendChild(el('div', { width: '12px', height: '12px', background: UI.moss, boxShadow: '3px 3px 0 #4a6a2a' }));
      const key = el('div', { font: `600 ${T.small} ${font}`, color: UI.ink, minWidth: '14px', textAlign: 'center' }, t.key);
      frame(key, button('normal'), 0);
      const row = el('div', { display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }, undefined, box, img(icon(t.icon), 9), el('span', { flex: '1' }, t.name), key);
      row.onclick = () => { t.set(!t.get()); this.render(); };
      col.appendChild(row);
    }
    for (const c of this.hooks.choices ?? []) {
      const opts = el('div', { display: 'flex', gap: '6px', flexWrap: 'wrap' });
      c.options.forEach((o, k) => {
        const on = c.get() === k;
        const b = el('div', { cursor: 'pointer', padding: '2px 8px', font: `600 ${T.small} ${font}`, color: UI.ink }, o.name);
        frame(b, button(on ? 'pressed' : 'normal'), 0);
        b.onmouseenter = () => this.showTip(b, [o.name, o.tip]);
        b.onmouseleave = () => this.hideTip();
        b.onclick = () => { c.set(k); this.hideTip(); this.render(); };
        opts.appendChild(b);
      });
      col.appendChild(el('div', { display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' }, undefined,
        el('div', { display: 'flex', alignItems: 'center', gap: '10px' }, undefined, img(icon(c.icon), 9), el('span', {}, c.name)), opts));
    }
    return col;
  }

  // ── tooltip ───────────────────────────────────────────────────────────────
  showTip(anchor: HTMLElement, lines: string[], foot?: string) {
    this.tip.replaceChildren(el('div', { font: `600 ${T.body} ${font}` }, lines[0]), ...lines.slice(1).map((l) => el('div', {}, l)));
    if (foot) this.tip.appendChild(el('div', { display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px', color: UI.textSoft }, undefined, img(icon('day'), 7), el('span', {}, foot)));
    this.tip.style.display = 'block';
    const r = anchor.getBoundingClientRect();
    const tw = this.tip.offsetWidth, th = this.tip.offsetHeight;
    this.tip.style.left = `${Math.min(window.innerWidth - tw - 8, Math.max(8, r.left))}px`;
    this.tip.style.top = `${r.bottom + 6 + th > window.innerHeight ? r.top - th - 6 : r.bottom + 6}px`;
  }
  hideTip() { this.tip.style.display = 'none'; }
}

export { dusk };
