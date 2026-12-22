// Territory: the land each band claims (sim: territoryDaily), drawn as a faint wash of its band
// colour with a border where its claim meets another's or runs out. Redrawn only when the
// claims change (every few days at most). T toggles it.

import { Container, Graphics } from 'pixi.js';
import { isWater } from '../sim/biomes';
import { SEA_LEVEL } from '../sim/worldgen';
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
  private faithOf = new Map<number, { id: number; revealed: boolean }>();
  private byFaith = false;
  /** the world, to tell water from land: a claim that meets a lake or the sea has no border there */
  private world: { width: number; height: number; elevation: Float32Array; biome: Uint8Array } | null = null;
  private water: Uint8Array = new Uint8Array(0);

  constructor() { this.view.addChild(this.g); }

  /** colour the land by the faith its band keeps (borders where faiths meet) instead of by band */
  set faith(v: boolean) { if (v !== this.byFaith) { this.byFaith = v; if (this.owner.length) this.draw(); } }
  get faith() { return this.byFaith; }

  set visible(v: boolean) { this.view.visible = v; }
  get visible() { return this.view.visible; }

  /** band id → colour index (from the detail message) */
  setBands(bands: { id: number; color: number; faithId?: number; revealed?: boolean }[]) {
    let changed = false;
    for (const b of bands) {
      if (this.colorOf.get(b.id) !== b.color) { this.colorOf.set(b.id, b.color); changed = true; }
      const f = this.faithOf.get(b.id), id = b.faithId ?? -1;
      if (!f || f.id !== id || f.revealed !== !!b.revealed) { this.faithOf.set(b.id, { id, revealed: !!b.revealed }); changed ||= this.byFaith; }
    }
    if (changed && this.owner.length) this.draw();
  }

  setWorld(w: { width: number; height: number; elevation: Float32Array; biome: Uint8Array }) { this.world = w; this.water = new Uint8Array(0); }

  setTerritory(t: { cols: number; cell: number; owner: Int16Array }) {
    this.cols = t.cols; this.cell = t.cell; this.owner = t.owner;
    this.draw();
  }

  /** cells whose middle tile is water (as the sim judges them, so never claimed) */
  private waterCells(rows: number): Uint8Array {
    const w = this.world, n = this.cols * rows;
    if (!w || this.water.length === n) return this.water;
    const m = new Uint8Array(n), T = this.cell;
    for (let Y = 0; Y < rows; Y++) for (let X = 0; X < this.cols; X++) {
      const t = Math.min(w.height - 1, Y * T + T / 2) * w.width + Math.min(w.width - 1, X * T + T / 2);
      m[Y * this.cols + X] = w.elevation[t] < SEA_LEVEL || isWater(w.biome[t]) ? 1 : 0;
    }
    return (this.water = m);
  }

  private rgb(id: number): number {
    if (this.byFaith) return faithRgb(this.faithOf.get(id) ?? { id: -1, revealed: false });
    const [r, g, b] = BAND_COLORS[(this.colorOf.get(id) ?? 0) % BAND_COLORS.length];
    return (r << 16) | (g << 8) | b;
  }

  /** what a cell's colour and borders follow: the band, or (faith map) the faith (-2 for none) */
  private key(id: number): number { return id < 0 ? -1 : this.byFaith ? this.faithOf.get(id)?.id ?? -2 : id; }

  private draw() {
    const g = this.g, o = this.owner, cols = this.cols, rows = o.length / cols, S = this.cell * TILE;
    g.clear();
    const wet = this.waterCells(rows);
    // a side facing water counts as their own: no border along every shore and round every lake
    const at = (X: number, Y: number, k: number) => (X < 0 || Y < 0 || X >= cols || Y >= rows ? -1 : wet[Y * cols + X] ? k : this.key(o[Y * cols + X]));
    // the wash, a rect per run of cells along a row
    for (let Y = 0; Y < rows; Y++) {
      let X = 0;
      while (X < cols) {
        const id = o[Y * cols + X];
        let e = X + 1;
        while (e < cols && this.key(o[Y * cols + e]) === this.key(id)) e++;
        if (id >= 0) g.rect(X * S, Y * S, (e - X) * S, S).fill({ color: this.rgb(id), alpha: 0.1 });
        X = e;
      }
    }
    // borders: on each claimed cell's side that faces someone else's (or no one's) land
    const W = Math.max(6, TILE * 0.4);
    for (let Y = 0; Y < rows; Y++) for (let X = 0; X < cols; X++) {
      const id = o[Y * cols + X], k = this.key(id);
      if (id < 0) continue;
      const c = this.rgb(id), x = X * S, y = Y * S;
      if (at(X - 1, Y, k) !== k) g.rect(x, y, W, S).fill({ color: c, alpha: 0.6 });
      if (at(X + 1, Y, k) !== k) g.rect(x + S - W, y, W, S).fill({ color: c, alpha: 0.6 });
      if (at(X, Y - 1, k) !== k) g.rect(x, y, S, W).fill({ color: c, alpha: 0.6 });
      if (at(X, Y + 1, k) !== k) g.rect(x, y + S - W, S, W).fill({ color: c, alpha: 0.6 });
    }
  }
}

/** A faith's colour: spirits in muted earth tones, revealed faiths bright; grey for none. Spread by the golden angle. */
function faithRgb(f: { id: number; revealed: boolean }): number {
  if (f.id < 0) return 0x8a8a80;
  const h = ((f.id * 137.508) % 360) / 360, sat = f.revealed ? 0.75 : 0.35, l = f.revealed ? 0.55 : 0.45;
  const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, p = 2 * l - q;
  const ch = (t: number) => { t = (t + 1) % 1; const v = t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; return Math.round(v * 255); };
  return (ch(h + 1 / 3) << 16) | (ch(h) << 8) | ch(h - 1 / 3);
}
