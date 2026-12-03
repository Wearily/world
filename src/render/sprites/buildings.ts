// Building sprites, drawn in code. Each building = canvas of (footprint × TILE)
// wide and (footprint × TILE + rise) tall, in the same 3/4 top-down view as the
// characters: you see the roof from above and the front wall facing you.
//
// Construction stages are generated from the finished drawing, so every new
// building gets Planned → Foundation → Frame → Complete for free.

import type { Texture } from 'pixi.js';
import { BUILDING_BY_ID, type ConstructionStage } from '../../sim/buildingTypes';
import { hash2 } from '../../sim/rng';
import { TILE } from '../constants';
import { COL, MAT, Painter, hex, mul, type Fill, type Material } from './painter';
import type { RGBA } from './pixelArt';

interface Geo { W: number; H: number; rise: number; fw: number; fh: number }
interface Art {
  rise: number; // px the sprite extends above its footprint
  /** draws the finished building; returns the y where the roof ends and the walls begin */
  draw: (p: Painter, g: Geo) => number;
}

const shadowA = (a: number) => [0, 0, 0, a] as const;

// ── Shared building shapes ────────────────────────────────────────────────

interface GableOpts {
  wall: Material;
  roof: Material;
  wallH: number;
  hip?: boolean;
  door?: 'wood' | 'open' | 'double' | 'none';
  doorW?: number;
  doorH?: number;
  windows?: number;
  storeys?: 1 | 2;
  upperWall?: Material;
  frame?: boolean; // timber-frame beams over the wall
  chimney?: boolean;
  stilts?: number; // raise the building on posts (granary)
  openFront?: boolean; // workshop: no front wall, you see inside
}

function gable(p: Painter, g: Geo, o: GableOpts): number {
  const { W, H } = g;
  const stilts = o.stilts ?? 0;
  const base = H - 2 - stilts; // bottom row of the wall
  const wallTop = base - o.wallH + 1;
  const roofTop = o.chimney ? 3 : 1;
  const roofBottom = wallTop + 1;
  const ridge = roofTop + Math.round((roofBottom - roofTop) * 0.38);
  const wx0 = 2, wx1 = W - 3;

  if (stilts) {
    for (const x of [3, 4, (W >> 1) - 1, W - 5, W - 4]) p.vline(x, base + 1, H - 2, x % 2 ? COL.wood : COL.woodDark);
    p.line(4, H - 2, W - 5, base + 1, COL.woodDark);
  }

  // Walls
  p.rect(wx0, wallTop, wx1 - wx0 + 1, base - wallTop + 1, o.wall);
  if (o.storeys === 2 && o.upperWall) p.rect(wx0, wallTop, wx1 - wx0 + 1, Math.floor(o.wallH / 2), o.upperWall);
  if (o.frame) {
    const beam = COL.woodDark;
    p.hline(wx0, wx1, wallTop + 2, beam);
    for (let x = wx0; x <= wx1; x += 7) p.vline(x, wallTop + 2, base, beam);
    p.vline(wx1, wallTop + 2, base, beam);
    for (let x = wx0; x + 7 <= wx1; x += 14) p.line(x, wallTop + 2, x + 7, wallTop + 2 + Math.min(6, o.wallH - 5), beam);
  }
  p.hline(wx0, wx1, base, (x, y) => mul(o.wall(x, y), 0.7)); // foundation line
  p.vline(wx0, wallTop, base, (x, y) => mul(o.wall(x, y), 1.12)); // lit corner
  p.vline(wx1, wallTop, base, (x, y) => mul(o.wall(x, y), 0.8)); // shaded corner

  // Open front (workshop): dark interior with a workbench and tools on the back wall
  if (o.openFront) {
    p.rect(wx0 + 2, wallTop + 3, wx1 - wx0 - 3, base - wallTop - 3, hex('#3a2a20'));
    for (const x of [wx0, wx0 + 1, wx1 - 1, wx1]) p.vline(x, wallTop, base, COL.wood);
    p.rect(wx0 + 4, base - 4, wx1 - wx0 - 7, 2, COL.woodLight);
    p.vline(wx0 + 5, base - 2, base, COL.woodDark);
    p.vline(wx1 - 4, base - 2, base, COL.woodDark);
    for (let x = wx0 + 5; x < wx1 - 4; x += 4) p.vline(x, wallTop + 5, wallTop + 7, COL.stoneLight);
    p.rect(wx0 + 8, base - 6, 3, 2, COL.stoneDark);
  }

  // Door
  let dw = 0, dx = 0, dh = 0;
  if (!o.openFront && o.door !== 'none') {
    dw = o.doorW ?? 5;
    dh = Math.min(o.doorH ?? 8, base - wallTop - 3);
    dx = Math.round((wx0 + wx1 + 1) / 2 - dw / 2);
    p.rect(dx - 1, base - dh, dw + 2, dh + 1, COL.woodDark);
    const fill: Fill =
      o.door === 'open' ? COL.doorDark
        : o.door === 'double' ? (x) => (x === dx + (dw >> 1) ? COL.woodDark : (x - dx) % 2 ? COL.wood : COL.woodLight)
          : (x) => ((x - dx) % 2 ? COL.wood : COL.woodLight);
    p.rect(dx, base - dh + 1, dw, dh, fill);
    if (o.door === 'wood') p.set(dx + dw - 2, base - (dh >> 1), COL.yellow); // handle
  }

  // Windows
  const win = (x: number, y: number) => {
    p.rect(x - 1, y - 1, 5, 5, COL.woodLight);
    p.rect(x, y, 3, 3, COL.glass);
    p.set(x, y, COL.glassLight);
  };
  const n = o.windows ?? 0;
  if (n) {
    const wy = o.storeys === 2 ? base - 8 : Math.max(wallTop + 4, base - dh + 1);
    const leftSpan = [wx0 + 3, dx - 6], rightSpan = [dx + dw + 3, wx1 - 6];
    const perSide = Math.ceil(n / 2);
    for (let k = 0; k < perSide; k++) {
      const t = (k + 1) / (perSide + 1);
      win(Math.round(leftSpan[0] + (leftSpan[1] - leftSpan[0]) * t), wy);
      if (k * 2 + 1 < n) win(Math.round(rightSpan[0] + (rightSpan[1] - rightSpan[0]) * t), wy);
    }
    if (o.storeys === 2) {
      const count = n + 1;
      for (let k = 0; k < count; k++) win(Math.round(wx0 + 3 + ((wx1 - wx0 - 8) * (k + 0.5)) / count), wallTop + 4);
    }
  }

  // Roof: back slope (darker), ridge cap, front slope (lit), dark eave
  for (let y = roofTop; y <= roofBottom; y++) {
    const inset = o.hip && y < ridge ? ridge - y : 0;
    for (let x = 1 + inset; x <= W - 2 - inset; x++) {
      let c = o.roof(x, y);
      if (y < ridge) c = mul(c, 0.8);
      else if (y === ridge) c = mul(c, 1.2);
      else c = mul(c, 1.08 - (0.18 * (y - ridge)) / Math.max(1, roofBottom - ridge));
      if (y === roofBottom) c = mul(c, 0.68);
      p.set(x, y, c);
    }
  }
  p.hline(wx0, wx1, roofBottom + 1, shadowA(0.35)); // eave shadow on the wall

  if (o.chimney) {
    const cx = Math.round(W * 0.68);
    p.rect(cx, 0, 4, ridge + 2, MAT.stone);
    p.hline(cx, cx + 3, 0, COL.doorDark);
    p.vline(cx + 3, 1, ridge + 1, (x, y) => mul(MAT.stone(x, y), 0.75));
  }
  return roofBottom + 1;
}

function roundHut(p: Painter, g: Geo, o: { wall?: Material; roof: Material; wallH: number; tent?: boolean }): number {
  const { W, H } = g;
  const cx = W / 2, base = H - 2;
  const lit = (c: readonly [number, number, number, number?], x: number, l: number, r: number) =>
    mul(c, 1.15 - (0.4 * (x + 0.5 - l)) / Math.max(1, r - l));

  let roofBottom = base;
  if (o.wall && !o.tent) {
    const wallTop = base - o.wallH + 1;
    const rx = (W - 4) / 2;
    for (let y = wallTop; y <= base; y++) {
      for (let x = 2; x <= W - 3; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const curve = Math.round(3 * (1 - Math.sqrt(Math.max(0, 1 - dx * dx))));
        if (y <= base - curve) p.set(x, y, lit(o.wall(x, y), x, 2, W - 3));
      }
    }
    // arched doorway
    const dh = Math.min(8, o.wallH - 1);
    p.rect(cx - 3, base - dh + 1, 6, dh, COL.doorDark);
    p.hline(cx - 2, cx + 1, base - dh, COL.doorDark);
    p.vline(cx - 4, base - dh + 1, base, COL.woodDark);
    p.vline(cx + 3, base - dh + 1, base, COL.woodDark);
    roofBottom = wallTop + 2;
  }

  const tip = 2;
  for (let y = tip; y <= roofBottom; y++) {
    const t = (y - tip) / (roofBottom - tip);
    const hw = (W / 2 - 1) * (0.1 + 0.9 * Math.pow(t, o.tent ? 0.95 : 0.7));
    for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
      const dx = (x + 0.5 - cx) / hw;
      if (Math.abs(dx) > 1) continue;
      const bottom = roofBottom - Math.round(2 * dx * dx);
      if (y > bottom) continue;
      if (!o.tent && y === bottom && hash2(x, y, 31) < 0.35) continue; // ragged thatch edge
      let c = lit(o.roof(x, y), x, cx - hw, cx + hw);
      if (y === bottom) c = mul(c, 0.75);
      p.set(x, y, c);
    }
  }

  if (o.tent) {
    // seams converging at the tip, door flap, crossed poles
    for (const k of [-0.5, 0.5]) p.line(cx, tip + 1, cx + k * (W / 2 - 2), base - 1, hex('#8e6a48'));
    for (let k = 0; k <= 9; k++) {
      const half = Math.floor((9 - k) / 2.2);
      p.hline(Math.round(cx - half), Math.round(cx + half) - 1, base - k, COL.doorDark);
    }
    p.line(cx - 4, base, cx - 1, base - 9, hex('#d2b48a'));
    p.line(cx - 1, tip + 2, cx - 4, 0, COL.woodDark);
    p.line(cx, tip + 2, cx + 3, 0, COL.woodDark);
    return Math.round(H * 0.5);
  }
  p.set(cx - 1, tip - 1, COL.woodDark); // roof peak post
  p.set(cx - 1, tip - 2, COL.woodDark);
  return roofBottom - 1;
}

function standingStone(p: Painter, x: number, y: number, h: number) {
  p.rect(x, y - h + 1, 3, h, (xx, yy) => (xx === x ? COL.stoneLight : xx === x + 2 ? COL.stoneDark : MAT.stone(xx, yy)));
  p.set(x, y - h + 1, null);
  p.hline(x, x + 2, y + 1, shadowA(0.3));
}

// ── Catalog art ──────────────────────────────────────────────────────────

const ART: Record<string, Art> = {
  // Era 1 — Camp
  tent: { rise: 4, draw: (p, g) => roundHut(p, g, { roof: MAT.hide, wallH: 0, tent: true }) },

  campfire: {
    rise: 2,
    draw: (p, g) => {
      const cy = g.H - 5;
      p.ellipse(8, cy, 6.5, 3.2, (x, y) => (hash2(x, y, 40) < 0.5 ? COL.stoneLight : MAT.stone(x, y)));
      p.ellipse(8, cy, 4.3, 1.9, hex('#4a4440'));
      p.line(4, cy + 1, 11, cy - 2, COL.wood);
      p.line(4, cy - 2, 11, cy + 1, COL.woodDark);
      p.ellipse(8, cy - 2, 3.5, 3, COL.fire3);
      p.ellipse(8, cy - 3, 2.5, 3.5, COL.fire2);
      p.ellipse(8, cy - 3, 1.3, 2.2, COL.fire1);
      p.set(6, cy - 8, COL.fire2);
      p.set(10, cy - 9, COL.fire1);
      return cy - 4;
    },
  },

  drying_rack: {
    rise: 10,
    draw: (p, g) => {
      const b = g.H - 2;
      for (const x of [3, 28]) {
        p.line(x - 2, b, x, 6, COL.wood);
        p.line(x + 2, b, x, 6, COL.woodDark);
      }
      p.hline(2, 29, 7, COL.woodDark);
      const items = [hex('#8a3a2a'), hex('#8c9cab'), hex('#a3442f'), hex('#c4a47a'), hex('#8a3a2a'), hex('#8c9cab')];
      items.forEach((c, i) => {
        const x = 7 + i * 3.6;
        const len = 7 + Math.floor(hash2(i, 0, 41) * 5);
        if (c === items[3]) p.rect(Math.round(x) - 1, 8, 3, len, MAT.hide);
        else {
          p.vline(Math.round(x), 8, 8 + len, c);
          p.vline(Math.round(x) + 1, 9, 7 + len, mul(c, 0.8));
        }
      });
      p.hline(4, 27, b, shadowA(0.25));
      return 14;
    },
  },

  knapping_spot: {
    rise: 6,
    draw: (p, g) => {
      const { W, H } = g;
      p.rect(3, 15, W - 6, 9, (x, y) => mul(MAT.hide(x, y), 0.7)); // back wall
      p.rect(3, 24, W - 6, 2, shadowA(0.35));
      for (let y = 2; y <= 14; y++) {
        for (let x = 1; x <= W - 2; x++) p.set(x, y, mul(MAT.hide(x, y), 1.15 - (y - 2) * 0.025));
      }
      p.hline(1, W - 2, 14, mul(MAT.hide(0, 0), 0.65));
      for (const x of [3, 4, W - 5, W - 4]) p.vline(x, 15, H - 6, COL.wood);
      p.ellipse(W / 2, H - 6, 5, 2.5, (x, y) => (y < H - 6 ? COL.stoneLight : MAT.stone(x, y))); // anvil stone
      for (let k = 0; k < 9; k++) p.set(6 + Math.floor(hash2(k, 1, 42) * (W - 12)), H - 3 - Math.floor(hash2(k, 2, 42) * 5), hex('#5d5a66'));
      return 15;
    },
  },

  totem: {
    rise: 22,
    draw: (p, g) => {
      const { H } = g;
      p.rect(5, 6, 6, H - 7, MAT.logs);
      const seg = (y: number, c: readonly [number, number, number, number?]) => {
        p.rect(5, y, 6, 7, c);
        p.vline(5, y, y + 6, mul(c, 1.2));
        p.vline(10, y, y + 6, mul(c, 0.75));
        p.set(6, y + 2, COL.doorDark); p.set(9, y + 2, COL.doorDark);
        p.hline(6, 9, y + 5, COL.white);
      };
      seg(7, COL.red);
      seg(15, COL.teal);
      seg(23, COL.yellow);
      // wings + beak on top
      p.rect(1, 6, 14, 2, COL.yellow);
      p.hline(1, 4, 8, COL.red); p.hline(11, 14, 8, COL.red);
      p.rect(6, 3, 4, 3, COL.red);
      p.set(7, 2, COL.yellow); p.set(8, 2, COL.yellow);
      p.hline(4, 11, H - 2, shadowA(0.3));
      return Math.round(H * 0.45);
    },
  },

  // Era 3 — Village
  round_hut: { rise: 12, draw: (p, g) => roundHut(p, g, { wall: MAT.daub, roof: MAT.thatch, wallH: 11 }) },
  longhouse: {
    rise: 14,
    draw: (p, g) => gable(p, g, { wall: MAT.logs, roof: MAT.thatch, wallH: 15, hip: true, door: 'wood', doorW: 6, doorH: 10, windows: 2 }),
  },
  granary: {
    rise: 12,
    draw: (p, g) => {
      const top = gable(p, g, { wall: MAT.planks, roof: MAT.thatch, wallH: 12, stilts: 5, door: 'wood', doorW: 4, doorH: 6 });
      const b = g.H - 2;
      p.line(g.W / 2 - 3, b, g.W / 2 - 1, b - 6, COL.woodLight); // ladder
      p.line(g.W / 2 + 1, b, g.W / 2 + 3, b - 6, COL.woodLight);
      return top;
    },
  },
  workshop: { rise: 10, draw: (p, g) => gable(p, g, { wall: MAT.planks, roof: MAT.thatch, wallH: 16, openFront: true }) },
  shrine: {
    rise: 10,
    draw: (p, g) => {
      const { W, H } = g;
      const cx = W / 2, cy = H - 11;
      p.ellipse(cx, cy, 14, 8, MAT.dirt);
      const stones = Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
        return { x: Math.round(cx + Math.cos(a) * 11) - 1, y: Math.round(cy + Math.sin(a) * 6), h: 9 + (i % 3) * 2 };
      }).sort((a, b) => a.y - b.y);
      const back = stones.filter((s) => s.y <= cy), front = stones.filter((s) => s.y > cy);
      back.forEach((s) => standingStone(p, s.x, s.y, s.h));
      p.rect(cx - 4, cy - 1, 8, 3, (x) => (x < cx ? COL.stoneLight : MAT.stone(x, 0)));
      p.set(cx - 1, cy - 2, COL.fire2); p.set(cx, cy - 2, COL.fire1); p.set(cx, cy - 3, COL.fire2);
      front.forEach((s) => standingStone(p, s.x, s.y, s.h));
      return H - 20;
    },
  },
  well: {
    rise: 12,
    draw: (p, g) => {
      const { H } = g;
      p.vline(2, 8, H - 6, COL.wood); p.vline(13, 8, H - 6, COL.woodDark);
      for (let y = 2; y <= 8; y++) {
        const hw = Math.min(7, 1 + (y - 2) * 1.1);
        for (let x = Math.round(8 - hw); x < Math.round(8 + hw); x++) p.set(x, y, mul(MAT.shingle(x, y), y === 8 ? 0.7 : 1.1 - (x - 8 + hw) / (4 * hw)));
      }
      p.hline(2, 13, 11, COL.woodDark);
      p.vline(8, 12, H - 10, COL.string);
      p.ellipse(8, H - 6, 6.5, 4, MAT.stone);
      p.ellipse(8, H - 7, 4.5, 2.2, COL.water);
      p.rect(7, H - 11, 3, 2, COL.wood);
      return H - 12;
    },
  },
  palisade: {
    rise: 10,
    draw: (p, g) => {
      const { H } = g;
      for (let x0 = 0; x0 < 16; x0 += 3) {
        const top = 4 + Math.floor(hash2(x0, 0, 43) * 3);
        p.rect(x0, top, 3, H - 2 - top, (x, y) => (x === x0 ? COL.woodLight : x === x0 + 2 ? COL.woodDark : MAT.logs(x * 3, y)));
        p.set(x0 + 1, top - 1, COL.wood);
      }
      p.hline(0, 15, 12, COL.woodDark);
      return Math.round(H / 2);
    },
  },
  watchtower: {
    rise: 30,
    draw: (p, g) => {
      const { H } = g;
      p.line(1, H - 2, 3, 16, COL.wood); p.line(14, H - 2, 12, 16, COL.woodDark);
      p.line(2, H - 5, 13, 24, COL.woodDark); p.line(13, H - 5, 2, 24, COL.woodDark);
      p.rect(0, 14, 16, 3, MAT.planks);
      for (const x of [0, 7, 15]) p.vline(x, 9, 13, COL.wood);
      p.hline(0, 15, 10, COL.woodLight);
      for (const x of [1, 14]) p.vline(x, 7, 13, COL.woodDark);
      for (let y = 1; y <= 8; y++) {
        const hw = 1 + (y - 1) * 1.0;
        for (let x = Math.round(8 - hw); x < Math.round(8 + hw); x++) p.set(x, y, mul(MAT.thatch(x, y), y === 8 ? 0.7 : 1.15 - (x - 8 + hw) / (3 * hw)));
      }
      return 16;
    },
  },

  // Era 4 — Town
  house: {
    rise: 14,
    draw: (p, g) => gable(p, g, { wall: MAT.plaster, frame: true, roof: MAT.clayTile, wallH: 16, chimney: true, door: 'wood', windows: 2 }),
  },
  town_hall: {
    rise: 22,
    draw: (p, g) => {
      const top = gable(p, g, { wall: MAT.stone, upperWall: MAT.plaster, roof: MAT.slate, wallH: 30, storeys: 2, hip: true, door: 'double', doorW: 8, doorH: 11, windows: 4, frame: false });
      const cx = g.W / 2;
      p.vline(cx, 0, 9, COL.woodDark);
      p.rect(cx + 1, 0, 7, 4, COL.red);
      p.hline(cx + 1, cx + 7, 2, COL.yellow);
      return top;
    },
  },
  warehouse: {
    rise: 12,
    draw: (p, g) => {
      const top = gable(p, g, { wall: MAT.planks, roof: MAT.shingle, wallH: 17, door: 'double', doorW: 10, doorH: 12, windows: 2 });
      p.rect(2, g.H - 4, g.W - 4, 2, MAT.stone);
      return top;
    },
  },
  smithy: {
    rise: 14,
    draw: (p, g) => {
      const top = gable(p, g, { wall: MAT.stone, roof: MAT.shingle, wallH: 15, chimney: true, door: 'open', doorW: 6, doorH: 9, windows: 1 });
      const cx = g.W / 2, b = g.H - 3;
      p.hline(cx - 2, cx + 2, b, COL.fire2); p.hline(cx - 1, cx + 1, b - 1, COL.fire1); p.set(cx, b - 2, COL.fire3);
      p.set(Math.round(g.W * 0.68) + 1, 0, COL.fire2); // ember at the chimney
      return top;
    },
  },
  temple: {
    rise: 24,
    draw: (p, g) => {
      const { W, H } = g;
      const top = gable(p, g, { wall: MAT.stone, roof: MAT.clayTile, wallH: 22, door: 'none', windows: 2 });
      // bell tower in front, centred
      const tx0 = W / 2 - 6, tx1 = W / 2 + 5;
      p.rect(tx0, 10, tx1 - tx0 + 1, H - 12, (x, y) => mul(MAT.stone(x, y), x === tx0 ? 1.15 : x === tx1 ? 0.78 : 1));
      for (let y = 0; y <= 10; y++) {
        const hw = 1 + y * 0.7;
        for (let x = Math.round(W / 2 - hw); x < Math.round(W / 2 + hw); x++) p.set(x, y, mul(MAT.clayTile(x, y), y === 10 ? 0.7 : 1.1 - (x - W / 2 + hw) / (3 * hw)));
      }
      p.rect(W / 2 - 2, 14, 4, 5, COL.doorDark); // belfry
      p.rect(W / 2 - 1, 16, 2, 2, COL.yellow); // bell
      p.ellipse(W / 2, 26, 2.5, 2.5, COL.glassLight); // round window
      p.rect(W / 2 - 3, H - 11, 6, 9, (x) => (x === W / 2 - 1 ? COL.woodDark : (x % 2 ? COL.wood : COL.woodLight)));
      p.hline(W / 2 - 3, W / 2 + 2, H - 12, COL.woodDark);
      return top;
    },
  },
  market_stall: {
    rise: 14,
    draw: (p, g) => {
      const { W, H } = g;
      p.vline(3, 6, H - 2, COL.wood); p.vline(W - 4, 6, H - 2, COL.woodDark);
      p.rect(2, H - 10, W - 4, 8, MAT.planks);
      p.hline(2, W - 3, H - 10, COL.woodLight);
      const goods = [COL.red, hex('#d8b070'), hex('#b85c3c'), COL.teal, hex('#7cae4a'), COL.red, hex('#d8b070')];
      goods.forEach((c, i) => { p.rect(5 + i * 3.4, H - 12, 2, 2, c); });
      for (let y = 2; y <= 9; y++) for (let x = 1; x <= W - 2; x++) p.set(x, y, mul(x % 6 < 3 ? COL.red : COL.white, 1.1 - (y - 2) * 0.03));
      for (let x = 1; x <= W - 2; x++) if (x % 3 !== 0) p.set(x, 10, x % 6 < 3 ? mul(COL.red, 0.8) : mul(COL.white, 0.85));
      p.hline(4, W - 5, 11, shadowA(0.3));
      return 11;
    },
  },
  stone_wall: {
    rise: 8,
    draw: (p, g) => {
      const { H } = g;
      p.rect(0, 9, 16, H - 10, MAT.stone);
      p.hline(0, 15, 9, COL.stoneLight);
      for (const x of [0, 6, 12]) { p.rect(x, 5, 4, 4, MAT.stone); p.hline(x, x + 3, 5, COL.stoneLight); }
      return 12;
    },
  },
  stone_tower: {
    rise: 28,
    draw: (p, g) => {
      const { W, H } = g;
      p.rect(4, 14, W - 8, H - 15, (x, y) => mul(MAT.stone(x, y), 1.15 - ((x - 4) / (W - 8)) * 0.35));
      p.rect(2, 8, W - 4, 6, (x, y) => mul(MAT.stone(x, y), 1.1 - ((x - 2) / (W - 4)) * 0.3));
      p.hline(2, W - 3, 13, shadowA(0.4));
      for (let x = 2; x < W - 3; x += 6) { p.rect(x, 4, 4, 4, MAT.stone); p.hline(x, x + 3, 4, COL.stoneLight); }
      p.vline(W / 2, 20, 25, COL.doorDark); p.vline(W / 2, 32, 37, COL.doorDark);
      p.rect(W / 2 - 3, H - 11, 6, 9, (x) => (x % 2 ? COL.wood : COL.woodLight));
      p.hline(W / 2 - 2, W / 2 + 1, H - 12, COL.woodDark);
      return 14;
    },
  },
  watermill: {
    rise: 14,
    draw: (p, g) => {
      const { W, H } = g;
      // the mill house on the bank, the wheel turning in a race of water on its left
      p.rect(0, H - 7, W, 5, COL.water); p.hline(0, W - 1, H - 7, COL.glassLight);
      const top = gable(p, { ...g, W }, { wall: MAT.stone, roof: MAT.thatch, wallH: 16, door: 'wood', doorW: 5, doorH: 8, windows: 1 });
      const cx = 8, cy = H - 11;
      p.ellipse(cx, cy, 9, 9, COL.woodDark); p.ellipse(cx, cy, 7.5, 7.5, COL.wood); p.ellipse(cx, cy, 1.5, 1.5, COL.woodDark);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; p.line(cx, cy, Math.round(cx + Math.cos(a) * 9), Math.round(cy + Math.sin(a) * 9), COL.woodDark); }
      p.hline(1, 13, H - 5, COL.white);
      return top;
    },
  },
  windmill: {
    rise: 30,
    draw: (p, g) => {
      const { W, H } = g;
      // a tapering stone tower, a cap, and four lattice sails
      const cx = W / 2;
      for (let y = 18; y < H - 1; y++) { const hw = 6 + (y - 18) * 0.12; p.hline(Math.round(cx - hw), Math.round(cx + hw), y, (x, yy) => mul(MAT.plaster(x, yy), 1.12 - ((x - cx + hw) / (2 * hw)) * 0.35)); }
      for (let y = 12; y < 18; y++) { const hw = 3 + (y - 12) * 0.6; p.hline(Math.round(cx - hw), Math.round(cx + hw), y, MAT.thatch); }
      p.rect(cx - 2, H - 9, 4, 7, COL.doorDark); p.rect(cx - 1, 24, 2, 3, COL.glass);
      const hub = 16;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        for (let t = 2; t < 15; t++) {
          const x = Math.round(cx + dx * t * 0.9), y = Math.round(hub + dy * t * 0.9);
          p.set(x, y, COL.woodDark);
          if (t > 4) { p.set(x + dx, y, COL.white); p.set(x, y - dy, (t % 3) ? COL.white : COL.woodLight); }
        }
      }
      p.ellipse(cx, hub, 1.5, 1.5, COL.woodDark);
      return 18;
    },
  },
  castle: {
    rise: 30,
    draw: (p, g) => {
      const { W, H } = g;
      const sh = (x0: number, w: number) => (x: number, y: number) => mul(MAT.stone(x, y), 1.15 - ((x - x0) / w) * 0.35);
      // curtain wall with crenellations
      p.rect(2, 22, W - 4, H - 23, (x, y) => mul(MAT.stone(x, y), 0.82));
      for (let x = 2; x < W - 3; x += 5) { p.rect(x, 19, 3, 3, MAT.stone); p.hline(x, x + 2, 19, COL.stoneLight); }
      // two corner towers and the keep behind
      for (const tx of [0, W - 11]) {
        p.rect(tx, 12, 11, H - 13, sh(tx, 11)); p.vline(tx + 10, 12, H - 2, COL.stoneDark); p.vline(tx, 12, H - 2, COL.stoneLight);
        for (let x = tx; x < tx + 11; x += 4) { p.rect(x, 8, 3, 4, MAT.stone); p.hline(x, x + 2, 8, COL.stoneLight); }
        p.vline(tx + 5, 18, 22, COL.doorDark);
      }
      p.rect(W / 2 - 9, 4, 18, 18, sh(W / 2 - 9, 18)); p.hline(W / 2 - 9, W / 2 + 8, 21, COL.stoneDark); p.vline(W / 2 + 8, 4, 21, COL.stoneDark);
      for (let x = W / 2 - 9; x < W / 2 + 9; x += 4) { p.rect(x, 1, 3, 3, MAT.stone); p.hline(x, x + 2, 1, COL.stoneLight); }
      p.vline(W / 2, 0, 1, COL.woodDark); p.rect(W / 2 + 1, -2 + 2, 5, 3, COL.red);
      p.vline(W / 2 - 4, 9, 13, COL.doorDark); p.vline(W / 2 + 3, 9, 13, COL.doorDark);
      // the gate: an arch with a raised portcullis
      p.rect(W / 2 - 4, H - 13, 8, 11, COL.doorDark); p.hline(W / 2 - 3, W / 2 + 2, H - 14, COL.doorDark);
      for (let x = W / 2 - 3; x <= W / 2 + 3; x += 2) p.vline(x, H - 13, H - 10, COL.woodDark);
      return 22;
    },
  },
  monastery: {
    rise: 26,
    draw: (p, g) => {
      const { W, H } = g;
      // a long church under a tiled roof, a stone bell tower with a slate spire, a cloister range in front
      const tx = W - 14, wallTop = 30, base = H - 2;
      p.rect(2, wallTop, tx - 2, base - wallTop + 1, (x, y) => mul(MAT.stone(x, y), x === 2 ? 1.12 : 1));
      for (let y = 14; y < wallTop; y++) { const inset = Math.round((wallTop - y) * 0.35); p.hline(2 + inset, tx - 1, y, (x, yy) => mul(MAT.clayTile(x, yy), y === wallTop - 1 ? 0.7 : 1.05 - (wallTop - y) / 60)); }
      for (const x of [8, 18, 28, 38]) if (x < tx - 4) { p.rect(x, wallTop + 4, 3, 7, COL.glass); p.set(x + 1, wallTop + 3, COL.glass); p.set(x + 1, wallTop + 6, COL.glassLight); }
      // the tower and spire
      for (let y = 0; y < 12; y++) { const hw = Math.max(1, Math.round(y * 0.42)); p.hline(tx + 5 - hw, tx + 4 + hw, y, (x, yy) => mul(MAT.slate(x, yy), x < tx + 5 ? 1.2 : 0.8)); }
      p.set(tx + 4, 0, COL.yellow); p.set(tx + 5, 0, COL.yellow);
      p.rect(tx, 12, 10, base - 11, (x, y) => mul(MAT.stone(x, y), x === tx ? 1.15 : x === tx + 9 ? 0.75 : 1));
      p.hline(tx, tx + 9, 12, COL.stoneDark);
      p.rect(tx + 3, 15, 4, 5, COL.doorDark); p.rect(tx + 4, 17, 2, 2, COL.yellow);
      p.rect(tx + 3, base - 8, 4, 8, (x) => (x % 2 ? COL.wood : COL.woodLight));
      // the cloister: a lean-to roof over arches
      p.rect(3, H - 10, tx - 5, 8, MAT.plaster);
      p.hline(3, tx - 3, H - 11, MAT.clayTile); p.hline(3, tx - 3, H - 12, (x, y) => mul(MAT.clayTile(x, y), 1.15));
      for (let x = 5; x < tx - 5; x += 5) { p.rect(x, H - 8, 3, 6, COL.doorDark); p.set(x + 1, H - 9, COL.doorDark); }
      return wallTop;
    },
  },
  harbour: {
    rise: 26,
    draw: (p, g) => {
      const { W, H } = g;
      // water across the front, a stone pier running out on the left, a sailing ship moored on the right
      p.rect(0, H - 14, W, 13, COL.water); for (let x = 1; x < W; x += 4) p.set(x, H - 7 + (x % 3), COL.glassLight);
      p.rect(0, H - 22, 18, 20, (x, y) => mul(MAT.stone(x, y), x === 17 ? 0.75 : y === H - 22 ? 1.2 : 1));
      p.hline(0, 17, H - 3, COL.stoneDark);
      for (const x of [3, 13]) p.rect(x, H - 25, 2, 3, COL.stoneDark);
      p.rect(6, H - 27, 5, 5, MAT.planks); p.hline(6, 10, H - 27, COL.woodLight);
      // the ship: a curved hull with a raised stern, a mast and a full square sail
      const x0 = 20, x1 = W - 2, wl = H - 9;
      for (let x = x0; x <= x1; x++) {
        const t = (x - x0) / (x1 - x0), lift = Math.round(3 * Math.max(0, 1 - t * 4) + 4 * Math.max(0, t * 4 - 3));
        p.vline(x, wl - 4 - lift, wl, x === x0 || x === x1 ? COL.woodDark : (x % 2 ? COL.wood : COL.woodLight));
        p.set(x, wl - 4 - lift, COL.woodDark);
      }
      p.hline(x0 + 2, x1 - 2, wl - 2, COL.woodDark);
      const mx = Math.round((x0 + x1) / 2);
      p.vline(mx, 1, wl - 4, COL.woodDark); p.hline(mx - 9, mx + 9, 3, COL.woodDark);
      p.rect(mx - 9, 4, 19, 13, (x, y) => ((y - 4) % 5 === 4 ? COL.string : x === mx - 9 ? mul(COL.white, 1.05) : COL.white));
      p.vline(mx, 4, 16, COL.red); p.set(mx, 0, COL.red); p.set(mx + 1, 0, COL.red);
      p.line(18, H - 20, mx - 6, wl - 5, COL.string); // the mooring rope
      return H - 22;
    },
  },
};

// Farm plots don't get "built" the same way: their stages are crop growth.
export const FARM_STAGES = ['Tilled', 'Sprouts', 'Growing', 'Ripe'] as const;
function drawFarm(p: Painter, g: Geo, stage: ConstructionStage) {
  const { W, H } = g;
  p.rect(1, 1, W - 2, H - 2, MAT.soil);
  for (let x = 1; x < W - 1; x += 5) { p.vline(x, 0, 2, COL.wood); p.vline(x, H - 3, H - 1, COL.wood); }
  p.hline(1, W - 2, 1, COL.woodDark); p.hline(1, W - 2, H - 2, COL.woodDark);
  if (stage === 0) return;
  for (let y = 5; y < H - 3; y += 3) {
    for (let x = 3; x < W - 3; x += 3) {
      const j = hash2(x, y, 44) < 0.15; // a few gaps
      if (j) continue;
      if (stage === 1) p.set(x, y, hex('#7cc05a'));
      else if (stage === 2) { p.vline(x, y - 2, y, hex('#4f8a3a')); p.set(x, y - 2, hex('#7cc05a')); }
      else { p.vline(x, y - 3, y, hex('#b8923a')); p.set(x, y - 3, hex('#f0d070')); p.set(x, y - 2, hex('#e0b850')); }
    }
  }
}

// ── Construction stages ──────────────────────────────────────────────────

function materialPile(p: Painter, g: Geo, era: number) {
  const x0 = g.W - 10, y0 = g.H - 7;
  if (era >= 4) {
    for (let k = 0; k < 6; k++) p.ellipse(x0 + (k % 3) * 3 + (k >= 3 ? 1.5 : 0), y0 + (k >= 3 ? 0 : 3), 1.8, 1.4, k % 2 ? COL.stoneLight : MAT.stone(k, 0));
  } else {
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 3 - r; k++) {
        const cx = x0 + k * 3 + r * 1.5, cy = y0 + 3 - r * 2;
        p.ellipse(cx, cy, 1.6, 1.6, COL.woodLight);
        p.set(Math.round(cx - 0.5), Math.round(cy - 0.5), COL.wood);
      }
    }
  }
}

function stakes(p: Painter, g: Geo) {
  const x0 = 2, x1 = g.W - 3, y0 = g.rise + 3, y1 = g.H - 3;
  const dash: Fill = (x, y) => ((x + y) % 2 ? COL.string : null);
  p.hline(x0, x1, y0, dash); p.hline(x0, x1, y1, dash);
  p.vline(x0, y0, y1, dash); p.vline(x1, y0, y1, dash);
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    p.vline(x, y - 3, y, COL.wood);
    p.set(x, y - 3, COL.woodLight);
  }
}

/** The drawing for a stage, and the row where its roof ends (walls start). */
function construct(id: string, stage: ConstructionStage): [Painter, number] {
  const type = BUILDING_BY_ID[id];
  const art = ART[id];
  const g: Geo = { fw: type.footprint.w, fh: type.footprint.h, W: type.footprint.w * TILE, H: type.footprint.h * TILE + (art?.rise ?? 0), rise: art?.rise ?? 0 };
  const p = new Painter(g.W, g.H);

  if (id === 'farm_plot') {
    drawFarm(p, g, stage);
    return [p, g.H];
  }

  const full = new Painter(g.W, g.H);
  const wallTop = art.draw(full, g);
  if (stage === 3) {
    p.data.set(full.data);
    p.outline(COL.outline);
    return [p, wallTop];
  }

  // Dirt pad for the site
  const pad: Fill = (x, y) => (hash2(x, y, 45) < 0.1 ? null : MAT.dirt(x, y));
  if (stage >= 1) p.rect(1, g.rise + 1, g.W - 2, g.fh * TILE - 2, pad);

  if (stage === 0) {
    stakes(p, g);
    return [p, 0];
  }

  if (stage === 1) {
    // foundation + corner posts
    const fnd = type.era >= 4 ? MAT.stone : MAT.logs;
    p.rect(2, g.H - 4, g.W - 4, 3, fnd);
    const postTop = Math.max(wallTop, g.H - 14);
    for (const x of [2, 3, g.W - 4, g.W - 3]) p.vline(x, postTop, g.H - 3, x % 2 ? COL.wood : COL.woodDark);
    materialPile(p, g, type.era);
    p.outline(COL.outline);
    return [p, wallTop];
  }

  // stage 2: walls up, roof is only bare rafters following the roof's silhouette
  for (let y = 0; y < g.H; y++) {
    for (let x = 0; x < g.W; x++) {
      if (full.alpha(x, y) < 0.5) continue;
      if (y >= wallTop) p.set(x, y, full.get(x, y));
      else if (x % 4 === 1 || y === wallTop - 1) p.set(x, y, x % 8 === 1 ? COL.wood : COL.woodLight);
    }
  }
  // top beam along the first row of each rafter
  for (let x = 0; x < g.W; x++) {
    for (let y = 0; y < wallTop; y++) if (full.alpha(x, y) > 0.5) { p.set(x, y, COL.woodDark); break; }
  }
  materialPile(p, g, type.era);
  p.outline(COL.outline);
  return [p, wallTop];
}

// ── Public API ───────────────────────────────────────────────────────────

const cache = new Map<string, Texture>();

/**
 * Lay snow on a finished drawing. In this 3/4 view nearly all of a roof faces the sky, so
 * snow covers the roof area (everything above `roofEnd`): heavy = almost all of it, light =
 * the upper part plus patches. Every other up-facing ledge (sills, posts, piles) gets a
 * cap. Lit from the top-left: the right side takes the bluish shadow tone. Fields (no roof)
 * are snowed over evenly.
 */
function snowify(p: Painter, roofEnd: number, level: 1 | 2, flat: boolean) {
  const snow: RGBA = [238, 243, 247, 1], shade: RGBA = [196, 210, 224, 1];
  const o = COL.outline;
  const isOutline = (c: RGBA) => c[0] === o[0] && c[1] === o[1] && c[2] === o[2];
  const W = p.w, H = p.h;
  const src = new Painter(W, H);
  src.data.set(p.data);
  for (let x = 0; x < W; x++) {
    let top = -1; // first opaque row in this column
    for (let y = 0; y < H; y++) {
      if (src.alpha(x, y) < 0.5) continue;
      if (top < 0) top = y;
      const c = src.get(x, y);
      if (isOutline(c)) continue;
      const h = hash2(x, y, 150);
      let covered: boolean;
      if (flat) covered = h < (level === 2 ? 0.85 : 0.45);
      else if (y < roofEnd) {
        const depth = (y - top) / Math.max(1, roofEnd - top); // 0 at the ridge … 1 at the eaves
        covered = level === 2 ? h < 0.97 - depth * 0.2 : h < (depth < 0.5 ? 0.9 : 0.35);
      } else {
        const open = src.alpha(x, y - 1) < 0.5 || isOutline(src.get(x, y - 1));
        covered = open && h < (level === 2 ? 0.9 : 0.6);
      }
      if (covered) p.set(x, y, x > W * 0.62 && h < 0.6 ? shade : snow);
    }
  }
}

/**
 * Texture for a building at a construction stage (0 planned … 3 complete), optionally
 * snowed on (snow 1 = light, 2 = heavy). Cached.
 */
export function buildingTexture(id: string, stage: ConstructionStage = 3, snow: 0 | 1 | 2 = 0): Texture {
  const key = `${id}:${stage}:${snow}`;
  let t = cache.get(key);
  if (!t) {
    const [p, roofEnd] = construct(id, stage);
    if (snow) snowify(p, roofEnd, snow, id === 'farm_plot');
    t = p.toTexture();
    cache.set(key, t);
  }
  return t;
}

/** Sprite height in px (footprint + rise). Anchor sprites at their bottom-left footprint corner. */
export function buildingRise(id: string): number {
  return ART[id]?.rise ?? 0;
}
