// Debug page (?sprites): every role × direction × walk frame, plus live animated
// previews and a crowd of random looks. Handy for iterating on pixel art.

import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import { mulberry32 } from '../sim/rng';
import { ROLES, bakeTribesman, randomLook, SPRITE_H, SPRITE_W, type Dir } from './sprites/tribesman';

const SCALE = 5;
const DIRS: Dir[] = ['down', 'right', 'up', 'left'];

export function showSpriteSheet(app: Application) {
  const root = new Container();
  app.stage.addChild(root);
  const cellW = (SPRITE_W + 2) * SCALE, cellH = (SPRITE_H + 2) * SCALE;
  const left = 130, top = 60;
  const rand = mulberry32(7);

  const bg = new Graphics()
    .rect(0, 0, left + cellW * 18 + 40, top + cellH * (ROLES.length + 1) + 140)
    .fill('#5b8f3c');
  root.addChild(bg);

  const label = (text: string, x: number, y: number, size = 14) => {
    const t = new Text({ text, style: { fill: '#f4f1e8', fontFamily: 'monospace', fontSize: size } });
    t.position.set(x, y);
    root.addChild(t);
  };
  label('TRIBE MEMBER · 10×15 px · 4 directions × 4 walk frames · drawn in code', 20, 16, 16);
  DIRS.forEach((d, i) => label(d, left + i * 4 * cellW + 4, top - 22));
  label('live', left + 16 * cellW + 8, top - 22);

  const animated: { s: Sprite; set: ReturnType<typeof bakeTribesman> }[] = [];

  ROLES.forEach((role, r) => {
    const set = bakeTribesman({ skin: r % 4, hair: (r + 1) % 4, hairStyle: r % 2 ? 'long' : 'short', role });
    label(role, 20, top + r * cellH + cellH / 2 - 8);
    DIRS.forEach((d, di) => {
      for (let f = 0; f < 4; f++) {
        const s = new Sprite(set[d][f]);
        s.scale.set(SCALE);
        s.position.set(left + (di * 4 + f) * cellW, top + r * cellH);
        root.addChild(s);
      }
    });
    const live = new Sprite(set.down[0]);
    live.scale.set(SCALE);
    live.position.set(left + 16 * cellW + 10, top + r * cellH);
    root.addChild(live);
    animated.push({ s: live, set });
  });

  // A crowd of random looks
  const crowdY = top + ROLES.length * cellH + 40;
  label('random tribe (skin × hair × style × role)', 20, crowdY - 26);
  for (let i = 0; i < 18; i++) {
    const set = bakeTribesman({ ...randomLook(rand, i % 9 === 0 ? 'leader' : i % 7 === 0 ? 'elder' : undefined), hide: i % 4, band: i % 8, shells: i % 3 === 1, ochre: i % 4 === 2 });
    const s = new Sprite(set.down[0]);
    s.scale.set(SCALE);
    s.position.set(20 + i * cellW, crowdY);
    root.addChild(s);
  }

  // Animate the "live" column: walk 4 frames, turn every 8 frames
  let t = 0;
  app.ticker.add((tk) => {
    t += tk.deltaMS;
    const frame = Math.floor(t / 150);
    const dir = DIRS[Math.floor(frame / 8) % 4];
    for (const a of animated) a.s.texture = a.set[dir][frame % 4];
  });
  document.body.dataset.ready = '1';
}
