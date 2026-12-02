// Weather and light on top of the terrain. Rendering only — the weather itself is
// simulated in the worker (sim/climate.ts) and arrives as a coarse grid.
//
//  • cloud shadows: the cloud grid as a tiny texture, stretched with linear filtering so
//    fronts are soft blobs that drift as the weather moves
//  • cloud tops: white, only when zoomed out (you're "above" them)
//  • rain / snow: screen-space streaks or flakes spawned only where it's raining in view;
//    flakes when the ground there is below freezing
//  • daylight: a night tint plus a warm wash at dawn and dusk, darker under storms
//
// Math.random() is fine here: this is presentation, not simulation.

import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { WeatherSnapshot } from '../sim/protocol';
import { hash2 } from '../sim/rng';
import { TILE } from './constants';

/** Cloud texture pixels per weather cell (upsampled with noise for fluffy edges). */
const CLOUD_RES = 4;

/** Smooth value noise in [0,1), lattice `cell` px apart. */
function vn(x: number, y: number, cell: number, seed: number): number {
  const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy);
  let tx = fx - x0, ty = fy - y0;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0, seed), b = hash2(x0 + 1, y0, seed), c = hash2(x0, y0 + 1, seed), d = hash2(x0 + 1, y0 + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

interface Drop { x: number; y: number; vx: number; vy: number; life: number; snow: boolean }
const MAX_DROPS = 700;

export class Atmosphere {
  /** world-space layer (add above terrain and entities) */
  readonly world = new Container();
  /** screen-space layer (add above the world) */
  readonly screen = new Container();

  private shadowCanvas = document.createElement('canvas');
  private topCanvas = document.createElement('canvas');
  private shadow: Sprite;
  private tops: Sprite;
  private rainG = new Graphics();
  private light = new Graphics();
  private drops: Drop[] = [];
  private weather: WeatherSnapshot | null = null;
  private dayProgress = 0.4;
  /** draw the day/night light (N toggles; purely visual, the sim still has nights) */
  daylight = true;
  private seasonTemp = 0;
  private viewCloud = 0;

  /** base temperature of the tile under world px (x, y) */
  constructor(private tempAt: (wx: number, wy: number) => number) {
    this.shadow = new Sprite(Texture.EMPTY);
    this.tops = new Sprite(Texture.EMPTY);
    this.shadow.alpha = 1;
    this.world.addChild(this.shadow, this.tops);
    this.screen.addChild(this.rainG, this.light);
  }

  setWeather(w: WeatherSnapshot) {
    const first = !this.weather;
    this.weather = w;
    if (first || this.shadowCanvas.width !== w.gw * CLOUD_RES) {
      for (const c of [this.shadowCanvas, this.topCanvas]) { c.width = w.gw * CLOUD_RES; c.height = w.gh * CLOUD_RES; }
      for (const [spr, c] of [[this.shadow, this.shadowCanvas], [this.tops, this.topCanvas]] as const) {
        const tex = Texture.from(c);
        tex.source.scaleMode = 'linear';
        spr.texture = tex;
        spr.scale.set((w.cell * TILE) / CLOUD_RES);
      }
      // shadows fall down-right of the clouds (light from the top-left)
      this.shadow.position.set(w.cell * TILE * 0.6, w.cell * TILE * 0.9);
    }
    // upsample the cloud grid bilinearly and roughen it with noise, so edges are fluffy
    const W = w.gw * CLOUD_RES, H = w.gh * CLOUD_RES;
    const fine = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const fx = Math.max(0, x / CLOUD_RES - 0.5), fy = Math.max(0, y / CLOUD_RES - 0.5);
        const x0 = Math.min(w.gw - 1, Math.floor(fx)), y0 = Math.min(w.gh - 1, Math.floor(fy));
        const x1 = Math.min(w.gw - 1, x0 + 1), y1 = Math.min(w.gh - 1, y0 + 1);
        const tx = fx - x0, ty = fy - y0;
        const v = (w.cloud[y0 * w.gw + x0] * (1 - tx) + w.cloud[y0 * w.gw + x1] * tx) * (1 - ty)
          + (w.cloud[y1 * w.gw + x0] * (1 - tx) + w.cloud[y1 * w.gw + x1] * tx) * ty;
        // two octaves of smooth value noise: lumpy, fluffy edges
        const n = vn(x, y, 3, 7) * 0.65 + vn(x, y, 1.5, 8) * 0.35;
        fine[y * W + x] = Math.max(0, Math.min(1, v + (n - 0.5) * 0.35 * v));
      }
    }
    const draw = (c: HTMLCanvasElement, alpha: (v: number) => number, rgb: [number, number, number]) => {
      const ctx = c.getContext('2d')!;
      const img = ctx.createImageData(W, H);
      for (let k = 0; k < fine.length; k++) {
        const o = k * 4;
        img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2];
        img.data[o + 3] = alpha(fine[k]) * 255;
      }
      ctx.putImageData(img, 0, 0);
    };
    draw(this.shadowCanvas, (v) => v * v * 0.26, [16, 24, 40]);
    draw(this.topCanvas, (v) => Math.max(0, (v - 0.5) / 0.5) ** 0.8 * 0.6, [246, 248, 252]);
    this.shadow.texture.source.update();
    this.tops.texture.source.update();
  }

  setTime(dayProgress: number, seasonTemp: number) {
    this.dayProgress = dayProgress;
    this.seasonTemp = seasonTemp;
  }

  /** Call every frame with the camera's view. */
  frame(dtMs: number, camX: number, camY: number, zoom: number, sw: number, sh: number, running: boolean) {
    const w = this.weather;
    // cloud tops fade in as you zoom out
    this.tops.alpha = zoom <= 0.125 ? 1 : zoom <= 0.25 ? 0.35 : 0;
    this.tops.visible = this.tops.alpha > 0;

    // average cloud over the view (for storm darkening)
    let cloudSum = 0, cells = 0;
    const rainAt = (wx: number, wy: number) => {
      if (!w) return 0;
      const cx = Math.floor(wx / (w.cell * TILE)), cy = Math.floor(wy / (w.cell * TILE));
      if (cx < 0 || cy < 0 || cx >= w.gw || cy >= w.gh) return 0;
      return w.rain[cy * w.gw + cx];
    };
    if (w) {
      const S = w.cell * TILE;
      const c0x = Math.max(0, Math.floor(camX / S)), c1x = Math.min(w.gw - 1, Math.floor((camX + sw / zoom) / S));
      const c0y = Math.max(0, Math.floor(camY / S)), c1y = Math.min(w.gh - 1, Math.floor((camY + sh / zoom) / S));
      for (let cy = c0y; cy <= c1y; cy++) for (let cx = c0x; cx <= c1x; cx++) { cloudSum += w.cloud[cy * w.gw + cx]; cells++; }
    }
    const viewCloud = cells ? cloudSum / cells : 0;
    this.viewCloud += (viewCloud - this.viewCloud) * Math.min(1, dtMs / 500);

    // rain and snow (only when zoomed in enough to read as weather, and only while running)
    const dt = dtMs / 1000;
    if (w && zoom >= 0.5 && running) {
      const attempts = 30;
      for (let a = 0; a < attempts && this.drops.length < MAX_DROPS; a++) {
        const sx = Math.random() * sw, sy = Math.random() * sh * 0.9;
        const wx = camX + sx / zoom, wy = camY + sy / zoom;
        const r = rainAt(wx, wy);
        if (Math.random() > r * r * 1.4) continue;
        const snow = this.tempAt(wx, wy) + this.seasonTemp < 0.12;
        const windX = Math.cos(w.windAngle) * (snow ? 25 : 60);
        this.drops.push({
          x: sx, y: sy, vx: windX + (Math.random() - 0.5) * 10,
          vy: snow ? 40 + Math.random() * 25 : 420 + Math.random() * 160,
          life: snow ? 1.2 + Math.random() * 1.5 : 0.12 + Math.random() * 0.14, snow,
        });
      }
    }
    if (!running) this.drops.length = 0;
    const g = this.rainG;
    g.clear();
    let anyRain = false, anySnow = false;
    for (const d of this.drops) {
      d.life -= dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (!d.snow) { g.moveTo(d.x, d.y).lineTo(d.x - d.vx * 0.018, d.y - 9); anyRain = true; }
    }
    if (anyRain) g.stroke({ width: 1, color: 0xb8d4ee, alpha: 0.55 });
    for (const d of this.drops) if (d.snow) { g.rect(Math.round(d.x + Math.sin(d.y * 0.05) * 3), Math.round(d.y), 2, 2); anySnow = true; }
    if (anySnow) g.fill({ color: 0xffffff, alpha: 0.85 });
    this.drops = this.drops.filter((d) => d.life > 0 && d.y < sh + 10);

    // daylight: 0 at midnight, 0.5 at noon
    const sun = -Math.cos(2 * Math.PI * this.dayProgress); // -1 midnight … 1 noon
    const night = this.daylight ? Math.max(0, Math.min(1, (-sun - 0.4) / 0.45)) : 0; // dark ≈ the sim's short night
    const twilight = this.daylight ? Math.max(0, 1 - Math.abs(sun + 0.05) / 0.3) : 0;
    const storm = Math.max(0, this.viewCloud - 0.45) * 0.25;
    this.light.clear();
    if (night > 0 || storm > 0) this.light.rect(0, 0, sw, sh).fill({ color: 0x0b1838, alpha: Math.min(0.45, night * 0.28 + storm) });
    if (twilight > 0) this.light.rect(0, 0, sw, sh).fill({ color: 0xff8a3c, alpha: twilight * 0.09 });
  }

  destroy() {
    this.world.destroy({ children: true });
    this.screen.destroy({ children: true });
  }
}
