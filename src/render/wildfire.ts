// Wildfire on the map: tongues of flame over each burning tile (flickering, more of them the
// hotter it burns), a glow that shows at night, and a pall of smoke drifting downwind. From far
// out, burning ground shows as orange-red specks. The tiles come with each time message.

import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { hash2 } from '../sim/rng';
import type { FireSnapshot } from '../sim/protocol';
import { flame } from './camp';
import { TILE } from './constants';

const tex: Texture[] = [];
const flameTex = (f: number) => (tex[f] ??= flame(f).toTexture());

interface Puff { x: number; y: number; age: number; life: number; drift: number; size: number }

export class WildfireLayer {
  /** above the ground and the people (flames stand up from the tiles) */
  readonly view = new Container();
  private specks = new Graphics();
  private glow = new Graphics();
  private flames = new Container();
  private smokeG = new Graphics();
  private pool: Sprite[] = [];
  private used = 0;
  private tiles: { x: number; y: number; heat: number; seed: number }[] = [];
  private puffs: Puff[] = [];
  private windX = 0.4;
  private width: number;

  constructor(width: number) {
    this.width = width;
    this.view.addChild(this.specks, this.glow, this.flames, this.smokeG);
  }

  setFires(f: FireSnapshot | undefined) {
    this.tiles = [];
    if (!f) return;
    for (let k = 0; k < f.idx.length; k++) {
      const i = f.idx[k];
      this.tiles.push({ x: i % this.width, y: Math.floor(i / this.width), heat: f.heat[k] / 255, seed: i });
    }
  }

  setWind(angle: number) { this.windX = Math.cos(angle) * 0.6; }

  frame(now: number, dtMs: number, zoom: number, night: number) {
    const near = zoom >= 0.5;
    // far out: specks
    this.specks.clear();
    if (!near) for (const t of this.tiles) this.specks.rect(t.x * TILE, t.y * TILE, TILE, TILE).fill({ color: t.heat > 0.5 ? 0xff7a2a : 0xc8402a, alpha: 0.85 });
    // flames: 1–3 per tile, placed by a hash so they keep their spots
    this.used = 0;
    if (near) for (const t of this.tiles) {
      const n = t.heat > 0.66 ? 3 : t.heat > 0.33 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const s = this.sprite();
        const fx = hash2(t.seed, k, 501), fy = hash2(t.seed, k, 502);
        const frame = Math.floor((now / 120 + t.seed * 0.37 + k) % 3);
        s.texture = flameTex(frame);
        s.position.set(Math.round(t.x * TILE + 2 + fx * (TILE - 4)), Math.round(t.y * TILE + 6 + fy * (TILE - 6)));
        const sc = 0.8 + t.heat * 0.9 + fx * 0.3;
        s.scale.set(sc);
      }
    }
    for (let k = this.used; k < this.pool.length; k++) this.pool[k].visible = false;
    // glow, mostly at night
    this.glow.clear();
    for (const t of this.tiles) {
      const r = TILE * (0.9 + t.heat * 0.8);
      this.glow.circle((t.x + 0.5) * TILE, (t.y + 0.5) * TILE, r).fill({ color: 0xff8a30, alpha: 0.04 + night * 0.14 * (0.5 + t.heat) });
    }
    // smoke, a lot of it
    const dt = dtMs / 1000;
    if (near) for (const t of this.tiles) {
      if (Math.random() < dt * 3 * (0.3 + t.heat)) this.puffs.push({ x: (t.x + Math.random()) * TILE, y: t.y * TILE, age: 0, life: 3 + Math.random() * 3, drift: (Math.random() - 0.5) * 5, size: 4 + Math.random() * 4 });
    }
    if (this.puffs.length > 1500) this.puffs.splice(0, this.puffs.length - 1500);
    const g = this.smokeG;
    g.clear();
    for (const p of this.puffs) {
      p.age += dt;
      p.y -= 12 * dt;
      p.x += (this.windX * 16 + p.drift) * dt;
      const k = p.age / p.life;
      const size = p.size + k * 10;
      g.rect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), Math.round(size), Math.round(size)).fill({ color: k < 0.15 ? 0x6a6060 : 0x9a9694, alpha: 0.4 * (1 - k) });
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    this.smokeG.visible = near;
  }

  private sprite(): Sprite {
    let s = this.pool[this.used];
    if (!s) { s = new Sprite(); s.anchor.set(0.5, 1); this.flames.addChild(s); this.pool.push(s); }
    s.visible = true;
    this.used++;
    return s;
  }

  destroy() { this.view.destroy({ children: true }); }
}
