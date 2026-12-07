// The band on the map: one sprite per person, positions interpolated between the worker's
// snapshots (every 100 ms). Stone-age clothing (undyed hides), the role prop shows what they
// do (spear for hunters, basket for gatherers, staff for elders). Children are smaller;
// sleepers lie down. Shown at zoom ≥ 0.5, like the animals.

import { Container, Sprite, Texture } from 'pixi.js';
import { COL, Painter, hex } from './sprites/painter';
import { TASK_CANOE, type SocietySnapshot } from '../sim/protocol';
import { Task } from '../sim/people';
import { TILE } from './constants';
import { bakeTribesman, type Dir, type Role, type SpriteSet } from './sprites/tribesman';

const SNAP_MS = 100;
/** a sprite that last moved longer ago than this was standing still: its next move starts a fresh glide */
const MAX_GLIDE_MS = 700;
const SHOW_ZOOM = 0.5;
const DIRS: Dir[] = ['down', 'up', 'right', 'left'];

const sets = new Map<string, SpriteSet>();
function setFor(look: number, flags: number, uid: number, band: number): SpriteSet {
  const role: Role = band & 64 ? 'leader' : flags & 4 ? 'elder' : flags & 2 ? 'villager' : flags & 8 ? 'hunter' : 'gatherer';
  const key = `${look}:${role}:${uid % 4}:${band}`;
  let s = sets.get(key);
  if (!s) {
    s = bakeTribesman({ skin: look & 3, hair: (look >> 2) & 7, hairStyle: (look >> 5) & 1 ? 'long' : 'short', role, hide: uid % 4, band: band & 7, shells: !!(band & 16), ochre: !!(band & 32) });
    sets.set(key, s);
  }
  return s;
}
/** Debug: how many person sprite sets are baked. */
export const spriteSetCount = () => sets.size;
/** Every texture in a sprite set (frames, sitting and working poses). */
function setTextures(o: unknown, out: Texture[] = []): Texture[] {
  if (o instanceof Texture) out.push(o);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) setTextures(v, out);
  return out;
}
/** Free the sprite sets no one on the map wears any more (births, deaths, growing up and new bands
 * keep adding looks; kept forever they fill GPU memory until the WebGL context is lost). */
function sweepSets(inUse: Set<SpriteSet>) {
  for (const [k, set] of sets) if (!inUse.has(set)) { for (const t of setTextures(set)) t.destroy(true); sets.delete(k); }
}

// ── carried loads (drawn over the person) ───────────────────────────────────
const loads = new Map<string, Texture>();
function load(kind: 'wood' | 'basket' | 'meat' | 'pack'): Texture {
  let t = loads.get(kind);
  if (t) return t;
  const p = new Painter(10, 7);
  if (kind === 'wood') {
    // a bundle of branches across the shoulders
    const w = [hex('#8a6a48'), hex('#6a4a2e'), hex('#a08058')];
    for (let k = 0; k < 4; k++) p.line(0, 2 + (k & 1), 9, 1 + k, w[k % 3]);
    p.set(4, 0, hex('#5e4228')); p.set(5, 5, hex('#5e4228'));
  } else if (kind === 'basket') {
    // a full basket on the back: roots and berries showing over the rim
    p.rect(2, 2, 6, 5, (x, y) => ((x + y) & 1 ? hex('#c49a55') : hex('#8e6a34')));
    for (const [x, c] of [[3, '#a0343c'], [4, '#6f8a44'], [5, '#a0343c'], [6, '#c8a060']] as const) p.set(x, 1, hex(c));
  } else if (kind === 'pack') {
    // a trader's hide bundle, tied with thong, a string of shells hanging off it
    p.rect(2, 1, 7, 5, (x, y) => ((x * 3 + y) % 4 === 0 ? hex('#7a5a3a') : hex('#9a7a55')));
    p.vline(5, 1, 5, hex('#4e3420'));
    p.set(2, 6, hex('#ece4d2')); p.set(3, 6, hex('#c8b89a')); p.set(4, 6, hex('#ece4d2'));
  } else {
    // a haunch of meat over the shoulder
    p.ellipse(5, 3, 4, 2.2, hex('#9c3c30'));
    p.hline(2, 7, 2, hex('#c05a48'));
    p.set(1, 3, hex('#ece4d2')); p.set(0, 3, hex('#ece4d2'));
  }
  p.outline(COL.outline);
  t = p.toTexture();
  loads.set(kind, t);
  return t;
}

// ── emotes over the head (sim people.EMOTE) ─────────────────────────────────
const emotes = new Map<number, Texture>();
function emoteTex(e: number): Texture {
  let t = emotes.get(e);
  if (t) return t;
  const p = new Painter(9, 9);
  const W = hex('#f4f1e8');
  // a small speech-balloon backing so it reads on any ground
  p.rect(0, 0, 9, 7, W); p.set(3, 7, W); p.set(3, 8, W); p.set(4, 7, W);
  if (e === 1) { // love: a heart
    const r = hex('#d8404a');
    for (const [x, y] of [[2, 1], [3, 1], [5, 1], [6, 1], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [3, 4], [4, 4], [5, 4], [4, 5]]) p.set(x, y, r);
  } else if (e === 2) { // anger: a jagged red mark
    const r = hex('#c8302a');
    for (const [x, y] of [[1, 1], [2, 2], [3, 3], [4, 4], [3, 5], [5, 1], [6, 2], [7, 1], [5, 3], [6, 4], [7, 5]]) p.set(x, y, r);
  } else if (e === 3) { // talking: three dots
    const d = hex('#3a2c24');
    for (const x of [2, 4, 6]) p.set(x, 3, d);
  } else if (e === 4) { // grief: a tear
    const b = hex('#4a7ab8');
    for (const [x, y] of [[4, 1], [4, 2], [3, 3], [4, 3], [5, 3], [3, 4], [4, 4], [5, 4], [4, 5]]) p.set(x, y, b);
  } else if (e === 5) { // sharing: a drumstick
    const m = hex('#9c3c30'), b = hex('#ece4d2');
    p.ellipse(3, 3, 2, 2, m); p.set(5, 4, b); p.set(6, 5, b); p.set(7, 5, b); p.set(6, 6, b);
  } else if (e === 6) { // hurt: a small grey cloud
    const g = hex('#8a8680');
    p.hline(2, 6, 3, g); p.hline(3, 5, 2, g); p.hline(1, 7, 4, g);
  } else if (e === 7) { // hungry: an empty bowl
    const b = hex('#8a5c34');
    p.hline(1, 7, 3, b); p.hline(2, 6, 4, b); p.hline(3, 5, 5, b);
  } else if (e === 8) { // sick or hurt: a red cross
    const r = hex('#c8302a');
    p.vline(4, 1, 5, r); p.hline(2, 6, 3, r);
  } else if (e === 9) { // a discovery: a spark
    const y = hex('#e8b030');
    for (const [x, yy] of [[4, 1], [4, 2], [4, 4], [4, 5], [2, 3], [3, 3], [5, 3], [6, 3], [3, 2], [5, 4]]) p.set(x, yy, y);
  } else if (e === 10) { // a new baby: a little swaddled bundle
    const c = hex('#c8a878'), f = hex('#f0c8a2');
    p.ellipse(4, 3, 3, 2, c); p.set(2, 3, f); p.set(3, 3, f);
  }
  p.outline(COL.outline);
  t = p.toTexture();
  emotes.set(e, t);
  return t;
}

// tasks shown sitting, or crouched at work (when not walking)
const SIT = new Set<number>([Task.Socialize, Task.Eat, Task.Knap, Task.Idle]);
const WORK = new Set<number>([Task.Gather, Task.Build, Task.Tend, Task.Scavenge, Task.Fish, Task.MakeFire, Task.Wood, Task.Cook, Task.Dry]);

/** A dog at heel: a small grey-brown cur, two walking frames, facing right (flipped for left). */
const DOG_COLS = ['#8a6a48', '#6e5a48', '#b09068', '#4a4038'];
const dogTex = new Map<string, Texture>();
export function dog(coat: number, frame: number, lying: boolean): Texture {
  const key = `${coat}:${frame}:${lying}`;
  let t = dogTex.get(key);
  if (t) return t;
  const p = new Painter(10, 7);
  const c = hex(DOG_COLS[coat % DOG_COLS.length]), d = hex('#2e241c'), belly = hex('#c8b090');
  if (lying) {
    p.rect(1, 4, 7, 2, c); p.rect(7, 3, 2, 2, c); p.set(8, 2, c); p.set(0, 5, c); p.set(8, 4, d);
  } else {
    p.rect(2, 2, 6, 2, c); p.hline(3, 6, 4, belly); // body
    p.rect(7, 0, 2, 2, c); p.set(9, 1, c); p.set(7, 0, d); p.set(9, 1, d); // head, ear, nose
    p.set(1, 1, c); p.set(0, 0, c); // tail up
    const legs = frame ? [2, 7] : [3, 6];
    for (const lx of legs) { p.set(lx, 4, c); p.set(lx, 5, d); }
  }
  p.outline(COL.outline);
  t = p.toTexture();
  dogTex.set(key, t);
  return t;
}

let canoeTex: Texture | null = null;
/** A dugout: a hollowed log, dark inside, with a paddle resting across it. */
function canoe(): Texture {
  if (canoeTex) return canoeTex;
  const p = new Painter(20, 6);
  const wood = hex('#7a5232'), dark = hex('#4a3020'), light = hex('#9a6c42');
  p.hline(2, 17, 1, light); p.rect(1, 2, 18, 2, wood); p.hline(2, 17, 4, dark);
  p.hline(4, 15, 2, dark); // the hollow
  p.set(0, 2, wood); p.set(19, 2, wood); // blunt ends
  p.line(13, 0, 17, 3, hex('#b08a5a')); // paddle
  p.outline(COL.outline);
  canoeTex = p.toTexture();
  return canoeTex;
}

interface Person {
  boat?: Sprite;
  dog?: Sprite;
  s: Sprite; set: SpriteSet; key: string; carry: Sprite; bubble: Sprite; emote: number;
  px: number; py: number; tx: number; ty: number;
  /** when the sprite set off for (tx, ty), and over how long: the time since its last move (people at
   * home in a big band are stepped every few ticks; they glide between their steps, not hop) */
  at: number; dur: number;
  dir: number; moving: number; task: number; flags: number; seen: number;
}

export class PeopleLayer {
  /** H toggles the bubbles over heads */
  bubbles = true;
  readonly view = new Container({ sortableChildren: true });
  private live = new Map<number, Person>();
  private gen = 0;

  setSnapshot(f: SocietySnapshot, now: number) {
    this.gen++;
    for (let k = 0; k < f.count; k++) {
      const uid = f.uid[k];
      const key = `${f.look[k]}:${f.flags[k] & 14}:${f.band[k]}`;
      let p = this.live.get(uid);
      if (!p) {
        const set = setFor(f.look[k], f.flags[k], uid, f.band[k]);
        const s = new Sprite(set.down[0]);
        s.anchor.set(0.5, 14 / 15);
        const carry = new Sprite();
        carry.anchor.set(0.5, 1);
        carry.visible = false;
        const bubble = new Sprite();
        bubble.anchor.set(0.5, 1);
        bubble.visible = false;
        this.view.addChild(s, carry, bubble);
        p = { s, set, key, carry, bubble, emote: 0, px: f.x[k], py: f.y[k], tx: f.x[k], ty: f.y[k], at: now, dur: SNAP_MS, dir: 0, moving: 0, task: 0, flags: f.flags[k], seen: 0 };
        this.live.set(uid, p);
      } else {
        if (f.x[k] !== p.tx || f.y[k] !== p.ty) {
          const t = Math.min(1, (now - p.at) / p.dur), since = now - p.at;
          p.px = p.px + (p.tx - p.px) * t;
          p.py = p.py + (p.ty - p.py) * t;
          p.tx = f.x[k]; p.ty = f.y[k];
          p.dur = since > MAX_GLIDE_MS ? SNAP_MS : Math.max(SNAP_MS, since);
          p.at = now;
          if (Math.hypot(p.tx - p.px, p.ty - p.py) > 4) { p.px = p.tx; p.py = p.ty; }
        }
        if (p.key !== key) { p.key = key; p.set = setFor(f.look[k], f.flags[k], uid, f.band[k]); } // grew up, grew old
      }
      p.dir = f.dir[k]; p.moving = f.moving[k]; p.task = f.task[k]; p.flags = f.flags[k]; p.emote = f.emote[k];
      p.seen = this.gen;
    }
    for (const [uid, p] of this.live) if (p.seen !== this.gen) { p.s.destroy(); p.carry.destroy(); p.bubble.destroy(); p.dog?.destroy(); p.boat?.destroy(); this.live.delete(uid); }
    if (this.gen % 300 === 0 && sets.size > this.live.size + 16) {
      for (const p of this.live.values()) if (!p.s.destroyed) p.s.texture = p.set.down[0]; // nothing points at a freed frame
      sweepSets(new Set([...this.live.values()].map((p) => p.set)));
    }
  }

  frame(now: number, x0: number, y0: number, x1: number, y1: number, zoom: number) {
    const on = zoom >= SHOW_ZOOM;
    this.view.visible = on;
    if (!on) return;
    if (!this.marker) {
      const m = new Painter(7, 5);
      for (let y = 0; y < 4; y++) m.hline(y, 6 - y, y, hex('#e8c050'));
      m.outline(COL.outline);
      this.marker = new Sprite(m.toTexture());
      this.marker.anchor.set(0.5, 1);
      this.view.addChild(this.marker);
    }
    const sel = this.selected ? this.live.get(this.selected) : undefined;
    this.marker.visible = !!sel && sel.s.visible !== false;
    const m = 2 * TILE;
    for (const [uid, p] of this.live) {
      const t = Math.min(1, (now - p.at) / p.dur);
      const x = (p.px + (p.tx - p.px) * t) * TILE, y = (p.py + (p.ty - p.py) * t) * TILE;
      const vis = x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
      p.s.visible = vis;
      p.carry.visible = false;
      p.bubble.visible = false;
      if (p.dog) p.dog.visible = false;
      if (p.boat) p.boat.visible = false;
      if (!vis) continue;
      if (p.emote && this.bubbles) {
        p.bubble.texture = emoteTex(p.emote);
        p.bubble.visible = true;
        p.bubble.position.set(Math.round(x) + 3, Math.round(y) - (p.task === Task.Sleep && !p.moving ? 8 : 15) + (Math.floor(now / 400 + uid) % 2));
        p.bubble.zIndex = 1e8 + y;
      }
      const sleeping = p.task === Task.Sleep && !p.moving; // walk to bed upright, lie down once there
      const child = (p.flags & 2) !== 0;
      p.s.position.set(Math.round(x), Math.round(y));
      p.s.zIndex = y;
      p.s.scale.set(child ? 0.75 : 1);
      p.s.rotation = sleeping ? -Math.PI / 2 : 0; // lying down
      const dir = DIRS[p.dir] ?? 'down';
      let tex: Texture;
      if (sleeping) tex = p.set.right[0];
      else if (p.moving) tex = p.set[dir][Math.floor((now + uid * 53) / (p.moving === 2 ? 80 : 160)) % 4];
      else if (p.task === Task.Knap) tex = p.set.work[dir][Math.floor((now + uid * 37) / 260) % 2]; // striking stone, sitting
      else if (WORK.has(p.task)) tex = p.set.work[dir][Math.floor((now + uid * 37) / 420) % 2];
      else if (SIT.has(p.task)) tex = p.set.sit[dir];
      else tex = p.set[dir][0];
      if (p.task === TASK_CANOE) {
        // afloat: sitting in a dugout that bobs on the water
        tex = p.set.sit[dir === 'up' || dir === 'down' ? 'right' : dir];
        if (!p.boat) { p.boat = new Sprite(canoe()); p.boat.anchor.set(0.5, 1); this.view.addChild(p.boat); }
        const bob = Math.floor((now + uid * 41) / 500) % 2;
        p.boat.scale.set(dir === 'left' ? -1 : 1, 1);
        p.boat.position.set(Math.round(x), Math.round(y) + 1 + bob);
        p.boat.zIndex = y + 0.2;
        p.boat.visible = true;
        p.s.position.set(Math.round(x), Math.round(y) - 1 + bob);
      }
      if (p.s.texture !== tex) p.s.texture = tex;
      if (uid === this.selected && this.marker) { this.marker.position.set(Math.round(x), Math.round(y) - (sleeping ? 9 : 19) - (Math.floor(now / 300) % 2)); this.marker.zIndex = 1e9; this.marker.visible = true; }
      // a dog at heel: trots behind when they walk, lies beside them otherwise
      if (p.flags & 128) {
        if (!p.dog) { p.dog = new Sprite(); p.dog.anchor.set(0.5, 1); this.view.addChild(p.dog); }
        const dx = p.dir === 2 ? -1 : p.dir === 3 ? 1 : 0, dy = p.dir === 0 ? -1 : p.dir === 1 ? 1 : 0;
        const back = p.moving ? 9 : 7;
        const lying = !p.moving && (sleeping || SIT.has(p.task));
        p.dog.texture = dog(uid, Math.floor((now + uid * 31) / (p.moving === 2 ? 90 : 170)) % 2 * (p.moving ? 1 : 0), lying);
        const facingLeft = p.dir === 3 || (p.dir !== 2 && uid % 2 === 0);
        p.dog.scale.set(facingLeft ? -1 : 1, 1);
        p.dog.position.set(Math.round(x + dx * back + (dy ? (uid % 2 ? 6 : -6) : 0)), Math.round(y + 1 + dy * 4));
        p.dog.zIndex = y + 1 + dy * 4;
        p.dog.visible = true;
      }
      // what they carry: firewood, a full basket, or meat home from a kill
      const kind = (p.flags & 112) === 112 ? 'pack' : p.flags & 64 ? 'meat' : p.flags & 32 ? 'wood' : p.flags & 16 ? 'basket' : null;
      if (kind && !sleeping) {
        p.carry.texture = load(kind);
        p.carry.visible = true;
        // a basket rides at the hip, wood and meat across the shoulders
        const side = kind === 'wood' ? 0 : (p.dir === 3 ? -4 : 4) * (kind === 'meat' ? 0.75 : 1);
        p.carry.position.set(Math.round(x + side), Math.round(y) - (kind === 'basket' ? 2 : kind === 'meat' || kind === 'pack' ? 7 : child ? 7 : 9));
        p.carry.zIndex = y + 0.1;
        p.carry.scale.set((child ? 0.75 : 1) * (kind === 'wood' ? 1 : 0.75));
      }
    }
  }

  /** The person under a world point (px), within `r` px of their body: their uid, or 0. */
  pick(wx: number, wy: number, r = 12): number {
    let best = 0, bd = r;
    for (const [uid, p] of this.live) {
      const d = Math.hypot(p.tx * TILE - wx, p.ty * TILE - 7 - wy); // aim at the middle of the body
      if (d < bd) { bd = d; best = uid; }
    }
    return best;
  }
  /** Where a person is drawn right now (px), for following them. */
  where(uid: number): { x: number; y: number } | null {
    const p = this.live.get(uid);
    return p ? { x: p.s.x, y: p.s.y } : null;
  }
  /** The selected person gets a small gold marker over their head. */
  selected = 0;
  private marker: Sprite | null = null;

  /** The person nearest a world point (px), skipping anyone already within `skip` px of it. */
  nearest(wx: number, wy: number, skip = 0): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null, bd = Infinity;
    for (const p of this.live.values()) {
      const x = p.tx * TILE, y = p.ty * TILE, d = Math.hypot(x - wx, y - wy);
      if (d > skip && d < bd) { bd = d; best = { x, y }; }
    }
    return best;
  }

    destroy() { this.view.destroy({ children: true }); }
}
