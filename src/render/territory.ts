// Territory: the land each band claims (sim: territoryDaily), drawn as a faint wash of its band
// colour with a border where its claim meets another's or runs out. Redrawn only when the
// claims change (every few days at most). T toggles it.

import { Container, Graphics } from 'pixi.js';
import { TILE } from './constants';
import { BAND_COLORS } from './sprites/tribesman';

export class TerritoryLayer {
  readonly view = new Container();
  private g = new Graphics();
  private cols = 0;
  private cell = 8;
  private owner: Int16Array = new Int16Array(0);
  private colorOf = new Map<number, number>();

  constructor() { this.view.addChild(this.g); }

  set visible(v: boolean) { this.view.visible = v; }
  get visible() { return this.view.visible; }

  /** band id → colour index (from the detail message) */
  setBands(bands: { id: number; color: number }[]) {
    let changed = false;
    for (const b of bands) if (this.colorOf.get(b.id) !== b.color) { this.colorOf.set(b.id, b.color); changed = true; }
    if (changed && this.owner.length) this.draw();
  }

  setTerritory(t: { cols: number; cell: number; owner: Int16Array }) {
    this.cols = t.cols; this.cell = t.cell; this.owner = t.owner;
    this.draw();
  }

  private rgb(id: number): number {
    const [r, g, b] = BAND_COLORS[(this.colorOf.get(id) ?? 0) % BAND_COLORS.length];
    return (r << 16) | (g << 8) | b;
  }

  private draw() {
    const g = this.g, o = this.owner, cols = this.cols, rows = o.length / cols, S = this.cell * TILE;
    g.clear();
    const at = (X: number, Y: number) => (X < 0 || Y < 0 || X >= cols || Y >= rows ? -1 : o[Y * cols + X]);
    // the wash, a rect per run of cells along a row
    for (let Y = 0; Y < rows; Y++) {
      let X = 0;
      while (X < cols) {
        const id = o[Y * cols + X];
        let e = X + 1;
        while (e < cols && o[Y * cols + e] === id) e++;
        if (id >= 0) g.rect(X * S, Y * S, (e - X) * S, S).fill({ color: this.rgb(id), alpha: 0.1 });
        X = e;
      }
    }
    // borders: on each claimed cell's side that faces someone else's (or no one's) land
    const W = Math.max(6, TILE * 0.4);
    for (let Y = 0; Y < rows; Y++) for (let X = 0; X < cols; X++) {
      const id = o[Y * cols + X];
      if (id < 0) continue;
      const c = this.rgb(id), x = X * S, y = Y * S;
      if (at(X - 1, Y) !== id) g.rect(x, y, W, S).fill({ color: c, alpha: 0.6 });
      if (at(X + 1, Y) !== id) g.rect(x + S - W, y, W, S).fill({ color: c, alpha: 0.6 });
      if (at(X, Y - 1) !== id) g.rect(x, y, S, W).fill({ color: c, alpha: 0.6 });
      if (at(X, Y + 1) !== id) g.rect(x, y + S - W, S, W).fill({ color: c, alpha: 0.6 });
    }
  }
}
