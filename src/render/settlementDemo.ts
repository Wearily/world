// DEMO ONLY: lays out a settlement around the tribe so the building art can be
// seen in context. Real placement will be decided by the sim (needs, leaders,
// planning); this file shows what that output will look like on screen.

import { Container, Sprite } from 'pixi.js';
import { BUILDING_BY_ID, type ConstructionStage } from '../sim/buildingTypes';
import { Biome, isWater } from '../sim/biomes';
import { hashSeed, mulberry32 } from '../sim/rng';
import type { Era } from '../sim/roles';
import type { WorldData } from '../sim/worldgen';
import { TILE } from './constants';
import { buildingTexture } from './sprites/buildings';
import type { TerrainRenderer } from './terrain';

interface Order { id: string; count: number; stage?: ConstructionStage | ConstructionStage[]; min?: number; max?: number }

// Rings are in tiles from the centre of the settlement.
const LAYOUTS: Partial<Record<Era, Order[]>> = {
  1: [
    { id: 'campfire', count: 1, max: 1 },
    { id: 'totem', count: 1, max: 3 },
    { id: 'tent', count: 6, min: 2, max: 7 },
    { id: 'tent', count: 1, stage: 1, min: 3, max: 8 },
    { id: 'drying_rack', count: 2, min: 3, max: 8 },
    { id: 'knapping_spot', count: 1, min: 3, max: 8 },
  ],
  3: [
    { id: 'longhouse', count: 1, max: 2 },
    { id: 'campfire', count: 1, min: 2, max: 4 },
    { id: 'well', count: 2, min: 2, max: 6 },
    { id: 'round_hut', count: 8, min: 3, max: 10 },
    { id: 'round_hut', count: 2, stage: [0, 2], min: 5, max: 11 },
    { id: 'granary', count: 2, min: 3, max: 9 },
    { id: 'granary', count: 1, stage: 1, min: 4, max: 10 },
    { id: 'workshop', count: 1, min: 3, max: 9 },
    { id: 'shrine', count: 1, min: 4, max: 10 },
    { id: 'farm_plot', count: 5, stage: [3, 3, 2, 1, 0], min: 8, max: 15 },
    { id: 'watchtower', count: 2, min: 9, max: 14 },
  ],
  4: [
    { id: 'town_hall', count: 1, max: 2 },
    { id: 'market_stall', count: 3, min: 3, max: 6 },
    { id: 'well', count: 1, min: 3, max: 6 },
    { id: 'temple', count: 1, min: 4, max: 9 },
    { id: 'house', count: 12, min: 4, max: 13 },
    { id: 'house', count: 2, stage: [1, 2], min: 6, max: 14 },
    { id: 'round_hut', count: 2, min: 8, max: 15 }, // older homes not yet rebuilt
    { id: 'warehouse', count: 1, min: 4, max: 11 },
    { id: 'smithy', count: 1, min: 4, max: 11 },
    { id: 'granary', count: 1, min: 6, max: 12 },
    { id: 'farm_plot', count: 6, stage: [3, 3, 3, 2, 2, 1], min: 11, max: 19 },
    { id: 'stone_tower', count: 2, min: 12, max: 18 },
  ],
};

export class SettlementDemo {
  readonly blocked: Uint8Array;
  private sprites: Sprite[] = [];
  private placed: { s: Sprite; id: string; stage: ConstructionStage; tiles: number[]; snow: 0 | 1 | 2 }[] = [];

  constructor(
    private world: WorldData,
    private terrain: TerrainRenderer,
    private layer: Container,
    private home: { tx: number; ty: number },
  ) {
    this.blocked = new Uint8Array(world.width * world.height);
  }

  setEra(era: Era) {
    this.sprites.forEach((s) => s.destroy());
    this.sprites = [];
    this.placed = [];
    const { width, height } = this.world;
    const occupied = new Uint8Array(width * height);
    const cleared = new Uint8Array(width * height);
    this.blocked.fill(0);
    const rand = mulberry32(hashSeed(`${this.world.seed}:town:${era}`));

    // candidate tiles sorted by distance (+ jitter so it isn't a perfect circle)
    const R = 22;
    const cands: { x: number; y: number; d: number }[] = [];
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        cands.push({ x: this.home.tx + dx, y: this.home.ty + dy, d: Math.hypot(dx, dy) + rand() * 1.5 });
      }
    }
    cands.sort((a, b) => a.d - b.d);

    for (const o of LAYOUTS[era] ?? []) {
      const type = BUILDING_BY_ID[o.id];
      const { w: fw, h: fh } = type.footprint;
      for (let n = 0; n < o.count; n++) {
        const stage: ConstructionStage = Array.isArray(o.stage) ? o.stage[n % o.stage.length] : (o.stage ?? 3);
        const spot = cands.find((c) => {
          const cx = c.x - Math.floor(fw / 2), cy = c.y - Math.floor(fh / 2);
          const d = Math.hypot(c.x - this.home.tx, c.y - this.home.ty);
          return d >= (o.min ?? 0) && d <= (o.max ?? R) && this.fits(cx, cy, fw, fh, occupied);
        });
        if (!spot) continue;
        const tx = spot.x - Math.floor(fw / 2), ty = spot.y - Math.floor(fh / 2);
        // reserve footprint + 1-tile margin for paths; clear the ground
        for (let y = ty - 1; y <= ty + fh; y++) {
          for (let x = tx - 1; x <= tx + fw; x++) {
            if (x < 0 || y < 0 || x >= width || y >= height) continue;
            const i = y * width + x;
            occupied[i] = 1;
            if (o.id !== 'farm_plot' || (x >= tx && x < tx + fw && y >= ty && y < ty + fh)) cleared[i] = 1;
            if (x >= tx && x < tx + fw && y >= ty && y < ty + fh && o.id !== 'farm_plot') this.blocked[i] = 1;
          }
        }
        const s = new Sprite(buildingTexture(o.id, stage));
        s.anchor.set(0, 1);
        s.position.set(tx * TILE, (ty + fh) * TILE);
        s.zIndex = o.id === 'farm_plot' ? -1e6 : (ty + fh) * TILE - 1;
        this.layer.addChild(s);
        this.sprites.push(s);
        const tiles: number[] = [];
        for (let y = ty; y < ty + fh; y++) for (let x = tx; x < tx + fw; x++) tiles.push(y * width + x);
        this.placed.push({ s, id: o.id, stage, tiles, snow: 0 });
      }
    }
    this.terrain.setCleared(cleared);
  }

  /** Snow on roofs and fields follows the ecology's snow field (0..255 per tile). */
  setSnow(snow: Uint8Array) {
    for (const b of this.placed) {
      let sum = 0;
      for (const i of b.tiles) sum += snow[i];
      const v = sum / b.tiles.length / 255;
      const level: 0 | 1 | 2 = v > 0.35 ? 2 : v > 0.08 ? 1 : 0;
      if (level === b.snow) continue;
      b.snow = level;
      b.s.texture = buildingTexture(b.id, b.stage, level);
    }
  }

  private fits(tx: number, ty: number, fw: number, fh: number, occupied: Uint8Array) {
    const { width, height, biome, river, elevation } = this.world;
    let lo = Infinity, hi = -Infinity;
    for (let y = ty; y < ty + fh; y++) {
      for (let x = tx; x < tx + fw; x++) {
        if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) return false;
        const i = y * width + x;
        const b = biome[i];
        if (occupied[i] || river[i] || isWater(b) || b === Biome.Mountain || b === Biome.Snow) return false;
        lo = Math.min(lo, elevation[i]);
        hi = Math.max(hi, elevation[i]);
      }
    }
    return hi - lo < 0.04; // reasonably flat
  }
}
