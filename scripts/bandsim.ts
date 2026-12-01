// Headless run of the founding band: prints the band's chronicle (events) and a status line
// each half-season: people alive, food store, fire, camp, what people are doing.
//
//   npm run bandsim -- <seed> [years]
import { DAYS_PER_SEASON, TICKS_PER_DAY, timeFromTick } from '../src/sim/clock.ts';
import { createWeather, updateWeather } from '../src/sim/climate.ts';
import { createEcology, stepEcology } from '../src/sim/ecology.ts';
import { createFauna, stepFauna } from '../src/sim/fauna.ts';
import { KNOWLEDGE } from '../src/sim/knowledge.ts';
import { TASK_NAMES, createSociety, livingCount, settleIn, stepSociety } from '../src/sim/people.ts';
import { generateWorld } from '../src/sim/worldgen.ts';

const seed = process.argv[2] ?? 'adrian';
const years = Number(process.argv[3] ?? 2);
const world = generateWorld(seed);
const wx = createWeather(world), eco = createEcology(world), fauna = createFauna(world);
const soc = createSociety(world, eco, fauna);
settleIn(soc, world);
let shown = 0;
const t0 = performance.now();
const ticks = years * 4 * DAYS_PER_SEASON * TICKS_PER_DAY;
for (let tick = 1; tick <= ticks; tick++) {
  updateWeather(wx, tick);
  stepEcology(eco, world, wx, tick);
  stepFauna(fauna, world, eco, tick);
  stepSociety(soc, world, eco, fauna, tick);
  for (; shown < soc.events.length; shown++) console.log(`  day ${String(soc.events[shown].day).padStart(3)}: ${soc.events[shown].text}`);
  if (soc.events.length >= 60) shown = Math.min(shown, soc.events.length);
  if (tick % (TICKS_PER_DAY * DAYS_PER_SEASON / 2) === 0) {
    const t = timeFromTick(tick), c = soc.camps[soc.camp];
    const tasks: Record<string, number> = {};
    for (let i = 0; i < soc.n; i++) if (soc.alive[i]) tasks[TASK_NAMES[soc.task[i]]] = (tasks[TASK_NAMES[soc.task[i]]] ?? 0) + 1;
    let e = 0, n = 0; for (let i = 0; i < soc.n; i++) if (soc.alive[i]) { e += soc.energy[i]; n++; }
    const known = KNOWLEDGE.filter((_, k) => [...Array(soc.n).keys()].some((i) => soc.alive[i] && soc.knows[i] & (1 << k))).map((d) => d.key);
    console.log(`Y${t.year} ${t.season.padEnd(6)} d${t.day}: ${livingCount(soc)} alive, energy ${(e / Math.max(1, n)).toFixed(2)}, food ${c.food.toFixed(1)}, wood ${c.wood.toFixed(1)}, fire ${c.fire.toFixed(2)}, camp #${c.id} ${['open', 'overhang', 'cave'][c.shelter]} | ${Object.entries(tasks).map(([k, v]) => `${k} ${v}`).join(', ')} | knows: ${known.join(' ')}`);
  }
}
console.log(`births ${soc.births}, deaths ${soc.deaths.join('/')} (starved/thirst/cold/age/predator), camps ${soc.camps.length}, ${((performance.now() - t0) / ticks).toFixed(3)} ms/tick`);
