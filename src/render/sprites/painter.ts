// Procedural pixel painter for bigger sprites (buildings). Characters use string
// grids; buildings are too big for that, so they're drawn with shapes + material
// functions and then get the same dark outline so everything matches.

import { Texture } from 'pixi.js';
import { hash2 } from '../../sim/rng';
import type { RGBA } from './pixelArt';

export type Fill = RGBA | ((x: number, y: number) => RGBA | null);

export const hex = (h: string, a = 1): RGBA => [
  parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a,
];
export const mul = (c: RGBA, f: number): RGBA => [
  Math.min(255, Math.round(c[0] * f)), Math.min(255, Math.round(c[1] * f)), Math.min(255, Math.round(c[2] * f)), c[3] ?? 1,
];

export class Painter {
  readonly data: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  clone(): Painter {
    const p = new Painter(this.w, this.h);
    p.data.set(this.data);
    return p;
  }

  alpha(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y * this.w + x) * 4 + 3] / 255;
  }

  get(x: number, y: number): RGBA {
    const o = (y * this.w + x) * 4, d = this.data;
    return [d[o], d[o + 1], d[o + 2], d[o + 3] / 255];
  }

  set(x: number, y: number, c: RGBA | null) {
    if (!c) return;
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const o = (y * this.w + x) * 4, d = this.data, a = c[3] ?? 1;
    if (a >= 1 || d[o + 3] === 0) {
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = Math.round(a * 255);
    } else {
      d[o] = d[o] * (1 - a) + c[0] * a;
      d[o + 1] = d[o + 1] * (1 - a) + c[1] * a;
      d[o + 2] = d[o + 2] * (1 - a) + c[2] * a;
      d[o + 3] = Math.min(255, d[o + 3] + a * 255);
    }
  }

  private col(f: Fill, x: number, y: number): RGBA | null {
    return typeof f === 'function' ? f(x, y) : f;
  }

  rect(x: number, y: number, w: number, h: number, f: Fill) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, this.col(f, i, j));
  }

  hline(x0: number, x1: number, y: number, f: Fill) { for (let x = x0; x <= x1; x++) this.set(x, y, this.col(f, x, y)); }
  vline(x: number, y0: number, y1: number, f: Fill) { for (let y = y0; y <= y1; y++) this.set(x, y, this.col(f, x, y)); }

  line(x0: number, y0: number, x1: number, y1: number, f: Fill) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
      this.set(x, y, this.col(f, x, y));
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, f: Fill) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, this.col(f, x, y));
      }
    }
  }

  /** Paint the 1px dark outline around every opaque shape (like the characters). */
  outline(c: RGBA) {
    const src = this.clone();
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (src.alpha(x, y) > 0.5) continue;
        if (src.alpha(x - 1, y) > 0.5 || src.alpha(x + 1, y) > 0.5 || src.alpha(x, y - 1) > 0.5 || src.alpha(x, y + 1) > 0.5) {
          this.set(x, y, c);
        }
      }
    }
  }

  toCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = this.w;
    canvas.height = this.h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(this.w, this.h);
    img.data.set(this.data);
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  toTexture(): Texture {
    const t = Texture.from(this.toCanvas());
    t.source.scaleMode = 'nearest';
    return t;
  }
}

// ── Materials: (x, y) → colour, with built-in texture ─────────────────────
const grain = (base: RGBA, x: number, y: number, seed: number, amt = 0.06) =>
  mul(base, 1 + (hash2(x, y, seed) - 0.5) * 2 * amt);

export type Material = (x: number, y: number) => RGBA;

export const MAT = {
  hide: ((x, y) => (x % 7 === 3 ? hex('#8e6a48') : grain(hex('#b8946a'), x, y, 11))) as Material,
  logs: ((x, y) => {
    const row = Math.floor(y / 3);
    if (y % 3 === 2) return hex('#4e3220');
    return grain(row % 2 ? hex('#8a5c36') : hex('#7d5230'), x, y, 12, 0.1);
  }) as Material,
  planks: ((x, y) => (x % 4 === 3 ? hex('#5a3c24') : grain(hex('#8f6440'), x, y, 13, 0.08))) as Material,
  daub: ((x, y) => (hash2(x, y, 14) < 0.03 ? hex('#9a8460') : grain(hex('#c7ae84'), x, y, 15, 0.05))) as Material,
  plaster: ((x, y) => grain(hex('#e6dcc4'), x, y, 16, 0.03)) as Material,
  stone: ((x, y) => {
    const row = Math.floor(y / 3), off = row % 2 ? 2 : 0;
    if (y % 3 === 2 || (x + off) % 5 === 4) return hex('#5f5a55');
    const block = hash2(Math.floor((x + off) / 5), row, 17);
    return grain(block < 0.33 ? hex('#9e9890') : block < 0.66 ? hex('#8c867e') : hex('#aaa39a'), x, y, 18, 0.05);
  }) as Material,
  thatch: ((x, y) => {
    if (y % 4 === 3 && hash2(x, y, 19) < 0.7) return hex('#9a7838');
    const s = hash2(x, Math.floor(y / 2), 20);
    return s < 0.25 ? hex('#b38e42') : s > 0.8 ? hex('#ddb862') : hex('#c9a352');
  }) as Material,
  shingle: ((x, y) => {
    const row = Math.floor(y / 3), off = row % 2 ? 2 : 0;
    if (y % 3 === 2) return hex('#4a2e20');
    if ((x + off) % 4 === 3) return hex('#5a3828');
    return grain(hex('#7a5038'), x, y, 21, 0.08);
  }) as Material,
  clayTile: ((x, y) => {
    if (y % 3 === 2) return hex('#7a3424');
    if (x % 3 === 2) return hex('#93442c');
    return grain(hex('#b85c3c'), x, y, 22, 0.06);
  }) as Material,
  slate: ((x, y) => {
    const row = Math.floor(y / 2), off = row % 2 ? 3 : 0;
    if (y % 2 === 1 && hash2(x, y, 23) < 0.6) return hex('#3e444e');
    if ((x + off) % 6 === 5) return hex('#454c57');
    return grain(hex('#5d6672'), x, y, 24, 0.05);
  }) as Material,
  dirt: ((x, y) => grain(hex('#8b6b4a'), x, y, 25, 0.1)) as Material,
  soil: ((x, y) => (y % 3 === 0 ? hex('#5e4129') : grain(hex('#7a5536'), x, y, 26, 0.08))) as Material,
};

export const COL = {
  outline: hex('#2b1d16'),
  wood: hex('#7a5230'),
  woodDark: hex('#4e3220'),
  woodLight: hex('#a07444'),
  doorDark: hex('#2a1d16'),
  glass: hex('#2c3e50'),
  glassLight: hex('#6f94b0'),
  stoneLight: hex('#b4ada4'),
  stoneDark: hex('#6d6862'),
  fire1: hex('#f5d04a'), fire2: hex('#ef8a2c'), fire3: hex('#c8402c'),
  red: hex('#b33a2c'), yellow: hex('#e0b040'), teal: hex('#3f8f8a'), white: hex('#ece4d2'),
  water: hex('#2e6f9a'),
  string: hex('#efe4c8'),
  shadow: [0, 0, 0, 0.25] as RGBA,
};
