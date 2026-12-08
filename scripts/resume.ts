// Save/resume check over a long history: run a seed for some years, save, carry on some days and
// fingerprint; then a fresh process loads the save, runs the same days and must print the same.
//   npm run resume -- adrian 60 20      (seed, years before saving, days after)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/clock';
import { Engine } from '../src/sim/engine';
import { hashBytes } from '../src/sim/save';

const args = process.argv.slice(2);
if (args[0] === '--load') {
  const e = new Engine();
  e.load(readFileSync(args[1]));
  for (let t = 0; t < Number(args[2]) * TICKS_PER_DAY; t++) e.step();
  console.log(hashBytes(e.save()));
} else {
  const [seed = 'adrian', years = '20', days = '10'] = args;
  const e = new Engine();
  e.generate({ seed, size: 640 });
  const t0 = performance.now();
  for (let t = 0; t < Number(years) * DAYS_PER_YEAR * TICKS_PER_DAY; t++) e.step();
  const bytes = e.save();
  const file = join(mkdtempSync(join(tmpdir(), 'resume-')), 'save.bin');
  writeFileSync(file, bytes);
  const people = [...e.state!.society.alive].filter(Boolean).length;
  console.log(`year ${years}: ${people} people, ${e.state!.society.bands.length} bands, save ${(bytes.length / 1e6).toFixed(1)} MB (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  for (let t = 0; t < Number(days) * TICKS_PER_DAY; t++) e.step();
  const want = hashBytes(e.save());
  const got = execFileSync(process.execPath, ['--import', './scripts/ts-hook.mjs', 'scripts/resume.ts', '--load', file, days], { encoding: 'utf8' }).trim();
  console.log(got === want ? `resume OK (${want})` : `RESUME DIFFERS: ${got} vs ${want}`);
  process.exit(got === want ? 0 : 1);
}
