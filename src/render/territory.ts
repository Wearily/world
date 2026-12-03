// Territory: the land each band claims (sim: territoryDaily), drawn as a faint wash of its band
// colour with a border where its claim meets another's or runs out. Redrawn only when the
// claims change (every few days at most). T toggles it.

import { Container, Graphics } from 'pixi.js';
import { TILE } from './constants';
import { BAND_COLORS } from './sprites/tribesman';

/**
 * Trade routes (sim: Society.routes): a dotted track between camps that traded lately, heavier
 * the more went along it. Redrawn only when the routes change. R toggles it.
 */
export class RoutesLayer {
  readonly view = new Container();
  private g = new Graphics();
  private sig = '';
  private routes: { ax: number; ay: number; bx: number; by: number; n: number }[] = [];
  /** world px per screen px, in halving steps (beads keep about the same size on screen) */
  private px = 1;
  constructor() { this.view.addChild(this.g); this.view.visible = false; }
  set visible(v: boolean) { this.view.visible = v; }
  get visible() { return this.view.visible; }

  /** the camera zoom; redraws when it has changed by half or double */
  setZoom(zoom: number) {
    const px = 2 ** Math.round(Math.log2(1 / Math.max(0.02, zoom)));
    if (px !== this.px) { this.px = px; if (this.view.visible) this.draw(); else this.sig = ''; }
  }

  setRoutes(routes: { ax: number; ay: number; bx: number; by: number; n: number }[]) {
    const sig = routes.map((r) => `${Math.round(r.ax)},${Math.round(r.ay)},${Math.round(r.bx)},${Math.round(r.by)},${Math.round(Math.log2(1 + r.n) * 2)}`).join(';');
    if (sig === this.sig) return;
    this.sig = sig;
    this.routes = routes;
    this.draw();
  }

  private draw() {
    const g = this.g, px = this.px;
    g.clear();
    for (const r of this.routes) {
      const ax = r.ax * TILE, ay = r.ay * TILE, bx = r.bx * TILE, by = r.by * TILE;
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      // a gentle bow, so two routes between neighbours don't lie on top of each other
      const nx = -(by - ay) / len, ny = (bx - ax) / len, bow = Math.min(len * 0.12, 6 * TILE);
      const mx = (ax + bx) / 2 + nx * bow, my = (ay + by) / 2 + ny * bow;
      // bead radius on screen: 2 px for a trickle, up to 5 px for a busy road; spaced ~4 radii apart
      const rad = Math.min(5, 1.6 + 0.6 * Math.log2(1 + r.n)) * px;
      const steps = Math.max(2, Math.floor(len / (rad * 4.5)));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, u = 1 - t;
        const x = u * u * ax + 2 * u * t * mx + t * t * bx, y = u * u * ay + 2 * u * t * my + t * t * by;
        g.circle(x, y, rad + px).fill({ color: 0x3a2a18, alpha: 0.6 });
        g.circle(x, y, rad).fill({ color: 0xf0d890, alpha: 0.95 });
      }
    }
  }
}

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
