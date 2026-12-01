// Procedural pixel-art terrain at 16 px per tile. Every tile is painted
// pixel-by-pixel from the world data and baked into one texture per chunk.
// Chunks paint progressively (nearest the centre first) so the page never freezes.

import { Container, Sprite, Texture } from 'pixi.js';
import { BIOMES, Biome, isWater } from '../sim/biomes';
import { hash2 } from '../sim/rng';
import type { WorldData } from '../sim/worldgen';
import { CHUNK, TILE } from './constants';

export { CHUNK, TILE };

type RGB = readonly [number, number, number];
const c = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// Sprites: '+' highlight, '#' mid, 'o' shadow, 't'/'T' trunk light/dark
const ROUND_TREE = [
  '...++##...', '.++++###o.', '+++#####oo', '++######oo', '+#######oo',
  '.######ooo', '..#oooooo.', '...ooooo..', '....tT....', '....tT....', '....tT....',
];
const PINE = [
  '....+....', '...+#o...', '...+#o...', '..+##oo..', '..+#ooo..', '.+###ooo.',
  '.+##oooo.', '+####oooo', '+###ooooo', '..ooooo..', '....T....', '....T....',
];
const ACACIA = ['..++###oo...', '.++#####ooo.', '+++######ooo', '..oooooooo..', '.....tT.....', '....tT......', '....tT......', '....tT......'];
const BUSH = ['.++#o..', '++###o.', '+####oo', '.#oooo.'];
const REEDS = ['+..+..+', '#.+#.+#', '#.##.##', '#.#..#.'];
const ROCK = ['..+##..', '.+###o.', '+####oo', '####ooo', '.ooooo.'];
const TUFT = ['#.#', '.#.'];

interface Style { sprite: string[]; colors: [RGB, RGB, RGB]; second?: number }
const TREES: Partial<Record<Biome, Style>> = {
  [Biome.Forest]: { sprite: ROUND_TREE, colors: [c('#5d9a46'), c('#3d7a33'), c('#2a5a25')], second: 0.6 },
  [Biome.Rainforest]: { sprite: ROUND_TREE, colors: [c('#4a8a3a'), c('#2c6a2d'), c('#1c4a20')], second: 0.85 },
  [Biome.Grassland]: { sprite: ROUND_TREE, colors: [c('#6aa84f'), c('#4a8a3a'), c('#336628')] },
  [Biome.Taiga]: { sprite: PINE, colors: [c('#4f8366'), c('#2f5e48'), c('#1f4234')], second: 0.55 },
  [Biome.Tundra]: { sprite: PINE, colors: [c('#5f8a72'), c('#3c6a52'), c('#2a4c3a')] },
  [Biome.Savanna]: { sprite: ACACIA, colors: [c('#87a24e'), c('#627f36'), c('#4a6326')] },
  [Biome.Shrubland]: { sprite: BUSH, colors: [c('#7c9a48'), c('#5f7a38'), c('#465c2a')], second: 0.5 },
  [Biome.Beach]: { sprite: BUSH, colors: [c('#8aa857'), c('#6b8a3f'), c('#4f6a2c')] },
  [Biome.Marsh]: { sprite: REEDS, colors: [c('#9ab060'), c('#6f8a45'), c('#4e6632')], second: 0.6 },
};
const TUFTS: Partial<Record<Biome, RGB>> = {
  [Biome.Grassland]: c('#4f8a34'), [Biome.Savanna]: c('#97893e'), [Biome.Shrubland]: c('#6c7a3a'),
  [Biome.Forest]: c('#36662b'), [Biome.Marsh]: c('#46653f'), [Biome.Tundra]: c('#7f8873'),
};
const FLOWERS = [c('#f3e06a'), c('#f4f0e6'), c('#e88fb0'), c('#b8a0e8')];
const TRUNK = c('#6a4a2e'), TRUNK_D = c('#4a3220');
const ROCK_COLORS: [RGB, RGB, RGB] = [c('#a39d96'), c('#77716b'), c('#56514c')];
const FOAM = c('#d6eef5');
const RIVER: [RGB, RGB, RGB] = [c('#2b72a3'), c('#3584b3'), c('#57a3cf')];
const DIRT: [RGB, RGB, RGB] = [c('#7a5c3e'), c('#8b6b4a'), c('#9c7c58')];

export class TerrainRenderer {
  readonly view = new Container();
  private sprites: Sprite[] = [];
  private textures: (Texture | null)[] = [];
  private queue: number[] = [];
  private shade: Float32Array;
  private cleared: Uint8Array;
  readonly chunksX: number;
  readonly chunksY: number;
  painted = 0;

  constructor(private world: WorldData) {
    const { width, height } = world;
    this.chunksX = Math.ceil(width / CHUNK);
    this.chunksY = Math.ceil(height / CHUNK);
    this.cleared = new Uint8Array(width * height);
    this.shade = this.computeHillshade();

    for (let cy = 0; cy < this.chunksY; cy++) {
      for (let cx = 0; cx < this.chunksX; cx++) {
        const s = new Sprite(Texture.EMPTY);
        s.position.set(cx * CHUNK * TILE, cy * CHUNK * TILE);
        this.view.addChild(s);
        this.sprites.push(s);
        this.textures.push(null);
      }
    }
    // paint order: centre outward
    const mid = [(this.chunksX - 1) / 2, (this.chunksY - 1) / 2];
    this.queue = this.sprites.map((_, i) => i).sort((a, b) => {
      const da = Math.hypot((a % this.chunksX) - mid[0], Math.floor(a / this.chunksX) - mid[1]);
      const db = Math.hypot((b % this.chunksX) - mid[0], Math.floor(b / this.chunksX) - mid[1]);
      return da - db;
    });
  }

  get done() { return this.queue.length === 0; }

  /** Paint queued chunks within a time budget (call every frame). */
  update(budgetMs = 10) {
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < budgetMs) this.paint(this.queue.shift()!);
  }

  /** Paint everything now (tests/screenshots). */
  paintAll() { while (this.queue.length) this.paint(this.queue.shift()!); }

  /** Mark tiles as cleared ground (no trees, trodden dirt) — e.g. under a settlement. */
  setCleared(mask: Uint8Array) {
    const dirty = new Set<number>();
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== this.cleared[i]) {
        const x = i % this.world.width, y = Math.floor(i / this.world.width);
        dirty.add(Math.floor(y / CHUNK) * this.chunksX + Math.floor(x / CHUNK));
      }
    }
    this.cleared = mask;
    for (const k of dirty) {
      if (this.textures[k]) this.paint(k); // already painted: repaint now
    }
  }

  destroy() {
    this.view.destroy({ children: true });
    this.textures.forEach((t) => t?.destroy(true));
  }

  private computeHillshade(): Float32Array {
    const { width, height, elevation, biome } = this.world;
    const s = new Float32Array(width * height).fill(1);
    for (let y = 1; y < height; y++) {
      for (let x = 1; x < width; x++) {
        const i = y * width + x;
        if (isWater(biome[i])) continue;
        const d = elevation[i] - elevation[i - width - 1];
        s[i] = 1 + Math.max(-0.14, Math.min(0.14, d * 6));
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

  private paint(k: number) {
    const cx = k % this.chunksX, cy = Math.floor(k / this.chunksX);
    const canvas = this.paintChunk(cx, cy);
    const old = this.textures[k];
    const tex = Texture.from(canvas);
    tex.source.scaleMode = 'nearest';
    this.textures[k] = tex;
    this.sprites[k].texture = tex;
    old?.destroy(true);
    this.painted++;
  }

  private paintChunk(cx: number, cy: number): HTMLCanvasElement {
    const w = this.world;
    const size = CHUNK * TILE;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const px = img.data;

    const put = (lx: number, ly: number, col: RGB, shade = 1) => {
      if (lx < 0 || ly < 0 || lx >= size || ly >= size) return;
      const o = (ly * size + lx) * 4;
      px[o] = Math.min(255, col[0] * shade);
      px[o + 1] = Math.min(255, col[1] * shade);
      px[o + 2] = Math.min(255, col[2] * shade);
      px[o + 3] = 255;
    };
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w.width || y >= w.height ? -1 : y * w.width + x);
    const waterish = (i: number) => i < 0 || isWater(w.biome[i]) || w.river[i] > 0;
    const landAt = (i: number) => i >= 0 && !isWater(w.biome[i]);
    const stamp = (sprite: string[], sx: number, sy: number, colors: [RGB, RGB, RGB], gx0: number, gy0: number) => {
      for (let r = 0; r < sprite.length; r++) {
        for (let q = 0; q < sprite[r].length; q++) {
          const ch = sprite[r][q];
          if (ch === '.') continue;
          const col = ch === '+' ? colors[0] : ch === '#' ? colors[1] : ch === 'o' ? colors[2] : ch === 't' ? TRUNK : TRUNK_D;
          put(sx + q, sy + r, col, this.shadeAt(gx0 + q, gy0 + r));
        }
      }
    };
    const T = TILE, last = TILE - 1;

    for (let ty = 0; ty < CHUNK; ty++) {
      for (let tx = 0; tx < CHUNK; tx++) {
        const x = cx * CHUNK + tx, y = cy * CHUNK + ty;
        const i = at(x, y);
        if (i < 0) continue;
        const b = w.biome[i] as Biome;
        const info = BIOMES[b];
        const ox = tx * T, oy = ty * T;
        const cleared = this.cleared[i] === 1;
        const nb = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];

        // Ground: clustered 3-tone grain, dithered blend toward neighbouring biomes
        const grain = info.water ? 0.06 : 0.16;
        for (let py = 0; py < T; py++) {
          for (let pxl = 0; pxl < T; pxl++) {
            const gx = x * T + pxl, gy = y * T + py;
            let pal: readonly RGB[] = info.palette;
            let water = info.water;
            // edge blending
            const dl = pxl, dr = last - pxl, du = py, dd = last - py;
            const dmin = Math.min(dl, dr, du, dd);
            if (dmin < 4) {
              const n = dmin === dl ? nb[0] : dmin === dr ? nb[1] : dmin === du ? nb[2] : nb[3];
              if (n >= 0 && w.biome[n] !== b && isWater(w.biome[n]) === info.water && hash2(gx, gy, 9) < (4 - dmin) / 9) {
                pal = BIOMES[w.biome[n] as Biome].palette;
                water = BIOMES[w.biome[n] as Biome].water;
              }
            }
            if (cleared && !water) pal = hash2(gx, gy, 46) < 0.75 ? DIRT : pal;
            const r = hash2(gx >> 1, gy >> 1, 1) * 0.7 + hash2(gx, gy, 3) * 0.3;
            let col = r < grain ? pal[0] : r > 1 - grain ? pal[2] : pal[1];
            if (water && b !== Biome.Lake && hash2(gx >> 2, gy, 2) < 0.02 && (gx & 3) < 3) col = pal[2]; // wave dashes
            put(ox + pxl, oy + py, col, water ? 1 : this.shadeAt(gx, gy));
          }
        }

        // Foam where shallows meet land
        if (b === Biome.Shallows) {
          const sides = nb.map(landAt);
          for (let k = 0; k < T; k++) {
            for (let d = 0; d < 2; d++) {
              const p = d === 0 ? 0.75 : 0.3;
              if (sides[0] && hash2(x * T + d, y * T + k, 3) < p) put(ox + d, oy + k, FOAM);
              if (sides[1] && hash2(x * T + last - d, y * T + k, 3) < p) put(ox + last - d, oy + k, FOAM);
              if (sides[2] && hash2(x * T + k, y * T + d, 3) < p) put(ox + k, oy + d, FOAM);
              if (sides[3] && hash2(x * T + k, y * T + last - d, 3) < p) put(ox + k, oy + last - d, FOAM);
            }
          }
        }

        // Rivers: a band through the tile centre, extended toward connected water
        const rv = w.river[i];
        if (rv) {
          const lo = rv === 2 ? 3 : 5, hi = rv === 2 ? 12 : 10;
          const [L, R, U, D] = nb.map(waterish);
          for (let py = 0; py < T; py++) {
            for (let pxl = 0; pxl < T; pxl++) {
              const inX = pxl >= lo && pxl <= hi, inY = py >= lo && py <= hi;
              const on = (inX && inY) || (inY && ((L && pxl < lo) || (R && pxl > hi))) || (inX && ((U && py < lo) || (D && py > hi)));
              if (!on) continue;
              const r = hash2(x * T + pxl, y * T + py, 4);
              const edge = (inY && (py === lo || py === hi) && !(inX && ((U && py === lo) || (D && py === hi)))) ||
                (inX && (pxl === lo || pxl === hi) && !(inY && ((L && pxl === lo) || (R && pxl === hi))));
              put(ox + pxl, oy + py, edge ? RIVER[0] : r > 0.94 ? RIVER[2] : RIVER[1]);
            }
          }
          continue;
        }
        if (info.water || cleared) continue;

        const gx0 = x * T, gy0 = y * T;
        // Small ground details: tufts and flowers
        const tuft = TUFTS[b];
        if (tuft) {
          for (let k = 0; k < 2; k++) {
            if (hash2(x, y, 50 + k) < 0.45) {
              const sx = Math.floor(hash2(x, y, 52 + k) * (T - 3)), sy = Math.floor(hash2(x, y, 54 + k) * (T - 2));
              stamp(TUFT, ox + sx, oy + sy, [tuft, tuft, tuft], gx0 + sx, gy0 + sy);
            }
          }
          if ((b === Biome.Grassland || b === Biome.Savanna) && hash2(x, y, 56) < 0.12) {
            const f = FLOWERS[Math.floor(hash2(x, y, 57) * FLOWERS.length)];
            const sx = 2 + Math.floor(hash2(x, y, 58) * (T - 4)), sy = 2 + Math.floor(hash2(x, y, 59) * (T - 4));
            put(ox + sx, oy + sy, f); put(ox + sx + 2, oy + sy + 1, f);
          }
        }

        // Rocks
        if ((b === Biome.Mountain && hash2(x, y, 5) < 0.45) || (b === Biome.Tundra && hash2(x, y, 5) < 0.1)) {
          const sx = 1 + Math.floor(hash2(x, y, 6) * (T - 8)), sy = 1 + Math.floor(hash2(x, y, 7) * (T - 6));
          stamp(ROCK, ox + sx, oy + sy, ROCK_COLORS, gx0 + sx, gy0 + sy);
        }

        // Vegetation: one sprite, maybe a second in dense biomes (drawn back to front)
        const style = TREES[b];
        if (style && hash2(x, y, 8) < info.trees) {
          const sw = style.sprite[0].length, sh = style.sprite.length;
          const spots: [number, number][] = [];
          const two = style.second !== undefined && hash2(x, y, 11) < style.second && sw <= 10;
          if (two) {
            spots.push([Math.floor(hash2(x, y, 9) * (T / 2 - sw / 2 + 2)), Math.floor(hash2(x, y, 10) * Math.max(1, T / 2 - sh / 2))]);
            spots.push([T - sw - Math.floor(hash2(x, y, 12) * 3), T - sh - Math.floor(hash2(x, y, 13) * 2)]);
          } else {
            spots.push([Math.floor(hash2(x, y, 9) * (T - sw + 1)), Math.floor(hash2(x, y, 10) * (T - sh + 1))]);
          }
          for (const [sx, sy] of spots) stamp(style.sprite, ox + sx, oy + sy, style.colors, gx0 + sx, gy0 + sy);
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  }
}
