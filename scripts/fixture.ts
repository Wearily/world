// Writes tests/fixtures/save-v<N>.bin.gz: a small island saved by this code, with a settled village
// in it (houses, a base camp, a store) beside the founding band. Run it when SAVE_VERSION goes up
// and keep the old files: tests/save.test.ts loads every one of them with the current code.
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { TICKS_PER_DAY } from '../src/sim/clock';
import { Engine, SAVE_VERSION } from '../src/sim/engine';
import { _test, addPerson, computeFamilies } from '../src/sim/people';

const e = new Engine();
e.generate({ seed: process.argv[2] ?? 'adrian', size: 256 });
const s = e.state!.society, b = s.bands[0], c = _test.campOf(s, b)!;
for (let k = 0; k < 20; k++) {
  const m = addPerson(s, c.x + (k % 6) * 0.4, c.y + 1 + Math.floor(k / 6) * 0.4, 0, (18 + (k % 22)) * 40);
  const f = addPerson(s, c.x + (k % 6) * 0.4, c.y + 1.3 + Math.floor(k / 6) * 0.4, 1, (20 + (k % 22)) * 40);
  s.partner[m] = f; s.partner[f] = m;
  if (k % 2) { const ch = addPerson(s, c.x, c.y + 1, k % 4 === 1 ? 0 : 1, (3 + (k % 9)) * 40); s.mother[ch] = m; }
}
computeFamilies(s);
c.base = true; c.food = 400;
for (let t = 0; t < 40 * TICKS_PER_DAY; t++) e.step();
const z = gzipSync(e.save(), { level: 9 });
writeFileSync(`tests/fixtures/save-v${SAVE_VERSION}.bin.gz`, z);
console.log(`save-v${SAVE_VERSION}: ${(z.length / 1e6).toFixed(2)} MB, ${[...s.alive].filter(Boolean).length} people, ${s.bands.length} bands, ${s.camps.length} camps`);
