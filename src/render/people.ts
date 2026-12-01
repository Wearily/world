// The band on the map: one sprite per person, positions interpolated between the worker's
// snapshots (every 100 ms). Stone-age clothing (undyed hides), the role prop shows what they
// do (spear for hunters, basket for gatherers, staff for elders). Children are smaller;
// sleepers lie down. Shown at zoom ≥ 0.5, like the animals.

import { Container, Sprite, type Texture } from 'pixi.js';
import type { SocietySnapshot } from '../sim/protocol';
import { Task } from '../sim/people';
import { TILE } from './constants';
import { bakeTribesman, type Dir, type Role, type SpriteSet } from './sprites/tribesman';

const SNAP_MS = 100;
const SHOW_ZOOM = 0.5;
const DIRS: Dir[] = ['down', 'up', 'right', 'left'];

const sets = new Map<string, SpriteSet>();
function setFor(look: number, flags: number, uid: number): SpriteSet {
  const role: Role = flags & 4 ? 'elder' : flags & 2 ? 'villager' : flags & 8 ? 'hunter' : 'gatherer';
  const key = `${look}:${role}:${uid % 4}`;
  let s = sets.get(key);
  if (!s) {
    s = bakeTribesman({ skin: look & 3, hair: (look >> 2) & 7, hairStyle: (look >> 5) & 1 ? 'long' : 'short', role, hide: uid % 4 });
    sets.set(key, s);
  }
  return s;
}

interface Person {
  s: Sprite; set: SpriteSet; key: string;
  px: number; py: number; tx: number; ty: number;
  dir: number; moving: number; task: number; flags: number; seen: number;
}

export class PeopleLayer {
  readonly view = new Container({ sortableChildren: true });
  private live = new Map<number, Person>();
  private snapAt = 0;
  private gen = 0;

  setSnapshot(f: SocietySnapshot, now: number) {
    const t = Math.min(1, (now - this.snapAt) / SNAP_MS);
    this.snapAt = now;
    this.gen++;
    for (let k = 0; k < f.count; k++) {
      const uid = f.uid[k];
      const key = `${f.look[k]}:${f.flags[k] & 14}`;
      let p = this.live.get(uid);
      if (!p) {
        const set = setFor(f.look[k], f.flags[k], uid);
        const s = new Sprite(set.down[0]);
        s.anchor.set(0.5, 14 / 15);
        this.view.addChild(s);
        p = { s, set, key, px: f.x[k], py: f.y[k], tx: f.x[k], ty: f.y[k], dir: 0, moving: 0, task: 0, flags: f.flags[k], seen: 0 };
        this.live.set(uid, p);
      } else {
        p.px = p.px + (p.tx - p.px) * t;
        p.py = p.py + (p.ty - p.py) * t;
        p.tx = f.x[k]; p.ty = f.y[k];
        if (Math.hypot(p.tx - p.px, p.ty - p.py) > 4) { p.px = p.tx; p.py = p.ty; }
        if (p.key !== key) { p.key = key; p.set = setFor(f.look[k], f.flags[k], uid); } // grew up, grew old
      }
      p.dir = f.dir[k]; p.moving = f.moving[k]; p.task = f.task[k]; p.flags = f.flags[k];
      p.seen = this.gen;
    }
    for (const [uid, p] of this.live) if (p.seen !== this.gen) { p.s.destroy(); this.live.delete(uid); }
  }

  frame(now: number, x0: number, y0: number, x1: number, y1: number, zoom: number) {
    const on = zoom >= SHOW_ZOOM;
    this.view.visible = on;
    if (!on) return;
    const t = Math.min(1, (now - this.snapAt) / SNAP_MS);
    const m = 2 * TILE;
    for (const [uid, p] of this.live) {
      const x = (p.px + (p.tx - p.px) * t) * TILE, y = (p.py + (p.ty - p.py) * t) * TILE;
      const vis = x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
      p.s.visible = vis;
      if (!vis) continue;
      const sleeping = p.task === Task.Sleep;
      const child = (p.flags & 2) !== 0;
      p.s.position.set(Math.round(x), Math.round(y));
      p.s.zIndex = y;
      p.s.scale.set(child ? 0.75 : 1);
      p.s.rotation = sleeping ? -Math.PI / 2 : 0; // lying down
      const dir = DIRS[p.dir] ?? 'down';
      let frame = 0;
      if (p.moving && !sleeping) frame = Math.floor((now + uid * 53) / (p.moving === 2 ? 80 : 160)) % 4;
      const tex: Texture = sleeping ? p.set.right[0] : p.set[dir][frame];
      if (p.s.texture !== tex) p.s.texture = tex;
    }
  }

  destroy() { this.view.destroy({ children: true }); }
}
