// Headless nature run: generate a world, run weather + ecology + animals for N years and
// print island-wide plant averages and animal populations each season.
//
//   npm run ecosim -- <seed> [years] [size]
import { DAYS_PER_SEASON, TICKS_PER_DAY, timeFromTick } from '../src/sim/clock.ts';
import { START_TICK } from '../src/sim/clock.ts';
import { createWeather, updateWeather } from '../src/sim/climate.ts';
import { stepFire } from '../src/sim/wildfire.ts';
import { createEcology, ecologyStats, stepEcology } from '../src/sim/ecology.ts';
import { createFauna, stepFauna, Cause } from '../src/sim/fauna.ts';
import { SPECIES } from '../src/sim/species.ts';
import { generateWorld } from '../src/sim/worldgen.ts';

const seed = process.argv[2] ?? 'adrian';
const years = Number(process.argv[3] ?? 3);
// add --no-migrants to see the food chain without the recolonisation crutch
const size = Number(process.argv[4] ?? 640);
const world = generateWorld(seed, size, size);
const wx = createWeather(world);
const eco = createEcology(world);
const fauna = createFauna(world);
fauna.migrantsOn = !process.argv.includes('--no-migrants');
const keys = fauna.cast.map((s) => SPECIES[s].key);
const short = (k: string) => k.slice(0, 6).padStart(6);
console.log(`cast: ${keys.join(', ')}`);
console.log('season       grass shrub trees vigor |' + keys.map(short).join(''));
const t0 = performance.now();
const ticks = years * 4 * DAYS_PER_SEASON * TICKS_PER_DAY;
const row = (label: string) => {
  const s = ecologyStats(eco);
  console.log(`${label} ${s.grass.toFixed(2)}  ${s.shrub.toFixed(2)}  ${s.trees.toFixed(2)}  ${s.vigor.toFixed(2)} |` + fauna.cast.map((sp) => String(fauna.count[sp]).padStart(6)).join(''));
};
row('start       ');
for (let tick = START_TICK + 1; tick <= START_TICK + ticks; tick++) {
  updateWeather(wx, tick);
  stepEcology(eco, world, wx, tick); stepFire(eco, world, wx, tick);
  stepFauna(fauna, world, eco, tick);
  if (tick % (TICKS_PER_DAY * DAYS_PER_SEASON / 2) === 0) {
    const t = timeFromTick(tick);
    row(`Y${t.year} ${t.season.padEnd(6)} d${String(t.day).padEnd(2)}`);
  }
}
const ms = performance.now() - t0;
console.log(`${ticks} ticks in ${ms.toFixed(0)} ms = ${(ms / ticks).toFixed(3)} ms/tick`);
console.log(`\ncarcass kg created ${fauna.rotted[1].toFixed(0)} eaten ${fauna.rotted[2].toFixed(0)} rotted ${fauna.rotted[0].toFixed(0)}`);
console.log(`migrants: ${fauna.migrants}`);
console.log('births / deaths (starved, thirst, age, eaten):');
for (const s of fauna.cast) {
  const d = [0, 1, 2, 3].map((c) => fauna.deaths[s * 4 + c]);
  const h = [0, 1, 2, 3].map((c) => fauna.hunts[s * 4 + c]);
  const eat = fauna.ateMeat[s] > 0 ? `  meat-energy ${fauna.ateMeat[s].toFixed(0)} / burned ${fauna.burned[s].toFixed(0)}` : '';
  console.log(`  ${SPECIES[s].key.padEnd(12)}${eat} born ${String(fauna.births[s]).padStart(5)}  died ${d.map((v) => String(v).padStart(5)).join(' ')}` + (h[0] ? `   hunts ${h[0]} attacks ${h[1]} kills ${h[2]} gave up ${h[3]}` : ''));
}
void Cause;
