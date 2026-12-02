// Debug heatmaps of the ecology fields (V cycles through them). One pixel per tile,
// stretched to the map. Water stays clear. A small label names the field while one is shown.

import { Sprite, Texture } from 'pixi.js';
import type { NatureSnapshot } from '../sim/protocol';
import type { WorldData } from '../sim/worldgen';
import { isWater } from '../sim/biomes';
import { TILE } from './constants';

const MODES = ['off', 'grass', 'shrub', 'trees', 'soil', 'snow', 'vigor', 'berries', 'floodplain', 'flood', 'silt'] as const;
type Mode = (typeof MODES)[number];

// dark violet → teal → yellow (readable on any terrain)
const RAMP: [number, number, number][] = [[40, 18, 70], [50, 90, 140], [40, 150, 130], [120, 200, 80], [250, 230, 60]];
function ramp(v: number): [number, number, number] {
  const x = Math.min(0.9999, Math.max(0, v)) * (RAMP.length - 1);
  const k = Math.floor(x), t = x - k;
  const a = RAMP[k], b = RAMP[k + 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export class Heatmap {
  readonly sprite: Sprite;
  private canvas = document.createElement('canvas');
  private mode: Mode = 'off';
  private nature: NatureSnapshot | null = null;
  private label: HTMLDivElement | null = null;
  private world: WorldData;

  constructor(world: WorldData) {
    this.world = world;
    this.canvas.width = world.width;
    this.canvas.height = world.height;
    const tex = Texture.from(this.canvas);
    tex.source.scaleMode = 'nearest';
    this.sprite = new Sprite(tex);
    this.sprite.scale.set(TILE);
    this.sprite.alpha = 0.7;
    this.sprite.visible = false;
  }

  cycle() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.redraw();
  }

  setNature(n: NatureSnapshot) {
    this.nature = n;
    if (this.mode !== 'off') this.redraw();
  }

  private redraw() {
    const on = this.mode !== 'off' && !!this.nature;
    this.sprite.visible = on;
    this.setLabel(this.mode === 'off' ? null : `${this.mode} (V: next)`);
    if (!on) return;
    const field = this.mode === 'floodplain' ? this.world.floodplain : this.nature![this.mode as Exclude<Mode, 'off' | 'floodplain'>];
    if (!field) return;
    const ctx = this.canvas.getContext('2d')!;
    const img = ctx.createImageData(this.world.width, this.world.height);
    for (let i = 0; i < field.length; i++) {
      if (isWater(this.world.biome[i])) continue;
      const [r, g, b] = ramp(field[i] / 255);
      img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.sprite.texture.source.update();
  }

  private setLabel(text: string | null) {
    if (!text) { this.label?.remove(); this.label = null; return; }
    if (!this.label) {
      this.label = document.createElement('div');
      Object.assign(this.label.style, {
        position: 'fixed', left: '12px', bottom: '12px', padding: '3px 8px',
        background: '#0b1a29cc', color: '#e8eef3', font: '12px ui-monospace, monospace', pointerEvents: 'none',
      });
      document.body.appendChild(this.label);
    }
    this.label.textContent = text;
  }

  destroy() {
    this.setLabel(null);
    this.sprite.destroy({ texture: true });
  }
}
