// The person card (bottom-left): who someone is, what they are doing and why, how they are,
// their family, what they know, and their last diary lines. Opens when you click a person;
// icons first, words in tooltips. Built from the kit (parts.ts, icons.ts).

import type { PersonDetail } from '../sim/protocol';
import { ALL_KNOWLEDGE as KNOWLEDGE } from '../sim/knowledge';
import { Task, TASK_NAMES } from '../sim/people';
import { BAND_COLORS } from '../render/sprites/tribesman';
import { UI, S, T, font, el, img, frame, woodPanel, inset, button, portrait } from './parts';
import { DAYS_PER_YEAR } from '../sim/clock';
import { KNOWLEDGE_ICON, eventIcon, icon } from './icons';

const TASK_ICON: Record<number, string> = {
  [Task.Idle]: 'rest', [Task.Sleep]: 'rest', [Task.Eat]: 'meat', [Task.Drink]: 'water', [Task.Gather]: 'food',
  [Task.Hunt]: 'hunt', [Task.Scavenge]: 'meat', [Task.Wood]: 'windbreak', [Task.Tend]: 'fire', [Task.Build]: 'leanTo',
  [Task.MakeFire]: 'fireMaking', [Task.Socialize]: 'talk', [Task.Travel]: 'move', [Task.Flee]: 'quarrel', [Task.Knap]: 'knapping',
  [Task.Play]: 'birth', [Task.Return]: 'move', [Task.Fish]: 'fishing', [Task.Cook]: 'fire', [Task.Dry]: 'drying', [Task.Visit]: 'visit',
};

export interface CardHooks {
  close(): void;
  follow(on: boolean): void;
  following(): boolean;
  tip(anchor: HTMLElement, lines: string[], foot?: string): void;
  untip(): void;
}

export class PersonCard {
  private knownScroll = { uid: -1, top: 0 };
  private box = el('div', { position: 'fixed', left: '10px', bottom: '10px', width: '400px', display: 'none', pointerEvents: 'auto', zIndex: '15', font: `${T.body} ${font}`, color: UI.text });
  private moodWhy: string[] = [];
  private shownKey = '';

  constructor(private hooks: CardHooks) { document.body.appendChild(this.box); }

  set(p: PersonDetail | null) {
    if (!p) { this.box.style.display = 'none'; this.shownKey = ''; return; }
    // needs move every tick; only rebuild what changes (the bars are updated in place)
    const key = `${p.uid}:${p.alive}:${p.task}:${p.why}:${p.partner}:${p.children.join()}:${p.siblings.join()}:${p.grandchildren}:${p.knows.join()}:${p.had?.join() ?? ''}:${p.log.length}:${p.log[p.log.length - 1]?.text}:${p.life?.length ?? 0}:${this.hooks.following()}`;
    if (key !== this.shownKey) { this.shownKey = key; this.build(p); }
    this.bars(p);
    this.box.style.display = 'block';
  }

  private build(p: PersonDetail) {
    this.box.replaceChildren();
    const card = el('div', { display: 'flex', flexDirection: 'column', gap: '8px' });
    frame(card, woodPanel(), 6);
    const role = p.flags & 4 ? 'elder' : p.flags & 8 ? 'hunter' : 'gatherer';
    const [r, g, b] = BAND_COLORS[p.bandColor % BAND_COLORS.length];
    const swatch = el('div', { width: '12px', height: '12px', background: `rgb(${r},${g},${b})`, border: `3px solid ${UI.ink}` });
    swatch.onmouseenter = () => this.hooks.tip(swatch, [p.band]);
    swatch.onmouseleave = () => this.hooks.untip();
    const tool = (ic: string, name: string, on: () => void, pressed = false) => {
      const t = el('div', { cursor: 'pointer' }, undefined, img(icon(ic), 9));
      frame(t, button(pressed ? 'pressed' : 'normal'), 0);
      t.onmouseenter = () => this.hooks.tip(t, [name]);
      t.onmouseleave = () => this.hooks.untip();
      t.onclick = on;
      return t;
    };
    card.appendChild(el('div', { display: 'flex', alignItems: 'center', gap: '10px' }, undefined,
      portrait(p.look, p.bandColor, role),
      el('div', { flex: '1' }, undefined,
        el('div', { display: 'flex', alignItems: 'center', gap: '6px', font: `600 ${T.head} ${font}` }, undefined, el('span', {}, p.name), swatch),
        el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, p.alive ? `${p.age} · ${p.male ? '♂' : '♀'}` : 'Died')),
      tool('eye', this.hooks.following() ? 'Stop following' : 'Follow', () => this.hooks.follow(!this.hooks.following()), this.hooks.following()),
      tool('close', 'Close', () => this.hooks.close())));
    if (!p.alive) { this.box.appendChild(card); return; }
    // what and why
    const doing = el('div', { display: 'flex', alignItems: 'center', gap: '8px' }, undefined, img(icon(TASK_ICON[p.task] ?? 'idea'), 10),
      el('div', {}, undefined, el('div', {}, TASK_NAMES[p.task] ?? ''), el('div', { font: `${T.small} ${font}`, color: UI.textSoft }, p.why)));
    card.appendChild(doing);
    // needs (filled in by bars())
    const needs = el('div', { display: 'flex', flexDirection: 'column', gap: '4px' });
    needs.dataset.needs = '1';
    for (const [k, ic, name, color] of [['food', 'food', 'Fed', UI.berry], ['water', 'water', 'Water', UI.sky], ['rest', 'rest', 'Rested', UI.gold], ['warm', 'warm', 'Warm', UI.ochre], ['health', 'sick', 'Health', UI.moss], ['mood', 'love', 'Happiness', '#d4708a']] as const) {
      const track = el('div', { flex: '1', height: '36px', position: 'relative' });
      frame(track, inset());
      const fill = el('div', { position: 'absolute', left: '0', top: '0', bottom: '0', width: '0%', background: color, boxShadow: 'inset 0 3px 0 rgba(255,255,255,0.35)' });
      fill.dataset.bar = k;
      track.appendChild(fill);
      const row = el('div', { display: 'flex', alignItems: 'center', gap: '6px' }, undefined, img(icon(ic), 8), track);
      row.onmouseenter = () => this.hooks.tip(row, k === 'mood' ? [name, ...(this.moodWhy.length ? this.moodWhy.map((w) => (w[0] === '+' ? '▲ ' : '▼ ') + w.slice(1)) : ['nothing much either way'])] : [name]);
      row.onmouseleave = () => this.hooks.untip();
      needs.appendChild(row);
    }
    card.appendChild(needs);
    // family
    const fam = el('div', { display: 'flex', flexWrap: 'wrap', gap: '10px', font: `${T.small} ${font}` });
    const kin = (ic: string, name: string, who: string, rel = '') => {
      const k = el('div', { display: 'flex', alignItems: 'center', gap: '4px' }, undefined, img(icon(ic), 7), ...(rel ? [el('span', { color: UI.textSoft }, rel)] : []), el('span', {}, who));
      k.onmouseenter = () => this.hooks.tip(k, [name]);
      k.onmouseleave = () => this.hooks.untip();
      return k;
    };
    if (p.partner) fam.appendChild(kin('love', 'Partner', p.partner));
    if (p.mother) fam.appendChild(kin('people', p.mother.endsWith('†') ? 'Mother (dead)' : 'Mother', p.mother, 'mother'));
    if (p.father) fam.appendChild(kin('people', p.father.endsWith('†') ? 'Father (dead)' : 'Father', p.father, 'father'));
    if (p.grandmother) fam.appendChild(kin('people', p.grandmother.endsWith('†') ? "Mother's mother (dead)" : "Mother's mother", p.grandmother, 'grandmother'));
    for (const c of p.siblings) { const [rel, ...nm] = c.split(' '); fam.appendChild(kin('people', rel === 'brother' ? 'Brother' : 'Sister', nm.join(' '), rel)); }
    for (const c of p.children) fam.appendChild(kin('birth', 'Child', c));
    if (p.grandchildren) fam.appendChild(kin('birth', 'Grandchildren living', `${p.grandchildren} grandchild${p.grandchildren > 1 ? 'ren' : ''}`));
    if (fam.childElementCount) card.appendChild(fam);
    // the sicknesses they lived through (safe from them now)
    if (p.had?.length) {
      const h = el('div', { display: 'flex', alignItems: 'flex-start', gap: '4px', font: `${T.small} ${font}` }, undefined, img(icon('sick'), 7), el('div', {}, undefined, el('span', { color: UI.textSoft }, 'lived through '), el('span', {}, p.had.join(', '))));
      h.onmouseenter = () => this.hooks.tip(h, ['Sicknesses lived through', 'they cannot catch these again']);
      h.onmouseleave = () => this.hooks.untip();
      card.appendChild(h);
    }
    // what they know
    // two rows show; more scroll (the scroll position is kept while the card refreshes)
    const known = el('div', { display: 'flex', flexWrap: 'wrap', gap: '4px', maxHeight: `${28 * S + 4}px`, overflowY: 'auto', scrollbarWidth: 'thin', scrollbarColor: `${UI.woodDark} transparent` });
    const keep = this.knownScroll.uid === p.uid ? this.knownScroll.top : 0;
    known.onscroll = () => { this.knownScroll = { uid: p.uid, top: known.scrollTop }; };
    for (const key of p.knows) {
      const d = KNOWLEDGE.find((x) => x.key === key);
      const s = el('div', { width: `${14 * S}px`, height: `${14 * S}px`, display: 'flex', alignItems: 'center', justifyContent: 'center' }, undefined, img(icon(KNOWLEDGE_ICON[key] ?? 'idea'), 10));
      frame(s, inset());
      s.onmouseenter = () => this.hooks.tip(s, [d?.name ?? key, d?.how ?? '']);
      s.onmouseleave = () => this.hooks.untip();
      known.appendChild(s);
    }
    card.appendChild(known);
    requestAnimationFrame(() => { known.scrollTop = keep; });
    // their life: the milestones, newest first (scrolls past five)
    if (p.life?.length) {
      const life = el('div', { display: 'flex', flexDirection: 'column', gap: '3px', font: `${T.small} ${font}`, borderTop: `3px solid ${UI.paperDeep}`, paddingTop: '6px', maxHeight: `${44 * S}px`, overflowY: 'auto', scrollbarWidth: 'thin', scrollbarColor: `${UI.woodDark} transparent` });
      for (const e of p.life.slice().reverse()) life.appendChild(el('div', { display: 'flex', gap: '6px', alignItems: 'flex-start' }, undefined, el('span', { color: UI.textSoft, minWidth: `${16 * S}px` }, `Y${Math.floor(e.day / DAYS_PER_YEAR) + 1}`), el('span', {}, e.text)));
      card.appendChild(life);
    }
    // diary: the last few lines, newest first
    const diary = el('div', { display: 'flex', flexDirection: 'column', gap: '4px', font: `${T.small} ${font}`, borderTop: `3px solid ${UI.paperDeep}`, paddingTop: '6px' });
    for (const e of p.log.slice().reverse().slice(0, 4)) diary.appendChild(el('div', { display: 'flex', gap: '6px', alignItems: 'flex-start' }, undefined, img(icon(eventIcon(e.text)), 6), el('span', {}, e.text)));
    card.appendChild(diary);
    this.box.appendChild(card);
  }

  private bars(p: PersonDetail) {
    this.moodWhy = p.moodWhy;
    const v: Record<string, number> = { mood: p.mood, food: p.energy, water: 1 - p.thirst, rest: 1 - p.fatigue, warm: 1 - Math.min(1, p.cold * 2), health: p.health };
    for (const f of this.box.querySelectorAll<HTMLElement>('[data-bar]')) f.style.width = `${Math.round(Math.max(0, Math.min(1, v[f.dataset.bar!] ?? 0)) * 100)}%`;
  }
}
