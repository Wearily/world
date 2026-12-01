// Debug page (?animals): every species × (male, female, young) × pose, enlarged, plus a
// live walk cycle. For iterating on the animal art.

import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import { SPECIES } from '../sim/species';
import { POSES, animalFrames } from './sprites/animals';

const SCALE = 4;

export function showAnimalSheet(app: Application) {
  const root = new Container();
  app.stage.addChild(root);
  const cellW = 24 * SCALE, rowH = 24 * SCALE, left = 150, top = 50;
  const variants: [boolean, boolean, string][] = [[true, false, 'male'], [false, false, 'female'], [false, true, 'young']];
  const cols = variants.length * POSES.length + 1;
  root.addChild(new Graphics().rect(0, 0, left + cols * cellW + 40, top + SPECIES.length * rowH + 40).fill('#6e9c48'));
  const label = (text: string, x: number, y: number, size = 13) => {
    const t = new Text({ text, style: { fill: '#f4f1e8', fontFamily: 'monospace', fontSize: size } });
    t.position.set(x, y);
    root.addChild(t);
  };
  label('ANIMALS · drawn in code · stand / step A / step B / eat / sleep', 16, 12, 15);
  variants.forEach(([, , name], v) => label(name, left + v * POSES.length * cellW + 4, top - 18));
  const live: { s: Sprite; f: ReturnType<typeof animalFrames> }[] = [];
  SPECIES.forEach((sp, r) => {
    label(sp.name, 12, top + r * rowH + rowH / 2 - 8);
    variants.forEach(([male, young], v) => {
      const f = animalFrames(sp.key, male, young);
      POSES.forEach((pose, k) => {
        const s = new Sprite(f.frames[pose]);
        s.scale.set(SCALE);
        s.position.set(left + (v * POSES.length + k) * cellW + (cellW - f.w * SCALE) / 2, top + r * rowH + rowH - 8 - f.h * SCALE);
        root.addChild(s);
      });
    });
    const f = animalFrames(sp.key, true, false);
    const s = new Sprite(f.frames.stand);
    s.scale.set(SCALE);
    s.position.set(left + (cols - 1) * cellW + 8, top + r * rowH + rowH - 8 - f.h * SCALE);
    root.addChild(s);
    live.push({ s, f });
  });
  let t = 0;
  const cycle = ['stand', 'stepA', 'stand', 'stepB'] as const;
  app.ticker.add((tk) => {
    t += tk.deltaMS;
    for (const { s, f } of live) s.texture = f.frames[cycle[Math.floor(t / 160) % 4]];
  });
  document.body.dataset.ready = '1';
}
