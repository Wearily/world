// Procedural pixel-art terrain at 16 px per tile, in two levels of detail:
//
//  • Overview: one texture at OVERVIEW_PX pixels per tile for the whole map, painted once.
//    Shown on its own when zoomed out, and underneath the detail chunks as a fallback.
//  • Detail: one 512×512 canvas per 32×32-tile chunk, painted only for chunks in view when
//    zoom ≥ DETAIL_ZOOM, nearest the view centre first, a few per frame. At most MAX_CHUNKS
//    stay in GPU memory; the least recently seen are dropped.
//
// Everything is computed from global pixel coordinates with seeded hashes, so chunk seams
// match and a repaint gives the same pixels. Shapes avoid the tile grid:
//  • coastlines/lake shores: a per-pixel "landness" interpolated between tile centres and
//    perturbed with noise, then foam, wet sand and mud along the edge;
//  • rivers: each river tile draws a curve from where its tributaries enter to where it
//    leaves, widening downstream, with darker banks;
//  • biome borders: the biome lookup is domain-warped, so borders wander;
//  • plants: placed at jittered points across tile edges, clumped by noise, depth-sorted.

import { Container, Sprite, Texture } from 'pixi.js';
import { BIOMES, Biome, isOcean, isWater } from '../sim/biomes';
import { DAYS_PER_YEAR, seasonTemp } from '../sim/clock';
import { BIOME_CAPACITY } from '../sim/ecology';
import type { NatureSnapshot } from '../sim/protocol';
import { hash2 } from '../sim/rng';
import { SEA_LEVEL, type WorldData } from '../sim/worldgen';
import { CHUNK, TILE } from './constants';
import {
  BEACH_PALM, COLORS, DECIDUOUS, DECOR, GRASSY, ICE, LEAF, PLANT_GROUP, SNOW_COL, SPRITES,
  mix, straw, type Plant, type RGB,
} from './terrainArt';

export { CHUNK, TILE };

/** Overview pixels per tile. */
export const OVERVIEW_PX = 4;
/** Detail chunks are painted at this zoom and above. */
export const DETAIL_ZOOM = 0.5;
/** Detail chunk textures kept on the GPU (1 MB each). */
const MAX_CHUNKS = 64;
/** River half-widths in px by class (0 = none, 1 stream, 2 river, 3 big river). */
const RIVER_W = [0, 1.6, 2.6, 4.2];
/** roads: pale packed gravel, a darker kerb of turned earth, the odd stone */
const ROAD: RGB = [176, 156, 120], ROAD_EDGE: RGB = [120, 98, 70], ROAD_STONE: RGB = [148, 140, 128];
// where a path or road crosses a stream: a deck of planks, or of stone for a road
const PLANK: RGB = [128, 92, 56], PLANK_GAP: RGB = [84, 58, 34], DECK: RGB = [156, 150, 140], DECK_JOINT: RGB = [112, 106, 98];

/** Smooth value noise in [0,1): bilinear between hashed lattice points `cell` px apart. */
function vnoise(x: number, y: number, cell: number, seed: number): number {
  const fx = x / cell, fy = y / cell;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  let tx = fx - x0, ty = fy - y0;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0, seed), b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed), d = hash2(x0 + 1, y0 + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

interface Chunk { sprite: Sprite; tex: Texture; lastSeen: number; sig: Float32Array | null; dirty: boolean }

/**
 * Leaf stage for a deciduous plant: 0 green, 1 turning, 2 autumn colours, 3 bare, 4 budding.
 * Colder places turn earlier and leaf out later.
 */
function leafStage(phase: number, baseTemp: number, jitter = 0): number {
  const lp = (phase + (0.5 - baseTemp) * 0.12 + jitter + 2) % 1;
  if (lp >= 0.5 && lp < 0.57) return 1;
  if (lp >= 0.57 && lp < 0.67) return 2;
  if (lp >= 0.67 && lp < 0.95) return 3;
  if (lp >= 0.95 || lp < 0.03) return 4;
  return 0;
}

const ASH_BLACK: RGB = [44, 40, 38], ASH_GREY: RGB = [104, 94, 86];

/** Thresholds for "this chunk looks different enough to repaint". */
const SIG_EPS = [0.06, 0.03, 0.05, 0.03, 0.05, 0.05, 0.5, 0.5, 0.004, 0.006];
const sigChanged = (a: Float32Array, b: Float32Array) => a.some((v, k) => Math.abs(v - b[k]) > SIG_EPS[k]);

export class TerrainRenderer {
  readonly view = new Container();
  readonly chunksX: number;
  readonly chunksY: number;
  /** detail chunks painted so far (for stats) */
  painted = 0;

  private readonly world: WorldData;
  private readonly water: Uint8Array; // 1 = water tile (ocean or lake)
  private readonly shade: Float32Array;
  /** 1 where every tile within 2 tiles has the same biome: the border warp can be skipped */
  private readonly uniform: Uint8Array;
  private cleared: Uint8Array;
  /** foot wear per tile from the sim: 0 none, 1 faint track, 2 trail, 3 path, 4 road (gravel, for carts) */
  private worn: Uint8Array;
  private overview!: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData; tex: Texture; sprite: Sprite };
  /** progressive overview repaint: next overview row, or -1 when idle */
  private ovCursor = -1;
  private ovSig: Float32Array | null = null;
  private nature: NatureSnapshot | null = null;
  /** newest snapshot from the sim, adopted when no refresh is in progress */
  private incoming: NatureSnapshot | null = null;
  /** a refresh repaints every chunk in view from one snapshot, then swaps them all at once */
  private refreshing = false;
  private pending = new Map<number, Texture>();
  /** smoothed river polyline point per river tile (NaN elsewhere) */
  private rpx!: Float32Array;
  private rpy!: Float32Array;
  /** year phase and season temperature offset of the current nature snapshot */
  private phase = 0.2;
  private seasonOff = 0;
  private readonly detail = new Container();
  private chunks = new Map<number, Chunk>();
  private queue: number[] = [];
  private frame = 0;
  private viewKey = '';
  private detailOn = false;

  constructor(world: WorldData) {
    this.world = world;
    const { width, height } = world;
    this.chunksX = Math.ceil(width / CHUNK);
    this.chunksY = Math.ceil(height / CHUNK);
    this.cleared = new Uint8Array(width * height);
    this.worn = new Uint8Array(width * height);
    this.water = new Uint8Array(width * height);
    for (let i = 0; i < this.water.length; i++) this.water[i] = isWater(world.biome[i]) ? 1 : 0;
    this.shade = this.computeHillshade();
    this.uniform = this.computeUniform();
    this.computeRiverPath();
    this.initOverview();
    this.paintOverviewRows(0, this.overview.canvas.height);
    this.finishOverview();
    this.view.addChild(this.detail);
  }

  /** New ecology snapshot (daily). Adopted between refreshes, see adoptNature(). */
  setNature(n: NatureSnapshot) {
    this.incoming = n;
  }

  /**
   * Switch to the newest snapshot. If anything in view (or the island overall) now looks
   * different, every chunk in view is repainted from this one snapshot and they are all
   * swapped in together — never a patchwork of different days. Chunks out of view are
   * dropped (repainted when seen); the overview refreshes in the background.
   */
  private adoptNature() {
    const n = this.incoming!;
    this.incoming = null;
    const first = !this.nature;
    this.nature = n;
    this.phase = (n.day / DAYS_PER_YEAR) % 1;
    this.seasonOff = seasonTemp(this.phase) + (n.cold ?? 0);
    let changed = first;
    for (const [k, c] of this.chunks) if (!c.sig || sigChanged(c.sig, this.chunkSig(k))) changed = true;
    const g = this.globalSig();
    if (!this.ovSig || sigChanged(this.ovSig, g)) { this.ovSig = g; this.ovCursor = 0; changed = true; }
    if (!changed) return;
    for (const [k, c] of [...this.chunks]) {
      if (c.lastSeen === this.frame && this.detailOn) c.dirty = true;
      else { c.sprite.destroy(); c.tex.destroy(true); this.chunks.delete(k); }
    }
    this.refreshing = true;
    this.viewKey = ''; // re-plan (dirty chunks join the queue)
  }

  /** True when every chunk the current view needs has been painted and swapped in. */
  get done() { return this.queue.length === 0 && !this.refreshing && !this.incoming; }

  /**
   * Tell the renderer what the camera sees (world px) — call every frame; cheap when unchanged.
   * Below DETAIL_ZOOM only the overview shows.
   */
  setView(x0: number, y0: number, x1: number, y1: number, zoom: number) {
    this.frame++;
    const on = zoom >= DETAIL_ZOOM;
    const S = CHUNK * TILE;
    const cx0 = Math.max(0, Math.floor(x0 / S) - 1), cy0 = Math.max(0, Math.floor(y0 / S) - 1);
    const cx1 = Math.min(this.chunksX - 1, Math.floor(x1 / S) + 1), cy1 = Math.min(this.chunksY - 1, Math.floor(y1 / S) + 1);
    const key = on ? `${cx0},${cy0},${cx1},${cy1}` : 'off';
    if (on) for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = this.chunks.get(cy * this.chunksX + cx);
      if (c) c.lastSeen = this.frame;
    }
    if (key === this.viewKey) return;
    this.viewKey = key;
    this.detailOn = on;
    this.detail.visible = on;
    if (!on) { this.queue = []; return; }

    const midX = (x0 + x1) / 2 / S - 0.5, midY = (y0 + y1) / 2 / S - 0.5;
    const want: number[] = [];
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const k = cy * this.chunksX + cx;
      const c = this.chunks.get(k);
      if (!c || c.dirty) want.push(k);
    }
    // missing chunks first (they show the blurry overview), then stale ones; nearest first
    const cost = (k: number) => (this.chunks.has(k) ? 1000 : 0) +
      Math.hypot((k % this.chunksX) - midX, Math.floor(k / this.chunksX) - midY);
    want.sort((a, b) => cost(a) - cost(b));
    this.queue = want;
    this.evict();
  }

  /** Paint queued chunks within a time budget (call every frame). */
  update(budgetMs = 10) {
    const t0 = performance.now();
    if (this.incoming && !this.refreshing) this.adoptNature();
    if (this.detailOn) {
      while (this.queue.length && performance.now() - t0 < budgetMs) this.paint(this.queue.shift()!);
    }
    if (this.refreshing && this.queue.length === 0) { // all repainted: swap together
      for (const [k, tex] of this.pending) {
        const c = this.chunks.get(k);
        if (!c) { tex.destroy(true); continue; }
        c.sprite.texture = tex;
        c.tex.destroy(true);
        c.tex = tex;
      }
      this.pending.clear();
      this.refreshing = false;
    }
    // background overview refresh: a band of rows per frame, uploaded once at the end
    if (this.ovCursor >= 0) {
      const H = this.overview.canvas.height;
      const until = t0 + Math.max(3, budgetMs - (performance.now() - t0));
      while (this.ovCursor < H && performance.now() < until) {
        const next = Math.min(H, this.ovCursor + 16);
        this.paintOverviewRows(this.ovCursor, next);
        this.ovCursor = next;
      }
      if (this.ovCursor >= H) { this.finishOverview(); this.ovCursor = -1; }
    }
  }

  /** Paint everything the view needs now (tests/screenshots). */
  paintAll() { while (this.queue.length) this.paint(this.queue.shift()!); }

  /** Mark tiles as cleared ground (no plants, trodden dirt) — e.g. under a settlement. */
  setCleared(mask: Uint8Array) {
    const { width } = this.world;
    const dirty = new Set<number>();
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== this.cleared[i]) dirty.add(Math.floor(((i / width) | 0) / CHUNK) * this.chunksX + Math.floor((i % width) / CHUNK));
    }
    this.cleared = mask;
    this.invalidate(dirty);
  }

  /** Trails and paths worn by feet, and roads (list of tile * 8 + level). Repaints only chunks that changed. */
  setPaths(list: number[]) {
    const { width, height } = this.world;
    const next = new Uint8Array(width * height);
    for (const v of list) next[v >> 3] = v & 7;
    const dirty = new Set<number>();
    const mark = (i: number) => {
      const tx = i % width, ty = (i / width) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = tx + dx, y = ty + dy;
        if (x >= 0 && y >= 0 && x < width && y < height) dirty.add(Math.floor(y / CHUNK) * this.chunksX + Math.floor(x / CHUNK));
      }
    };
    for (const v of list) if (this.worn[v >> 3] !== (v & 7)) mark(v >> 3);
    for (let i = 0; i < this.worn.length; i++) if (this.worn[i] && !next[i]) mark(i);
    this.worn = next;
    if (dirty.size) this.invalidate(dirty);
  }

  /** Worn neighbours a tile's trail runs to: the (up to) two most worn, so trails branch, not mesh. */
  private trailPicks(tx: number, ty: number): number[] {
    const { width, height } = this.world;
    const c: [number, number][] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = tx + dx, y = ty + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const j = y * width + x;
      if (this.worn[j]) c.push([j, this.worn[j] + hash2(x, y, 93) * 0.9 - (dx && dy ? 0.2 : 0)]);
    }
    c.sort((a, b) => b[1] - a[1]);
    return c.slice(0, 2).map((e) => e[0]);
  }

  /** Per-pixel trail strength in a chunk (0..1): jittered lines between worn tiles' centres. */
  private trailMask(gx0: number, gy0: number, size: number, tx0: number, ty0: number, tx1: number, ty1: number): Float32Array | null {
    const w = this.world;
    let any = false;
    for (let ty = ty0; ty <= ty1 && !any; ty++) for (let tx = tx0; tx <= tx1; tx++) if (this.worn[ty * w.width + tx]) { any = true; break; }
    if (!any) return null;
    const mask = new Float32Array(size * size);
    const ctr = (j: number): [number, number] => {
      const x = j % w.width, y = (j / w.width) | 0;
      return [x * TILE + 8 + (hash2(x, y, 91) - 0.5) * 7, y * TILE + 8 + (hash2(x, y, 92) - 0.5) * 7];
    };
    // strength above 1 marks a road (gravel, with a darker edge); roads keep a straighter line
    const HW = [0, 0.9, 1.5, 2.3, 3.4], STR = [0, 0.4, 0.7, 0.95, 2];
    const seg = (a: [number, number], b: [number, number], lvl: number) => {
      const hw = HW[lvl], r = hw + 1.5;
      const lx0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r - gx0)), lx1 = Math.min(size - 1, Math.ceil(Math.max(a[0], b[0]) + r - gx0));
      const ly0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r - gy0)), ly1 = Math.min(size - 1, Math.ceil(Math.max(a[1], b[1]) + r - gy0));
      const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1;
      for (let ly = ly0; ly <= ly1; ly++) for (let lx = lx0; lx <= lx1; lx++) {
        const px = lx + gx0 + 0.5, py = ly + gy0 + 0.5;
        const t = Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / L2));
        const d = Math.hypot(px - a[0] - vx * t, py - a[1] - vy * t) + (hash2(lx + gx0, ly + gy0, 94) - 0.5) * (lvl === 4 ? 0.5 : 1.2);
        const v = d < hw ? STR[lvl] : d < hw + 1 ? (lvl === 4 ? 1.5 : STR[lvl] * 0.35) : 0;
        const o = ly * size + lx;
        if (v > mask[o]) mask[o] = v;
      }
    };
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const j = ty * w.width + tx, lv = this.worn[j];
      if (!lv) continue;
      const picks = this.trailPicks(tx, ty);
      let linked = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = tx + dx, y = ty + dy;
        if ((!dx && !dy) || x < 0 || y < 0 || x >= w.width || y >= w.height) continue;
        const n = y * w.width + x;
        if (!this.worn[n]) continue;
        if (!picks.includes(n) && !this.trailPicks(x, y).includes(j)) continue;
        linked = true;
        if (n > j) seg(ctr(j), ctr(n), Math.min(lv, this.worn[n]));
      }
      if (!linked && lv >= 2) seg(ctr(j), ctr(j), lv);
    }
    return mask;
  }

  /** Repaint these chunks (ids = cy * chunksX + cx): dropped now, repainted when in view. */
  invalidate(chunkIds: Iterable<number>) {
    for (const k of chunkIds) {
      const c = this.chunks.get(k);
      if (!c) continue;
      c.sprite.destroy();
      c.tex.destroy(true);
      this.chunks.delete(k);
    }
    this.viewKey = ''; // re-plan on the next setView
  }

  destroy() {
    for (const c of this.chunks.values()) c.tex.destroy(true);
    for (const t of this.pending.values()) t.destroy(true);
    this.overview.tex.destroy(true);
    this.view.destroy({ children: true });
  }

  // ── bookkeeping ─────────────────────────────────────────────────────────────

  private evict() {
    if (this.chunks.size <= MAX_CHUNKS) return;
    const old = [...this.chunks.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen);
    for (const [k, c] of old) {
      if (this.chunks.size <= MAX_CHUNKS) break;
      if (c.lastSeen === this.frame) continue; // in view
      c.sprite.destroy();
      c.tex.destroy(true);
      this.chunks.delete(k);
    }
  }

  private paint(k: number) {
    const cx = k % this.chunksX, cy = Math.floor(k / this.chunksX);
    const canvas = this.paintChunk(cx, cy);
    const tex = Texture.from(canvas);
    tex.source.scaleMode = 'nearest';
    const sig = this.nature ? this.chunkSig(k) : null;
    const old = this.chunks.get(k);
    if (old) { // repaint: held back until the whole view is repainted, then swapped together
      this.pending.get(k)?.destroy(true);
      this.pending.set(k, tex);
      old.sig = sig;
      old.dirty = false;
      old.lastSeen = this.frame;
    } else {
      const sprite = new Sprite(tex);
      sprite.position.set(cx * CHUNK * TILE, cy * CHUNK * TILE);
      this.detail.addChild(sprite);
      this.chunks.set(k, { sprite, tex, lastSeen: this.frame, sig, dirty: false });
    }
    this.painted++;
    this.evict();
  }

  /** What a chunk looks like, coarsely: mean vigor, snow, grass, trees, shrub, berries, leaf stage, ice. */
  private chunkSig(k: number): Float32Array {
    const w = this.world, n = this.nature!;
    const cx = k % this.chunksX, cy = Math.floor(k / this.chunksX);
    const out = new Float32Array(10);
    let cnt = 0, temp = 0, frozen = 0, flood = 0, char = 0;
    for (let y = cy * CHUNK; y < Math.min(w.height, (cy + 1) * CHUNK); y++) {
      for (let x = cx * CHUNK; x < Math.min(w.width, (cx + 1) * CHUNK); x++) {
        const i = y * w.width + x;
        if (w.biome[i] === Biome.Lake && w.temperature[i] + this.seasonOff < 0.07) frozen++;
        if (this.water[i]) continue;
        out[0] += n.vigor[i]; out[1] += n.snow[i]; out[2] += n.grass[i]; out[3] += n.trees[i]; out[4] += n.shrub[i]; out[5] += n.berries[i];
        if (n.flood) flood += n.flood[i];
        if (n.char) char += n.char[i];
        temp += w.temperature[i];
        cnt++;
      }
    }
    for (let j = 0; j < 6; j++) out[j] /= Math.max(1, cnt) * 255;
    out[6] = leafStage(this.phase, cnt ? temp / cnt : 0.5);
    out[7] = frozen;
    out[8] = flood / (Math.max(1, cnt) * 255);
    out[9] = (char / (Math.max(1, cnt) * 255)) * 8; // a small burn shows
    return out;
  }

  private globalSig(): Float32Array {
    const n = this.nature!, out = new Float32Array(9);
    let cnt = 0;
    for (let i = 0; i < n.vigor.length; i += 7) {
      if (this.water[i]) continue;
      out[0] += n.vigor[i]; out[1] += n.snow[i]; out[2] += n.grass[i]; out[3] += n.trees[i]; out[4] += n.shrub[i]; out[5] += n.berries[i];
      cnt++;
    }
    for (let j = 0; j < 6; j++) out[j] /= Math.max(1, cnt) * 255;
    if (n.flood) { let f = 0; for (let i = 0; i < n.flood.length; i += 7) f += n.flood[i]; out[8] = f / (Math.max(1, cnt) * 255); }
    out[6] = leafStage(this.phase, 0.5);
    out[7] = Math.round(this.seasonOff * 20);
    return out;
  }

  // ── shared pixel functions (global pixel coords) ───────────────────────────

  private computeUniform(): Uint8Array {
    const { width, height, biome } = this.world;
    const N = width * height;
    // rows first: same biome within ±2 horizontally; then columns over that
    const row = new Uint8Array(N), out = new Uint8Array(N);
    for (let y = 0; y < height; y++) for (let x = 2; x < width - 2; x++) {
      const i = y * width + x, b = biome[i];
      row[i] = biome[i - 2] === b && biome[i - 1] === b && biome[i + 1] === b && biome[i + 2] === b ? 1 : 0;
    }
    for (let y = 2; y < height - 2; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x, b = biome[i];
      let ok = 1;
      for (let d = -2; d <= 2 && ok; d++) { const j = i + d * width; if (!row[j] || biome[j] !== b) ok = 0; }
      out[i] = ok;
    }
    return out;
  }

  private computeHillshade(): Float32Array {
    const { width, height, elevation } = this.world;
    const s = new Float32Array(width * height).fill(1);
    for (let y = 1; y < height; y++) {
      for (let x = 1; x < width; x++) {
        const i = y * width + x;
        if (this.water[i]) continue;
        const d = elevation[i] - elevation[i - width - 1];
        s[i] = 1 + Math.max(-0.16, Math.min(0.16, d * 7));
      }
    }
    return s;
  }

  /** Bilinear hillshade at a pixel, so relief is smooth instead of blocky. */
  private shadeAt(gx: number, gy: number): number {
    const { width, height } = this.world;
    const fx = gx / TILE - 0.5, fy = gy / TILE - 0.5;
    const x0 = Math.max(0, Math.min(width - 1, Math.floor(fx))), y0 = Math.max(0, Math.min(height - 1, Math.floor(fy)));
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
    const s = this.shade;
    const a = s[y0 * width + x0] * (1 - tx) + s[y0 * width + x1] * tx;
    const b = s[y1 * width + x0] * (1 - tx) + s[y1 * width + x1] * tx;
    return a * (1 - ty) + b * ty;
  }

  /** Bilinear base temperature at a pixel. */
  private tempAt(gx: number, gy: number): number { return this.bilinear(this.world.temperature, gx, gy); }

  /** Bilinear elevation at a pixel. */
  private elevAt(gx: number, gy: number): number { return this.bilinear(this.world.elevation, gx, gy); }

  private bilinear(field: Float32Array, gx: number, gy: number): number {
    const { width, height } = this.world;
    const elevation = field;
    const fx = Math.max(0, gx / TILE - 0.5), fy = Math.max(0, gy / TILE - 0.5);
    const x0 = Math.min(width - 1, Math.floor(fx)), y0 = Math.min(height - 1, Math.floor(fy));
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const a = elevation[y0 * width + x0] * (1 - tx) + elevation[y0 * width + x1] * tx;
    const b = elevation[y1 * width + x0] * (1 - tx) + elevation[y1 * width + x1] * tx;
    return a * (1 - ty) + b * ty;
  }

  /**
   * How "land" a pixel is: 0 = open water, 1 = solid land, the shoreline at 0.5.
   * Interpolated between tile centres (so corners round off) plus noise (so edges wiggle).
   */
  private landness(gx: number, gy: number): number {
    const { width, height } = this.world;
    const fx = gx / TILE - 0.5, fy = gy / TILE - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const L = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : 1 - this.water[y * width + x]);
    const a = L(x0, y0), b = L(x0 + 1, y0), c = L(x0, y0 + 1), d = L(x0 + 1, y0 + 1);
    if (a === b && b === c && c === d) return a;
    const tx = fx - x0, ty = fy - y0;
    const v = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    return v + (vnoise(gx, gy, 5, 77) - 0.5) * 0.4 + (hash2(gx, gy, 78) - 0.5) * 0.05;
  }

  /** Land biome to paint at a land pixel: domain-warped lookup so borders wander. */
  private landBiomeAt(gx: number, gy: number): Biome {
    const { width, height, biome } = this.world;
    const tx = gx >> 4, ty = gy >> 4;
    if (this.uniform[ty * width + tx]) return biome[ty * width + tx] as Biome;
    // two scales of warp: broad bulges plus a ragged fringe, enough to hide 16 px tiles
    const wx = (gx + (vnoise(gx, gy, 40, 11) - 0.5) * 34 + (vnoise(gx, gy, 9, 13) - 0.5) * 10) >> 4;
    const wy = (gy + (vnoise(gx, gy, 40, 12) - 0.5) * 34 + (vnoise(gx, gy, 9, 14) - 0.5) * 10) >> 4;
    if (wx >= 0 && wy >= 0 && wx < width && wy < height && !this.water[wy * width + wx]) return biome[wy * width + wx] as Biome;
    const i = ty * width + tx;
    if (!this.water[i]) return biome[i] as Biome;
    // a land pixel inside a water tile: borrow the nearest land neighbour
    const lx = (gx & 15) < 8 ? -1 : 1, ly = (gy & 15) < 8 ? -1 : 1;
    for (const [dx, dy] of [[lx, 0], [0, ly], [lx, ly], [-lx, 0], [0, -ly]]) {
      const x = tx + dx, y = ty + dy;
      if (x >= 0 && y >= 0 && x < width && y < height && !this.water[y * width + x]) return biome[y * width + x] as Biome;
    }
    return Biome.Beach;
  }

  /** Water biome at a water pixel (its own tile, or the nearest water neighbour). */
  private waterBiomeAt(gx: number, gy: number): Biome {
    const { width, height, biome } = this.world;
    const tx = gx >> 4, ty = gy >> 4;
    const i = ty * width + tx;
    if (this.water[i]) return biome[i] as Biome;
    const lx = (gx & 15) < 8 ? -1 : 1, ly = (gy & 15) < 8 ? -1 : 1;
    for (const [dx, dy] of [[lx, 0], [0, ly], [lx, ly], [-lx, 0], [0, -ly], [-lx, -ly]]) {
      const x = tx + dx, y = ty + dy;
      if (x >= 0 && y >= 0 && x < width && y < height && this.water[y * width + x]) return biome[y * width + x] as Biome;
    }
    return Biome.Shallows;
  }

  /** Bilinear nature field (0..1) at a pixel. */
  private natAt(f: Uint8Array, gx: number, gy: number): number {
    const { width, height } = this.world;
    const fx = Math.max(0, gx / TILE - 0.5), fy = Math.max(0, gy / TILE - 0.5);
    const x0 = Math.min(width - 1, Math.floor(fx)), y0 = Math.min(height - 1, Math.floor(fy));
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const a = f[y0 * width + x0] * (1 - tx) + f[y0 * width + x1] * tx;
    const b = f[y1 * width + x0] * (1 - tx) + f[y1 * width + x1] * tx;
    return (a * (1 - ty) + b * ty) / 255;
  }

  /** Flood water at a pixel: muddy, shallow, ragged at the edge; null where dry. */
  private floodAt(gx: number, gy: number, under: RGB): RGB | null {
    const n = this.nature;
    if (!n || !n.flood) return null;
    // warp where the field is sampled so the waterline meanders instead of following tile steps
    const wx = gx + (vnoise(gx, gy, 26, 134) - 0.5) * 30, wy = gy + (vnoise(gx, gy, 26, 135) - 0.5) * 30;
    const { width, height } = this.world;
    const tx = Math.max(0, Math.min(width - 1, wx >> 4)), ty = Math.max(0, Math.min(height - 1, wy >> 4));
    if (!n.flood[ty * width + tx] && !this.world.floodplain[ty * width + tx]) return null;
    const v = this.natAt(n.flood, Math.max(0, wx), Math.max(0, wy)) + (vnoise(gx, gy, 7, 133) - 0.5) * 0.14;
    if (v < 0.2) return null;
    const deep = Math.min(1, (v - 0.2) / 0.55);
    // silty water over drowned ground: the edge is a wet brown fringe, open water a dull olive-grey
    const silt: RGB = [112, 104, 78], water: RGB = [84, 104, 104];
    let c = mix(mix(under, silt, 0.7), mix(silt, water, deep), Math.min(1, (v - 0.2) / 0.08));
    if (v < 0.24) c = mix(under, [92, 82, 58], 0.6); // mud line
    else if (deep > 0.3 && hash2(gx >> 2, gy, 132) > 0.95) c = mix(c, [176, 188, 182], 0.3); // ripples
    return c;
  }

  /** Season and ecology on the ground: snow cover, dormant/dry browning, grazed bare patches. */
  /** Steepness 0..1 at a pixel (terrain classes interpolated, with a ragged edge). */
  private steepAt(gx: number, gy: number): number {
    const { width, height, terrain } = this.world;
    const fx = gx / TILE - 0.5, fy = gy / TILE - 0.5;
    const x0 = Math.max(0, Math.min(width - 1, Math.floor(fx))), y0 = Math.max(0, Math.min(height - 1, Math.floor(fy)));
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const a = terrain[y0 * width + x0], b = terrain[y0 * width + x1], c = terrain[y1 * width + x0], d = terrain[y1 * width + x1];
    if (a + b + c + d === 0) return 0;
    const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
    const v = ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty) / 3;
    return v + (vnoise(gx, gy, 6, 160) - 0.5) * 0.25;
  }

  /**
   * Steep ground and cliffs: rock shows through. Cliff faces that drop toward the viewer
   * (downhill to the south, in this 3/4 view) get dark vertical streaks; tops stay lighter.
   * Returns null when the pixel isn't steep (the normal ground colour stands).
   */
  private rockAt(gx: number, gy: number, l: number, col: RGB): RGB | null {
    const st = this.steepAt(gx, gy);
    if (st < 0.5) return null;
    let rock = this.groundColor(Biome.Mountain, gx, gy, l);
    if (st < 0.72) { // steep: rocky ground with scree among the soil
      return hash2(gx, gy, 161) < 0.12 ? BIOMES[Biome.Mountain].palette[2] : mix(col, rock, 0.45);
    }
    const drop = this.elevAt(gx, gy) - this.elevAt(gx, gy + 10);
    if (drop > 0.01) { // a face we look at: darker, streaked
      const streak = (vnoise(gx * 3, gy * 0.4, 6, 162) - 0.5) * 0.25;
      const f = 0.72 + streak;
      rock = [rock[0] * f, rock[1] * f, rock[2] * f * 1.03];
      if (hash2(gx >> 1, gy, 163) < 0.04) rock = COLORS.crack;
    } else rock = mix(rock, BIOMES[Biome.Mountain].palette[2], 0.25); // ledge tops catch light
    return rock;
  }

  /** Patchy snow cover over a ground colour; `factor` < 1 for trampled ground. */
  private snowOver(col: RGB, gx: number, gy: number, factor = 1): RGB {
    const n = this.nature;
    if (!n) return col;
    const snow = this.natAt(n.snow, gx, gy) * factor;
    if (snow > 0.03) {
      const v = vnoise(gx, gy, 11, 120) * 0.6 + vnoise(gx, gy, 4, 124) * 0.28 + hash2(gx, gy, 121) * 0.12;
      if (v < snow * 1.7) return hash2(gx >> 1, gy >> 1, 122) < 0.12 ? COLORS.snowShadow : SNOW_COL;
    }
    return col;
  }

  /** How "cleared" a pixel is (settlement ground), interpolated with a ragged edge; > 0.5 = cleared. */
  private clearedAt(gx: number, gy: number): number {
    const { width, height } = this.world;
    const fx = gx / TILE - 0.5, fy = gy / TILE - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const C = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : this.cleared[y * width + x]);
    const a = C(x0, y0), b = C(x0 + 1, y0), c = C(x0, y0 + 1), d = C(x0 + 1, y0 + 1);
    if (a === b && b === c && c === d) return a;
    const tx = fx - x0, ty = fy - y0;
    const v = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    return v + (vnoise(gx, gy, 6, 140) - 0.5) * 0.5 + (hash2(gx, gy, 141) - 0.5) * 0.12;
  }

  private natureGround(col: RGB, b: Biome, gx: number, gy: number): RGB {
    const n = this.nature;
    if (!n || b === Biome.Snow) return col;
    const snowy = this.snowOver(col, gx, gy);
    if (snowy !== col) return snowy;
    const grassy = GRASSY[b] ?? 0;
    if (grassy > 0) {
      const dorm = (1 - this.natAt(n.vigor, gx, gy)) * grassy;
      col = mix(col, straw(col), Math.min(1, dorm * 0.85));
    }
    // leaf litter under deciduous canopy from autumn until spring
    if (b === Biome.Forest || b === Biome.Woodland) {
      const stage = leafStage(this.phase, this.world.temperature[(gy >> 4) * this.world.width + (gx >> 4)]);
      if (stage >= 1 && stage <= 3) {
        const amount = (stage === 1 ? 0.25 : stage === 2 ? 0.55 : 0.3) * this.natAt(n.trees, gx, gy);
        const r = hash2(gx >> 1, gy >> 1, 125);
        if (r < amount) {
          if (stage === 3) col = mix(LEAF.litter, col, r < amount * 0.5 ? 0.15 : 0.5); // old, sodden leaves
          else col = r < amount * 0.3 ? LEAF.orange[1] : r < amount * 0.6 ? LEAF.brown[1] : LEAF.yellow[2];
        }
      }
    }
    const cap = BIOME_CAPACITY[b];
    if (cap && cap[0] > 0.3) {
      const g = this.natAt(n.grass, gx, gy) / cap[0];
      if (g < 0.5 && hash2(gx >> 1, gy >> 1, 123) < (0.5 - g) * 1.6) col = mix(COLORS.dirt[1], col, 0.25);
    }
    // charred ground after a fire: black ash, patchy at the edges, greening as it fades
    if (n.char) {
      const ch = this.natAt(n.char, gx, gy);
      if (ch > 0.04) {
        const v = vnoise(gx, gy, 5, 170) * 0.5 + hash2(gx, gy, 171) * 0.5;
        if (v < ch * 1.5) col = mix(col, hash2(gx >> 1, gy >> 1, 172) < 0.12 ? ASH_GREY : ASH_BLACK, Math.min(0.92, 0.4 + ch * 0.6));
      }
    }
    return col;
  }

  /** Ground colour of a land pixel (before shading), with each biome's own texture. */
  private groundColor(b: Biome, gx: number, gy: number, l: number): RGB {
    const pal = BIOMES[b].palette;
    const grain = 0.16;
    const r = hash2(gx >> 1, gy >> 1, 1) * 0.7 + hash2(gx, gy, 3) * 0.3;
    let col: RGB = r < grain ? pal[0] : r > 1 - grain ? pal[2] : pal[1];
    switch (b) {
      case Biome.Badlands: { // layered strata following the contours
        const band = Math.floor(this.elevAt(gx, gy) * 700 + vnoise(gx, gy, 18, 5) * 2.2) % 3;
        col = pal[band];
        if (hash2(gx, gy, 31) < 0.08) col = pal[(band + 1) % 3];
        break;
      }
      case Biome.Dunes:
      case Biome.Desert: { // wind ripples
        const ph = (gx * 0.55 + gy + vnoise(gx, gy, 18, 6) * 9) % (b === Biome.Dunes ? 6 : 9);
        if (ph < 1) col = COLORS.ripple;
        else if (ph < 2) col = pal[0];
        break;
      }
      case Biome.Bog:
      case Biome.Marsh: { // small pools of standing water
        const v = vnoise(gx, gy, b === Biome.Bog ? 9 : 7, 7);
        if (v > (b === Biome.Bog ? 0.7 : 0.76)) col = v > 0.8 ? COLORS.pool[1] : COLORS.pool[0];
        break;
      }
      case Biome.Mountain:
      case Biome.Cliffs: { // faceted rock: emboss a noise field, lit from the top-left
        const e = (vnoise(gx, gy, 10, 9) - vnoise(gx - 2, gy - 2, 10, 9)) * 1.1
          + (vnoise(gx, gy, 4, 10) - vnoise(gx - 1, gy - 1, 4, 10)) * 0.3;
        const f = 1 - e;
        col = [col[0] * f, col[1] * f, col[2] * f];
        if (e > 0.32 && hash2(gx, gy, 34) < 0.5) col = COLORS.crack;
        break;
      }
      case Biome.Heath:
        if (hash2(gx, gy, 32) < 0.05) col = [142, 106, 154];
        break;
      case Biome.Tundra:
        if (hash2(gx, gy, 33) < 0.03) col = [200, 192, 160];
        break;
    }
    // broad light/dark patches (meadow vs hollow) so big areas aren't flat sheets
    if (b !== Biome.Snow) {
      const tone = 1 + (vnoise(gx, gy, 56, 90) - 0.5) * 0.16 + (vnoise(gx, gy, 14, 91) - 0.5) * 0.08;
      col = [col[0] * tone, col[1] * tone, col[2] * tone];
    }
    // damp edge along water: wet sand on beaches, darker earth elsewhere
    if (l < 0.6) {
      if (b === Biome.Beach || b === Biome.Dunes) col = COLORS.wetSand;
      else col = [col[0] * 0.82, col[1] * 0.82, col[2] * 0.8];
    }
    return col;
  }

  private waterColor(b: Biome, gx: number, gy: number, l: number): RGB {
    if (b === Biome.Lake && this.nature) {
      const t = this.tempAt(gx, gy) + this.seasonOff;
      if (t < 0.07 + (vnoise(gx, gy, 12, 130) - 0.5) * 0.03) { // frozen: ice with cracks
        const v = vnoise(gx, gy, 9, 131);
        return Math.abs(v - 0.5) < 0.02 ? ICE[1] : hash2(gx >> 1, gy >> 1, 132) < 0.1 ? ICE[2] : ICE[0];
      }
    }
    if (b === Biome.DeepOcean || b === Biome.Ocean || b === Biome.Shallows) {
      // depth bands from interpolated elevation, not per tile: smooth contours, no steps
      const e = this.elevAt(gx, gy) + (vnoise(gx, gy, 10, 133) - 0.5) * 0.012;
      b = e < SEA_LEVEL - 0.15 ? Biome.DeepOcean : e < SEA_LEVEL - 0.045 ? Biome.Ocean : Biome.Shallows;
    }
    const pal = BIOMES[b].palette;
    const r = hash2(gx >> 1, gy >> 1, 1) * 0.7 + hash2(gx, gy, 3) * 0.3;
    let col: RGB = r < 0.06 ? pal[0] : r > 0.94 ? pal[2] : pal[1];
    const ocean = isOcean(b);
    if (ocean && b !== Biome.Reef && hash2(gx >> 2, gy, 2) < 0.02 && (gx & 3) < 3) col = pal[2]; // wave dashes
    if (b === Biome.Reef && hash2(gx >> 1, gy >> 1, 13) < 0.07) col = COLORS.coral[Math.floor(hash2(gx >> 1, gy >> 1, 14) * 4)];
    if (l > 0.3) { // near the shore: lighter, and foam on the sea
      if (ocean && l > 0.42 && hash2(gx, gy, 15) < 0.75) col = COLORS.foam;
      else col = pal[2];
    }
    return col;
  }

  // ── overview (whole map, OVERVIEW_PX per tile) ─────────────────────────────

  private initOverview() {
    const w = this.world;
    const canvas = document.createElement('canvas');
    canvas.width = w.width * OVERVIEW_PX;
    canvas.height = w.height * OVERVIEW_PX;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(canvas.width, canvas.height);
    const tex = Texture.from(canvas);
    tex.source.scaleMode = 'nearest';
    const sprite = new Sprite(tex);
    sprite.scale.set(TILE / OVERVIEW_PX);
    this.view.addChild(sprite);
    this.overview = { canvas, ctx, img, tex, sprite };
  }

  private finishOverview() {
    // rivers: the same smoothed centrelines as the detail view, scaled down
    const w = this.world, { img, canvas } = this.overview, px = img.data, k = OVERVIEW_PX / TILE;
    const [rr, rg, rb] = COLORS.river[1];
    for (let i = 0; i < w.biome.length; i++) {
      if (!w.river[i]) continue;
      this.riverCurves(i, (x, y, r) => {
        const ox = x * k, oy = y * k, rad = Math.max(0.55, r * k * 1.1);
        for (let py = Math.floor(oy - rad); py <= Math.ceil(oy + rad); py++) {
          for (let qx = Math.floor(ox - rad); qx <= Math.ceil(ox + rad); qx++) {
            if (qx < 0 || py < 0 || qx >= canvas.width || py >= canvas.height) continue;
            if ((qx + 0.5 - ox) ** 2 + (py + 0.5 - oy) ** 2 > rad * rad) continue;
            const o = (py * canvas.width + qx) * 4;
            px[o] = rr; px[o + 1] = rg; px[o + 2] = rb;
          }
        }
      });
    }
    this.overview.ctx.putImageData(this.overview.img, 0, 0);
    this.overview.tex.source.update();
  }

  private paintOverviewRows(oy0: number, oy1: number) {
    const w = this.world;
    const P = OVERVIEW_PX, step = TILE / P;
    const { canvas, img } = this.overview;
    const px = img.data;
    for (let oy = oy0; oy < oy1; oy++) {
      for (let ox = 0; ox < canvas.width; ox++) {
        const gx = Math.floor((ox + 0.5) * step), gy = Math.floor((oy + 0.5) * step);
        const tx = (ox / P) | 0, ty = (oy / P) | 0;
        const i = ty * w.width + tx;
        const l = this.landness(gx, gy);
        let col: RGB;
        let shade = 1;
        if (l >= 0.5) {
          const b = this.landBiomeAt(gx, gy);
          col = this.natureGround(this.groundColor(b, gx, gy, l), b, gx, gy);
          const rock = this.rockAt(gx, gy, l, col);
          if (rock) col = rock;
          if (this.clearedAt(gx, gy) > 0.5) col = this.snowOver(COLORS.dirt[1], gx, gy, 0.75);
          const fo = this.nature?.flood ? this.nature.flood[i] / 255 : 0;
          if (fo > 0.15) col = mix(col, [80, 104, 112], Math.min(0.85, 0.35 + fo * 0.6));
          shade = this.shadeAt(gx, gy);
          // plants as dots: a canopy pixel + its shadow
          const d = DECOR[b];
          const cx = ox & ~1, cy = oy & ~1, corner = (ox & 1) === (oy & 1);
          if (d && !this.cleared[i] && corner && hash2(cx, cy, 40) < d.density * d.spots * 0.3 * this.clump(d, gx, gy)) {
            const p = this.pickPlant(d, hash2(cx, cy, 41));
            const look = this.plantLook(p, i, tx, ty, 0);
            if (look.ratio >= hash2(cx, cy, 42)) {
              col = look.bare ? LEAF.twig : (ox & 1) === 0 ? (look.snowy ? SNOW_COL : look.colors[1]) : look.colors[2];
            }
          }
        } else {
          col = this.waterColor(this.waterBiomeAt(gx, gy), gx, gy, l);
        }
        const o = (oy * canvas.width + ox) * 4;
        px[o] = Math.min(255, col[0] * shade);
        px[o + 1] = Math.min(255, col[1] * shade);
        px[o + 2] = Math.min(255, col[2] * shade);
        px[o + 3] = 255;
      }
    }
  }

  /**
   * How a plant looks today on tile i: its seasonal colours, whether it's bare or snowy,
   * and `ratio` = its current cover / capacity (thins plants the ecology has thinned).
   */
  private plantLook(p: Plant, i: number, tx: number, ty: number, k: number) {
    const w = this.world, n = this.nature;
    const b = w.biome[i] as Biome;
    let colors = p.colors, accent = p.accent, bare = false, snowy = false, ratio = 1;
    if (!n) return { colors, accent, bare, snowy, ratio };
    const group = PLANT_GROUP[p.sprite];
    const cap = BIOME_CAPACITY[b];
    if (group !== -1 && cap && cap[group] > 0) {
      const f = group === 2 ? n.trees : group === 1 ? n.shrub : n.grass;
      ratio = Math.min(1, f[i] / 255 / (cap[group] * 0.85));
    }
    const base = w.temperature[i];
    const tropical = b === Biome.Rainforest || b === Biome.Mangrove || base > 0.62;
    if (DECIDUOUS.has(p.sprite) && !tropical) {
      const stage = leafStage(this.phase, base, (hash2(tx, ty, 90 + k) - 0.5) * 0.05);
      const pick = hash2(tx, ty, 94 + k);
      if (stage === 1 && pick < 0.5) colors = pick < 0.2 ? LEAF.yellow : pick < 0.35 ? LEAF.orange : LEAF.red;
      else if (stage === 2) colors = pick < 0.35 ? LEAF.yellow : pick < 0.65 ? LEAF.orange : pick < 0.85 ? LEAF.red : LEAF.brown;
      else if (stage === 3) bare = true;
      else if (stage === 4) colors = LEAF.bud;
    }
    if (group === 0) { // grasses brown with dormancy like the ground
      const dorm = 1 - n.vigor[i] / 255;
      colors = [mix(colors[0], straw(colors[0]), dorm), mix(colors[1], straw(colors[1]), dorm), mix(colors[2], straw(colors[2]), dorm)];
    }
    if (p.sprite === 'berryBush' && n.berries[i] < 40) accent = colors[1];
    snowy = n.snow[i] > 60 && !bare;
    return { colors, accent, bare, snowy, ratio };
  }

  /** Groves and clearings: scales plant density by a coarse noise. */
  private clump(d: { clumping: number }, gx: number, gy: number): number {
    const v = vnoise(gx, gy, 96, 42);
    return Math.max(0, 1 - d.clumping + d.clumping * 2 * v * v);
  }

  private pickPlant(d: { plants: Plant[] }, r: number): Plant {
    let total = 0;
    for (const p of d.plants) total += p.weight;
    let x = r * total;
    for (const p of d.plants) { x -= p.weight; if (x <= 0) return p; }
    return d.plants[d.plants.length - 1];
  }

  // ── detail chunk ───────────────────────────────────────────────────────────

  private paintChunk(cx: number, cy: number): HTMLCanvasElement {
    const w = this.world;
    const size = CHUNK * TILE;
    const gx0 = cx * size, gy0 = cy * size;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const px = img.data;
    const tx0 = Math.max(0, cx * CHUNK - 2), ty0 = Math.max(0, cy * CHUNK - 2);
    const tx1 = Math.min(w.width - 1, (cx + 1) * CHUNK + 1), ty1 = Math.min(w.height - 1, (cy + 1) * CHUNK + 1);

    const trails = this.trailMask(gx0, gy0, size, tx0, ty0, tx1, ty1);
    // 1. River mask: 1 = water, 2 = bank
    const river = new Uint8Array(size * size);
    const disc = (x: number, y: number, r: number, v: number) => {
      const lx0 = Math.max(0, Math.floor(x - r - gx0)), lx1 = Math.min(size - 1, Math.ceil(x + r - gx0));
      const ly0 = Math.max(0, Math.floor(y - r - gy0)), ly1 = Math.min(size - 1, Math.ceil(y + r - gy0));
      const r2 = r * r;
      for (let ly = ly0; ly <= ly1; ly++) {
        for (let lx = lx0; lx <= lx1; lx++) {
          const dx = lx + gx0 + 0.5 - x, dy = ly + gy0 + 0.5 - y;
          // water (1) always wins; a bank (2) only marks untouched pixels
          if (dx * dx + dy * dy <= r2 && (v === 1 || river[ly * size + lx] === 0)) river[ly * size + lx] = v;
        }
      }
    };
    const rx0 = Math.max(0, cx * CHUNK - 4), ry0 = Math.max(0, cy * CHUNK - 4);
    const rx1 = Math.min(w.width - 1, (cx + 1) * CHUNK + 3), ry1 = Math.min(w.height - 1, (cy + 1) * CHUNK + 3);
    for (let pass = 2; pass >= 1; pass--) {
      for (let ty = ry0; ty <= ry1; ty++) {
        for (let tx = rx0; tx <= rx1; tx++) {
          const i = ty * w.width + tx;
          if (!w.river[i]) continue;
          this.riverCurves(i, (x, y, r) => disc(x, y, pass === 2 ? r + 1.6 : r, pass));
        }
      }
    }

    // 2. Ground + water, per pixel
    const land = new Uint8Array(size * size);
    for (let ly = 0; ly < size; ly++) {
      for (let lx = 0; lx < size; lx++) {
        const gx = gx0 + lx, gy = gy0 + ly;
        const ti = (gy >> 4) * w.width + (gx >> 4);
        const l = this.landness(gx, gy);
        let col: RGB, shade = 1;
        const rv = river[ly * size + lx];
        if (l >= 0.5) {
          land[ly * size + lx] = rv === 1 ? 0 : 1;
          const b = this.landBiomeAt(gx, gy);
          // settlement ground: trodden dirt with a ragged edge, still snowed on (thinner: trampled)
          col = this.cleared[ti] || this.clearedAt(gx, gy) > 0.5
            ? (this.clearedAt(gx, gy) > 0.5 ? this.snowOver(COLORS.dirt[hash2(gx, gy, 46) < 0.3 ? 0 : 1], gx, gy, 0.75) : this.natureGround(this.groundColor(b, gx, gy, l), b, gx, gy))
            : this.natureGround(this.groundColor(b, gx, gy, l), b, gx, gy);
          const fw = rv === 0 ? this.floodAt(gx, gy, col) : null;
          if (fw) col = fw;
          const tv = trails && !fw ? trails[ly * size + lx] : 0;
          if (tv > 1 && rv === 0) col = this.snowOver(tv < 1.8 ? ROAD_EDGE : hash2(gx, gy, 96) < 0.18 ? ROAD_STONE : ROAD, gx, gy, 0.5);
          else if (tv > 0 && rv === 0) col = mix(col, this.snowOver(COLORS.dirt[hash2(gx, gy, 95) < 0.35 ? 0 : 1], gx, gy, 0.6), tv);
          // steep ground and cliffs: rock shows through (cliff faces hold only a little snow)
          const rock = this.rockAt(gx, gy, l, col);
          if (rock) col = this.steepAt(gx, gy) >= 0.72 ? this.snowOver(rock, gx, gy, 0.35) : rock;
          shade = this.shadeAt(gx, gy);
          if (rv === 2) col = [col[0] * 0.78, col[1] * 0.78, col[2] * 0.74];
          else if (rv === 1) {
            const tb = trails ? trails[ly * size + lx] : 0;
            if (tb >= 0.9) {
              // a bridge where a path (planks) or a road (stone) crosses: boards every 3 px, a joint every 4
              col = tb > 1.2 ? ((gx + gy) % 4 === 0 ? DECK_JOINT : DECK) : (gx + gy) % 3 === 0 ? PLANK_GAP : PLANK;
            } else {
              const edge = this.riverEdge(river, lx, ly, size);
              col = edge ? COLORS.river[0] : hash2(gx >> 1, gy, 4) > 0.95 ? COLORS.river[2] : COLORS.river[1];
            }
            shade = 1;
          }
        } else {
          col = this.waterColor(this.waterBiomeAt(gx, gy), gx, gy, l);
        }
        const o = (ly * size + lx) * 4;
        px[o] = Math.min(255, col[0] * shade);
        px[o + 1] = Math.min(255, col[1] * shade);
        px[o + 2] = Math.min(255, col[2] * shade);
        px[o + 3] = 255;
      }
    }

    const put = (lx: number, ly: number, col: RGB, mul = 1) => {
      if (lx < 0 || ly < 0 || lx >= size || ly >= size) return;
      const o = (ly * size + lx) * 4;
      const s = this.shadeAt(gx0 + lx, gy0 + ly) * mul;
      px[o] = Math.min(255, col[0] * s);
      px[o + 1] = Math.min(255, col[1] * s);
      px[o + 2] = Math.min(255, col[2] * s);
    };
    const darken = (lx: number, ly: number, f: number) => {
      if (lx < 0 || ly < 0 || lx >= size || ly >= size || !land[ly * size + lx]) return;
      const o = (ly * size + lx) * 4;
      px[o] *= f; px[o + 1] *= f; px[o + 2] *= f;
    };
    const isLandPx = (lx: number, ly: number) => lx >= 0 && ly >= 0 && lx < size && ly < size && land[ly * size + lx] === 1;

    // 3. Ground details (tufts, flowers) and plant placements
    type Stamp = { plant: Plant; look: ReturnType<TerrainRenderer['plantLook']>; ax: number; ay: number; seed: number };
    const stamps: Stamp[] = [];
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * w.width + tx;
        if (this.water[i] || this.cleared[i]) continue;
        const b = w.biome[i] as Biome;
        const cliff = w.terrain[i] === 3;
        const d = DECOR[b];
        const ox = tx * TILE - gx0, oy = ty * TILE - gy0;
        const nat = this.nature;
        const tileSnow = nat ? nat.snow[i] / 255 : 0;
        const tileFlood = nat?.flood ? nat.flood[i] / 255 : 0;
        const wet = tileFlood > 0.25 || (nat?.char ? nat.char[i] > 80 : false); // under water (or burnt): no tufts: no tufts, flowers or low plants; trees stand in it
        if (d?.tuft && !wet && tileSnow < 0.3 && ox >= -TILE && oy >= -TILE && ox < size && oy < size) {
          const tuftCol = nat && GRASSY[b] ? mix(d.tuft, straw(d.tuft), (1 - nat.vigor[i] / 255) * 0.9) : d.tuft;
          for (let k = 0; k < 3; k++) {
            if (hash2(tx, ty, 50 + k) >= (d.tuftChance ?? 0)) continue;
            const sx = ox + Math.floor(hash2(tx, ty, 52 + k) * (TILE - 3)), sy = oy + Math.floor(hash2(tx, ty, 55 + k) * (TILE - 2));
            const s = SPRITES.tuft;
            for (let r = 0; r < s.length; r++) for (let q = 0; q < s[r].length; q++) {
              if (s[r][q] !== '.' && isLandPx(sx + q, sy + r) && river[(sy + r) * size + sx + q] === 0) put(sx + q, sy + r, tuftCol);
            }
          }
        }
        // flowers bloom spring to midsummer, and only on vigorous ground
        const blooming = !nat || ((this.phase < 0.45 || this.phase > 0.97) && nat.vigor[i] > 110 && tileSnow < 0.05);
        if (d?.flowers && blooming && !wet && hash2(tx, ty, 56) < (d.flowerChance ?? 0) * 3) {
          for (let k = 0; k < 3; k++) {
            const f = d.flowers[Math.floor(hash2(tx, ty, 57 + k) * d.flowers.length)];
            const sx = ox + 1 + Math.floor(hash2(tx, ty, 60 + k) * (TILE - 2)), sy = oy + 1 + Math.floor(hash2(tx, ty, 63 + k) * (TILE - 2));
            if (isLandPx(sx, sy) && river[sy * size + sx] === 0) put(sx, sy, f, 1);
          }
        }
        // plants
        const warmBeach = b === Biome.Beach && w.temperature[i] > 0.62;
        const deco = warmBeach ? { plants: [BEACH_PALM], density: 0.12, spots: 1, clumping: 0.5 } : d;
        if (!deco || cliff) continue;
        for (let k = 0; k < deco.spots; k++) {
          const ax = tx * TILE + Math.floor(hash2(tx, ty, 70 + k) * TILE);
          const ay = ty * TILE + Math.floor(hash2(tx, ty, 74 + k) * TILE);
          const plant = this.pickPlant(deco, hash2(tx, ty, 82 + k));
          const look = this.plantLook(plant, i, tx, ty, k);
          if (wet && SPRITES[plant.sprite].length < 8 && plant.sprite !== 'reeds' && plant.sprite !== 'cattail') continue;
          if (hash2(tx, ty, 78 + k) >= deco.density * this.clump(deco, ax, ay) * look.ratio) continue;
          const lx = ax - gx0, ly = ay - gy0;
          // plant only on solid land (checked inside this chunk; outside, trust the tile)
          if (lx >= 0 && ly >= 0 && lx < size && ly < size) {
            if (!land[ly * size + lx] || river[ly * size + lx] !== 0 || (trails && trails[ly * size + lx] > 0.5)) continue;
          } else if (this.landness(ax, ay) < 0.6) continue;
          stamps.push({ plant, look, ax: lx, ay: ly, seed: i * 8 + k });
        }
      }
    }

    // 4. Plants: shadows first, then sprites back to front
    stamps.sort((a, b) => a.ay - b.ay || a.ax - b.ax);
    for (const s of stamps) {
      if (s.look.bare) continue;
      const sw = SPRITES[s.plant.sprite][0].length;
      const rx = Math.max(2, sw / 2), cx2 = s.ax + 2;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
        if ((dx * dx) / (rx * rx) + (dy * dy) / 2.2 <= 1) darken(cx2 + dx, s.ay + dy, 0.8);
      }
    }
    const trunk: [RGB, RGB] = [[106, 74, 46], [74, 50, 32]];
    for (const s of stamps) {
      const spr = SPRITES[s.plant.sprite];
      const sh = spr.length, sw = spr[0].length;
      const sx = s.ax - (sw >> 1), sy = s.ay - sh + 1;
      if (sx + sw < 0 || sy + sh < 0 || sx >= size || sy >= size) continue;
      const { colors, accent, bare, snowy } = s.look;
      const [hi, mid, lo] = colors;
      for (let r = 0; r < sh; r++) {
        for (let q = 0; q < sw; q++) {
          const ch = spr[r][q];
          if (ch === '.') continue;
          let col: RGB;
          if (ch === 't' || ch === 'T') col = trunk[ch === 't' ? 0 : 1];
          else if (bare) { // winter: trunk and a sparse tracery of twigs
            if (hash2(s.seed, r * 16 + q, 95) > (ch === 'o' ? 0.55 : ch === '#' ? 0.38 : 0.2)) continue;
            col = ch === '+' ? LEAF.twigLight : LEAF.twig;
          } else if (snowy && (ch === '+' || (ch === '#' && hash2(s.seed, r * 16 + q, 96) < 0.35))) col = SNOW_COL;
          else col = ch === '+' ? hi : ch === '#' ? mid : ch === 'o' ? lo : (accent ?? hi);
          put(sx + q, sy + r, col);
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  private riverEdge(mask: Uint8Array, lx: number, ly: number, size: number): boolean {
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? 1 : mask[y * size + x]);
    return at(lx - 1, ly) !== 1 || at(lx + 1, ly) !== 1 || at(lx, ly - 1) !== 1 || at(lx, ly + 1) !== 1;
  }

  /**
   * River centrelines: each river tile's point is the average of the tile centres 3 steps
   * up and down its main stem, so 4-connected staircases become smooth diagonals and bends.
   */
  private computeRiverPath() {
    const w = this.world, N = w.width * w.height;
    const up = new Int32Array(N).fill(-1); // main upstream river tile (largest class)
    for (let i = 0; i < N; i++) {
      const d = w.flow[i];
      if (!w.river[i] || d < 0 || !w.river[d]) continue;
      if (up[d] < 0 || w.river[i] > w.river[up[d]]) up[d] = i;
    }
    this.rpx = new Float32Array(N).fill(NaN);
    this.rpy = new Float32Array(N).fill(NaN);
    for (let i = 0; i < N; i++) {
      if (!w.river[i]) continue;
      let sx = 0, sy = 0, n = 0;
      const add = (t: number) => { sx += (t % w.width) * TILE + 8; sy += ((t / w.width) | 0) * TILE + 8; n++; };
      add(i);
      for (let c = i, k = 0; k < 3; k++) { c = w.flow[c]; if (c < 0 || !w.river[c]) break; add(c); }
      for (let c = i, k = 0; k < 3; k++) { c = up[c]; if (c < 0) break; add(c); }
      const x = i % w.width, y = (i / w.width) | 0;
      this.rpx[i] = sx / n + (hash2(x, y, 23) - 0.5) * 3;
      this.rpy[i] = sy / n + (hash2(x, y, 24) - 0.5) * 3;
    }
  }

  /**
   * The line segments one river tile draws: from its centreline point to the next one
   * downstream (widening), into the lake or sea at a mouth, and in from the shore at a
   * lake outlet. `stamp(x, y, r)` is called along them with global px and a half-width.
   */
  private riverCurves(i: number, stamp: (x: number, y: number, r: number) => void) {
    const w = this.world;
    const out = w.flow[i];
    if (out < 0) return;
    const x0 = this.rpx[i], y0 = this.rpy[i];
    const r0 = RIVER_W[w.river[i]];
    const seg = (ax: number, ay: number, ra: number, bx: number, by: number, rb: number) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.7));
      for (let s2 = 0; s2 <= steps; s2++) {
        const t = s2 / steps;
        stamp(ax + (bx - ax) * t, ay + (by - ay) * t, ra + (rb - ra) * t);
      }
    };
    if (w.river[out]) seg(x0, y0, r0, this.rpx[out], this.rpy[out], RIVER_W[w.river[out]]);
    else if (this.water[out]) { // mouth: run on into the lake/sea
      const [ex, ey] = this.edgePoint(i, out);
      const ox = (out % w.width) - (i % w.width), oy = ((out / w.width) | 0) - ((i / w.width) | 0);
      seg(x0, y0, r0, ex + ox * 7, ey + oy * 7, r0 + 1.2);
    }
    // a source tapers in; a lake outlet starts at the shore
    let fed = false;
    for (const n of [i - 1, i + 1, i - w.width, i + w.width]) {
      if (n < 0 || n >= w.biome.length || w.flow[n] !== i) continue;
      if (Math.abs((n % w.width) - (i % w.width)) > 1) continue; // row wrap
      if (w.river[n]) fed = true;
      else if (this.water[n]) { const [ex, ey] = this.edgePoint(n, i); seg(ex, ey, r0, x0, y0, r0); fed = true; }
    }
    if (!fed) stamp(x0, y0, 0.8);
  }

  /** Midpoint of the edge shared by tiles a and b, nudged along the edge by a hash. */
  private edgePoint(a: number, b: number): [number, number] {
    const w = this.world;
    const ax = a % w.width, ay = (a / w.width) | 0, bx = b % w.width, by = (b / w.width) | 0;
    const off = (hash2(Math.min(a, b), Math.max(a, b), 21) - 0.5) * 7;
    if (ay === by) return [Math.max(ax, bx) * TILE, ay * TILE + 8 + off];
    return [ax * TILE + 8 + off, Math.max(ay, by) * TILE];
  }
}
