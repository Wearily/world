// Tiny pixel-art toolkit: sprites are arrays of strings, one char per pixel,
// mapped through a palette. '.' is transparent. Baked to Pixi textures once.

import { Texture } from 'pixi.js';

export type RGBA = readonly [number, number, number, number?];
export type Palette = Record<string, RGBA>;
export type Grid = string[];

export const rgb = (hex: string, a = 1): RGBA => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
  a,
];

export const shadeOf = (c: RGBA, f: number): RGBA => [
  Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f), c[3] ?? 1,
];

/** Draw `top` over `base` (both same size). '.' in `top` lets `base` show through. */
export function layer(base: Grid, top: Grid): Grid {
  return base.map((row, y) =>
    [...row].map((ch, x) => (top[y]?.[x] && top[y][x] !== '.' ? top[y][x] : ch)).join(''),
  );
}

export const mirror = (g: Grid): Grid => g.map((r) => [...r].reverse().join(''));

export function gridToCanvas(grid: Grid, pal: Palette): HTMLCanvasElement {
  const h = grid.length, w = grid[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = pal[grid[y][x]];
      if (!col) continue;
      const o = (y * w + x) * 4;
      img.data[o] = col[0];
      img.data[o + 1] = col[1];
      img.data[o + 2] = col[2];
      img.data[o + 3] = Math.round((col[3] ?? 1) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function gridToTexture(grid: Grid, pal: Palette): Texture {
  const tex = Texture.from(gridToCanvas(grid, pal));
  tex.source.scaleMode = 'nearest';
  return tex;
}
