// Animals on the map: one sprite per live animal, positions interpolated between the
// worker's snapshots (every 100 ms) so motion is smooth at 60 fps. Shown at zoom ≥ 0.5.
// Carcasses are small bone-and-blood marks.

import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { FaunaSnapshot } from '../sim/protocol';
import { SPECIES } from '../sim/species';
import { TILE } from './constants';
import { animalFrames, type AnimalFrames, type Pose } from './sprites/animals';

const SNAP_MS = 100;
const SHOW_ZOOM = 0.5;

interface Live {
  s: Sprite;
  frames: AnimalFrames;
  key: string;
  flags: number;
  px: number; py: number; // where it was drawn when the latest snapshot arrived
  tx: number; ty: number; // latest snapshot position
  anim: number;
  facing: number;
  seen: number;
}

export class AnimalLayer {
  readonly view = new Container({ sortableChildren: true });
  private carcassLayer = new Graphics();
  private live = new Map<number, Live>();
  private snapAt = 0;
  private gen = 0;

  constructor() {
    this.view.addChild(this.carcassLayer);
    this.carcassLayer.zIndex = -1e9;
  }

  setSnapshot(f: FaunaSnapshot, now: number) {
    const t = Math.min(1, (now - this.snapAt) / SNAP_MS);
    this.snapAt = now;
    this.gen++;
    for (let k = 0; k < f.count; k++) {
      const uid = f.uid[k];
      const key = SPECIES[f.species[k]].key;
      let a = this.live.get(uid);
      if (!a) {
        const frames = animalFrames(key, (f.flags[k] & 1) === 1, (f.flags[k] & 2) === 2);
        const s = new Sprite(frames.frames.stand);
        s.anchor.set(frames.ax / frames.w, frames.ay / frames.h);
        this.view.addChild(s);
        a = { s, frames, key, flags: f.flags[k], px: f.x[k], py: f.y[k], tx: f.x[k], ty: f.y[k], anim: 0, facing: 1, seen: 0 };
        this.live.set(uid, a);
      } else {
        // continue from where it is on screen now
        a.px = a.px + (a.tx - a.px) * t;
        a.py = a.py + (a.ty - a.py) * t;
        a.tx = f.x[k]; a.ty = f.y[k];
        if (Math.hypot(a.tx - a.px, a.ty - a.py) > 6) { a.px = a.tx; a.py = a.ty; } // teleport guard
        if (a.flags !== f.flags[k]) { // grew up
          a.flags = f.flags[k];
          a.frames = animalFrames(key, (a.flags & 1) === 1, (a.flags & 2) === 2);
          a.s.anchor.set(a.frames.ax / a.frames.w, a.frames.ay / a.frames.h);
        }
      }
      a.anim = f.anim[k];
      a.facing = f.facing[k];
      a.seen = this.gen;
    }
    for (const [uid, a] of this.live) if (a.seen !== this.gen) { a.s.destroy(); this.live.delete(uid); }
    // carcasses
    const g = this.carcassLayer;
    g.clear();
    for (let c = 0; c < f.carcX.length; c++) {
      const x = Math.round(f.carcX[c] * TILE), y = Math.round(f.carcY[c] * TILE);
      g.rect(x - 3, y - 1, 6, 2).fill({ color: 0x6a1e18, alpha: 0.8 });
      g.rect(x - 2, y - 2, 1, 1).fill(0xe8e0d0).rect(x, y - 2, 1, 1).fill(0xe8e0d0).rect(x + 2, y - 1, 1, 1).fill(0xe8e0d0);
    }
  }

  /** Call every frame. */
  frame(now: number, x0: number, y0: number, x1: number, y1: number, zoom: number) {
    const on = zoom >= SHOW_ZOOM;
    this.view.visible = on;
    if (!on) return;
    const t = Math.min(1, (now - this.snapAt) / SNAP_MS);
    const m = 2 * TILE;
    for (const [uid, a] of this.live) {
      const x = (a.px + (a.tx - a.px) * t) * TILE, y = (a.py + (a.ty - a.py) * t) * TILE;
      const vis = x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
      a.s.visible = vis;
      if (!vis) continue;
      a.s.position.set(Math.round(x), Math.round(y));
      a.s.zIndex = y;
      a.s.scale.x = a.facing < 0 ? -1 : 1;
      let pose: Pose = 'stand';
      if (a.anim === 1 || a.anim === 2) {
        const step = Math.floor((now + uid * 37) / (a.anim === 2 ? 70 : 150)) % 4;
        pose = step === 1 ? 'stepA' : step === 3 ? 'stepB' : 'stand';
      } else if (a.anim === 3) pose = 'eat';
      else if (a.anim === 4) pose = 'sleep';
      const tex: Texture = a.frames.frames[pose];
      if (a.s.texture !== tex) a.s.texture = tex;
    }
  }

  destroy() { this.view.destroy({ children: true }); }
}
