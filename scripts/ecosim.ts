// Headless nature run: generate a world, run the weather + ecology for N years and print
// island-wide averages each season. For tuning without a browser.
//
//   npm run ecosim -- <seed> [years] [size]
import { DAYS_PER_SEASON, TICKS_PER_DAY, timeFromTick } from '../src/sim/clock.ts';
import { createWeather, updateWeather } from '../src/sim/climate.ts';
import { createEcology, ecologyStats, stepEcology } from '../src/sim/ecology.ts';
import { generateWorld } from '../src/sim/worldgen.ts';

const seed = process.argv[2] ?? 'adrian';
const years = Number(process.argv[3] ?? 3);
const size = Number(process.argv[4] ?? 640);
const world = generateWorld(seed, size, size);
const wx = createWeather(world);
const eco = createEcology(world);
const f = (v: number) => v.toFixed(2);
console.log('season         grass shrub trees soil  snow  berry vigor  rainNow anomaly');
const t0 = performance.now();
const ticks = years * 4 * DAYS_PER_SEASON * TICKS_PER_DAY;
for (let tick = 1; tick <= ticks; tick++) {
  updateWeather(wx, tick);
  stepEcology(eco, world, wx, tick);
  if (tick % (TICKS_PER_DAY * DAYS_PER_SEASON / 2) === 0) {
    const t = timeFromTick(tick);
    const s = ecologyStats(eco);
    let rain = 0; for (const r of wx.rain) rain += r;
    console.log(`Y${t.year} ${t.season.padEnd(6)} d${String(t.day).padEnd(3)} ${f(s.grass)}  ${f(s.shrub)}  ${f(s.trees)}  ${f(s.soil)}  ${f(s.snow)}  ${f(s.berries)}  ${f(s.vigor)}   ${f(rain / wx.rain.length)}    ${f(wx.anomaly)}`);
  }
}
const ms = performance.now() - t0;
console.log(`${ticks} ticks in ${ms.toFixed(0)} ms = ${(ms / ticks).toFixed(3)} ms/tick`);
