// The browser-tab icon is a tiny pixel map of the island (32x32): biome colours, snow where it
// lies, and a gold dot for each band's camp. Redrawn at most every 20 s on the main thread — a
// 32x32 sample of the world arrays, well under a millisecond, and nothing to do with the sim.

import { BIOMES } from '../sim/biomes';
import type { WorldData } from '../sim/worldgen';

const N = 32;
const EVERY_MS = 20000;

export class TabIcon {
  private canvas = document.createElement('canvas');
  private link: HTMLLinkElement;
  private last = -Infinity;
  private world: WorldData | null = null;
  private snow: Uint8Array | null = null;
  private camps: { x: number; y: number }[] = [];

  constructor() {
    this.canvas.width = this.canvas.height = N;
    this.link = (document.querySelector('link[rel="icon"]') as HTMLLinkElement) ?? Object.assign(document.createElement('link'), { rel: 'icon' });
    if (!this.link.parentNode) document.head.appendChild(this.link);
  }

  setWorld(w: WorldData) { this.world = w; this.draw(); }
  setSnow(snow: Uint8Array) { this.snow = snow; }
  setCamps(camps: { x: number; y: number }[]) { this.camps = camps; }

  /** Call often; it only redraws when it's due. */
  tick(now: number) { if (now - this.last >= EVERY_MS) this.draw(now); }

  private draw(now = performance.now()) {
    const w = this.world;
    if (!w) return;
    this.last = now;
    const g = this.canvas.getContext('2d')!;
    const img = g.createImageData(N, N);
    // fit the island: the map is square; sample the middle of each block
    const step = w.width / N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const tx = Math.floor((x + 0.5) * step), ty = Math.floor((y + 0.5) * step);
      const i = ty * w.width + tx;
      const info = BIOMES[w.biome[i] as keyof typeof BIOMES];
      let [r, gg, b] = info.palette[1];
      if (w.river[i] >= 2) [r, gg, b] = [58, 120, 170];
      if (this.snow && this.snow[i] > 140 && !info.water) [r, gg, b] = [238, 244, 248];
      const o = (y * N + x) * 4;
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    for (const c of this.camps) {
      const x = Math.floor(c.x / step), y = Math.floor(c.y / step);
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const o = (y * N + x) * 4;
      img.data[o] = 232; img.data[o + 1] = 192; img.data[o + 2] = 80; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.link.href = this.canvas.toDataURL('image/png');
  }
}
