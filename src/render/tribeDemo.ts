// DEMO ONLY: tribe members wandering on the main thread so the sprites can be
// seen on the map. Real movement belongs in the sim worker (needs, jobs,
// pathfinding); this file gets deleted once that exists.

import { Container, Sprite } from 'pixi.js';
import { Biome, isWater } from '../sim/biomes';
import { hashSeed, mulberry32 } from '../sim/rng';
import type { Role } from '../sim/roles';
import type { WorldData } from '../sim/worldgen';
import { TILE } from './constants';
import { bakeTribesman, randomLook, type Dir, type SpriteSet } from './sprites/tribesman';

interface Walker {
  sprite: Sprite;
  set: SpriteSet;
  x: number; y: number; // world px (feet)
  tx: number; ty: number;
  dir: Dir;
  idle: number; // ms
  anim: number;
}

const SPEED = 20; // px per second at 1x (~1.25 tiles/s)

/** Pick a camp site: lots of flat walkable land nearby, close to fresh water, not far from the centre. */
export function findCampSite(world: WorldData): { tx: number; ty: number } {
  const { width, height, biome, river } = world;
  const ok = (i: number) => !isWater(biome[i]) && !river[i] && biome[i] !== Biome.Mountain && biome[i] !== Biome.Snow;
  let best = { tx: width >> 1, ty: height >> 1 }, bestScore = -Infinity;
  for (let y = 16; y < height - 16; y += 4) {
    for (let x = 16; x < width - 16; x += 4) {
      if (!ok(y * width + x)) continue;
      let land = 0, water = 0;
      for (let dy = -12; dy <= 12; dy += 2) {
        for (let dx = -12; dx <= 12; dx += 2) {
          const i = (y + dy) * width + (x + dx);
          if (ok(i)) land++;
          if (Math.abs(dx) <= 10 && Math.abs(dy) <= 10 && (river[i] || biome[i] === Biome.Lake)) water = 1;
        }
      }
      const score = land + water * 25 - 0.12 * Math.hypot(x - width / 2, y - height / 2);
      if (score > bestScore) { bestScore = score; best = { tx: x, ty: y }; }
    }
  }
  return best;
}

export class TribeDemo {
  private walkers: Walker[] = [];
  private rand: () => number;
  blocked: Uint8Array | null = null;

  constructor(private world: WorldData, private layer: Container, readonly home: { tx: number; ty: number }, count = 20) {
    this.rand = mulberry32(hashSeed(world.seed + ':tribe'));
    for (let i = 0; i < count; i++) {
      const role: Role | undefined = i === 0 ? 'leader' : i === 1 ? 'elder' : undefined;
      const set = bakeTribesman(randomLook(this.rand, role));
      const sprite = new Sprite(set.down[0]);
      sprite.anchor.set(0.5, 1);
      const p = this.randomSpot(8);
      this.walkers.push({ sprite, set, x: p.x, y: p.y, tx: p.x, ty: p.y, dir: 'down', idle: this.rand() * 2000, anim: 0 });
      this.layer.addChild(sprite);
    }
    this.sync();
  }

  get homePx() { return { x: (this.home.tx + 0.5) * TILE, y: (this.home.ty + 0.5) * TILE }; }

  update(dtMs: number) {
    for (const w of this.walkers) {
      if (w.idle > 0) {
        w.idle -= dtMs;
        w.anim = 0;
        if (w.idle <= 0) {
          const p = this.randomSpot(12);
          w.tx = p.x; w.ty = p.y;
        }
        continue;
      }
      const dx = w.tx - w.x, dy = w.ty - w.y;
      const dist = Math.hypot(dx, dy);
      const step = (SPEED * dtMs) / 1000;
      if (dist <= step) {
        w.x = w.tx; w.y = w.ty;
        w.idle = 600 + this.rand() * 3000;
        continue;
      }
      w.x += (dx / dist) * step;
      w.y += (dy / dist) * step;
      w.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      w.anim += dtMs;
    }
    this.sync();
  }

  /** Move everyone onto free ground (after buildings change). */
  scatter() {
    for (const w of this.walkers) {
      const p = this.randomSpot(10);
      w.x = w.tx = p.x; w.y = w.ty = p.y;
      w.idle = this.rand() * 1500;
    }
    this.sync();
  }

  destroy() {
    for (const w of this.walkers) {
      w.sprite.destroy();
      (['down', 'up', 'right', 'left'] as const).flatMap((d) => w.set[d]).forEach((t) => t.destroy(true));
    }
  }

  private sync() {
    for (const w of this.walkers) {
      w.sprite.texture = w.set[w.dir][Math.floor(w.anim / 140) % 4];
      w.sprite.position.set(Math.round(w.x), Math.round(w.y));
      w.sprite.zIndex = w.y;
    }
  }

  private walkable(i: number) {
    const b = this.world.biome[i];
    return !isWater(b) && !this.world.river[i] && b !== Biome.Mountain && b !== Biome.Snow && !this.blocked?.[i];
  }

  private randomSpot(radiusTiles: number) {
    const { width, height } = this.world;
    const { tx: hx, ty: hy } = this.home;
    for (let tries = 0; tries < 60; tries++) {
      const x = hx + Math.round((this.rand() * 2 - 1) * radiusTiles);
      const y = hy + Math.round((this.rand() * 2 - 1) * radiusTiles);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      if (this.walkable(y * width + x)) {
        return { x: x * TILE + 3 + this.rand() * (TILE - 6), y: y * TILE + 4 + this.rand() * (TILE - 6) };
      }
    }
    return this.homePx;
  }
}
