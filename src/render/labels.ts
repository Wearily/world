// Place names on the map: each band's home (its name, and what it has become: Village, Town…) and
// the ruins left by peoples gone. World-placed, but drawn at a fixed size on screen, so they read
// the same at any zoom. Shown only when zoomed out far enough that the names don't cover the houses.

import { Container, Text } from 'pixi.js';
import type { CampSnapshot } from '../sim/protocol';
import { TILE } from './constants';

const ERA = ['', '', 'Hamlet', 'Village', 'Chiefdom', 'Town', 'City', 'Borough', 'Capital'];
const FONT = "'Pixelify Sans', monospace";
/** names show below this zoom; ruins and plain bands only above the second (fewer names at the whole-island view) */
const SHOW_BELOW = 1.2;
const MINOR_ABOVE = 0.12;

interface Label { text: Text; era: number; x: number; y: number; styled: boolean }

export class LabelLayer {
  readonly view = new Container();
  private labels = new Map<number, Label>();
  private on = true;

  setCamps(camps: CampSnapshot[]) {
    const seen = new Set<number>();
    for (const c of camps) {
      if (!c.name) continue;
      const era = c.era ?? 0;
      const sub = era >= 2 ? ERA[era] : '';
      const str = sub ? `${c.name}\n${sub}` : c.name;
      seen.add(c.id);
      let l = this.labels.get(c.id);
      if (!l) {
        const text = new Text({ text: '', resolution: 2, style: { fontFamily: FONT, fontSize: 13, align: 'center', lineHeight: 14, fill: 0xf4ead2, stroke: { color: 0x22180f, width: 3 } } });
        text.anchor.set(0.5, 1);
        this.view.addChild(text);
        l = { text, era, x: 0, y: 0, styled: false };
        this.labels.set(c.id, l);
      }
      if (l.text.text !== str) l.text.text = str;
      l.x = c.x * TILE;
      // above the settlement: towns spread further than a camp
      l.y = (c.y - (era >= 5 ? 6 : era >= 2 ? 4 : 2)) * TILE;
      if (l.era !== era || !l.styled) {
        const ruin = era < 0;
        l.text.style.fill = ruin ? 0xbdb6a6 : 0xf4ead2;
        l.text.style.fontStyle = ruin ? 'italic' : 'normal';
        l.text.style.fontSize = era >= 5 ? 16 : ruin ? 11 : 13;
        l.era = era;
        l.styled = true;
      }
    }
    for (const [id, l] of this.labels) if (!seen.has(id)) { l.text.destroy(); this.labels.delete(id); }
  }

  /** Names on or off (the L key). */
  toggle(): boolean { this.on = !this.on; return this.on; }

  frame(zoom: number) {
    const show = this.on && zoom < SHOW_BELOW;
    this.view.visible = show;
    if (!show) return;
    const k = 1 / zoom;
    for (const l of this.labels.values()) {
      const minor = l.era < 2;
      l.text.visible = !minor || zoom > MINOR_ABOVE;
      l.text.position.set(l.x, l.y);
      l.text.scale.set(k);
    }
  }
}
