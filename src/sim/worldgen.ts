// Island world generation (v2). Pure TS, no DOM, no Pixi: runs in a Worker or in tests.
//
// Feature sizes are in TILES, not fractions of the map, so a bigger map means more
// mountain ranges, valleys and biome patches, not a blown-up copy of the same island.
//
// Pipeline:
//   1. shape      = a main body + seeded lobes (peninsulas, bays), domain-warped, plus islets
//   2. elevation  = shape + rolling hills + ridged mountain belts. Sea level is picked as a
//                   percentile so land is always ~LAND_TARGET of the map. Land heights are
//                   rank-redistributed (h = rank^2.4): mostly lowland, rare peaks.
//   3. drainage   = priority-flood: every land tile gets a downstream neighbour that
//                   reaches the sea. Depressions the flood had to fill become lakes.
//                   Ties on flats are broken by smooth noise, so rivers meander.
//   4. rain       = a prevailing wind carries humidity in from the ocean. Rising ground
//                   squeezes rain out (wet windward slopes); air that crossed a range is
//                   dry (rain shadows → steppe, desert, badlands behind mountains).
//   5. rivers     = rain-weighted flow accumulation above a catchment threshold
//   6. moisture   = rain percentile + per-seed aridity + a riparian bonus near rivers and lakes
//   7. temperature= climate base (per seed) + latitude − altitude lapse + noise
//   8. biomes     = classifyLand / classifyOcean (biomes.ts)

import { materials } from './materials';
import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { BIOME_COUNT, Biome, classifyLand, classifyOcean } from './biomes';
import { hash2, hashSeed, mulberry32 } from './rng';

export const SEA_LEVEL = 0.4;
/** Tiles per side for the real game map. */
export const DEFAULT_SIZE = 640;
/** Fraction of the map that is land. */
const LAND_TARGET = 0.4;
/** Catchment (in average-rain tiles) needed for a stream, a river and a big river. */
const RIVER_MIN = 450, RIVER_BIG = 3000, RIVER_HUGE = 12000;
/** how far above its river (in normalised land height, per river class) a floodplain reaches */
const FLOOD_RISE = 0.004;
/** How deep (in raw height units) a filled depression must be to count as a lake. */
const LAKE_DEPTH = 0.025;

export interface WorldData {
  seed: string;
  width: number;
  height: number;
  /** 0..1, sea level = SEA_LEVEL */
  elevation: Float32Array;
  /** 0..1 */
  moisture: Float32Array;
  /** 0..1, 1 = hot; includes the altitude lapse */
  temperature: Float32Array;
  biome: Uint8Array;
  /** 0 = none, 1 = stream, 2 = river, 3 = big river */
  river: Uint8Array;
  /** index of the downstream tile, -1 for ocean. Useful later for irrigation, pollution, boats. */
  flow: Int32Array;
  /** tiles to the nearest ocean tile, capped at 255 (0 = ocean) */
  coast: Uint8Array;
  /** direction the prevailing wind blows toward, radians (0 = east, π/2 = south) */
  windAngle: number;
  /** natural shelter on this tile: 0 none, 1 rock overhang, 2 cave (mouth faces this tile) */
  shelter: Uint8Array;
  /** ground steepness: 0 flat, 1 slope, 2 steep (slow, heavy animals can't), 3 cliff (climbers only) */
  terrain: Uint8Array;
  /** how prone a tile is to flooding from its river, 0..255 (0 = never) */
  floodplain: Uint8Array;
  /** the river tile whose level floods this tile (-1 = none) */
  floodSrc: Int32Array;
  /** mean flow through each tile (rain-weighted catchment), the yardstick for today's river level */
  discharge: Float32Array;
  /** what the ground holds (materials.ts ORE bits: copper, tin, iron, coal, clay, salt) */
  ore: Uint8Array;
  /** land tiles from the coast upward (iterate backwards to route water downstream) */
  drainOrder: Int32Array;
  stats: {
    landFraction: number;
    riverTiles: number;
    lakeTiles: number;
    genMs: number;
    /** tile count per biome id */
    biomeCounts: number[];
  };
}

function fbm(noise: NoiseFunction2D, x: number, y: number, octaves: number, freq: number): number {
  let amp = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm; // ~ -1..1
}

/** Ridged multifractal: sharp crests where the noise crosses zero. 0..1 */
function ridged(noise: NoiseFunction2D, x: number, y: number, octaves: number, freq: number): number {
  let amp = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const r = 1 - Math.abs(noise(x * freq, y * freq));
    sum += r * r * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Binary min-heap of tile indices keyed by a Float64Array. */
class MinHeap {
  private items: Int32Array;
  private key: Float64Array;
  size = 0;
  constructor(key: Float64Array) {
    this.key = key;
    this.items = new Int32Array(key.length);
  }
  push(i: number) {
    const a = this.items, k = this.key;
    let c = this.size++;
    a[c] = i;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (k[a[p]] <= k[a[c]]) break;
      const tmp = a[p]; a[p] = a[c]; a[c] = tmp;
      c = p;
    }
  }
  pop(): number {
    const a = this.items, k = this.key;
    const top = a[0];
    const last = a[--this.size];
    if (this.size) {
      a[0] = last;
      let p = 0;
      for (;;) {
        const l = 2 * p + 1, r = l + 1;
        let m = p;
        if (l < this.size && k[a[l]] < k[a[m]]) m = l;
        if (r < this.size && k[a[r]] < k[a[m]]) m = r;
        if (m === p) break;
        const tmp = a[p]; a[p] = a[m]; a[m] = tmp;
        p = m;
      }
    }
    return top;
  }
}

const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];

/** BFS distance (4-neighbour) from every tile where `src` is true, capped at `cap`. */
function distanceField(width: number, height: number, src: (i: number) => boolean, cap: number): Uint8Array {
  const N = width * height;
  const dist = new Uint8Array(N).fill(255);
  const queue = new Int32Array(N);
  let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) if (src(i)) { dist[i] = 0; queue[qt++] = i; }
  while (qh < qt) {
    const c = queue[qh++];
    if (dist[c] >= cap) continue;
    const cx = c % width, cy = (c / width) | 0;
    for (let k = 0; k < 4; k++) {
      const x = cx + DX[k], y = cy + DY[k];
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const n = y * width + x;
      if (dist[n] !== 255) continue;
      dist[n] = dist[c] + 1;
      queue[qt++] = n;
    }
  }
  return dist;
}

/** Separable box blur, in place (`passes` passes ≈ a Gaussian). */
function blur(f: Float32Array, width: number, height: number, radius: number, passes: number) {
  const tmp = new Float32Array(f.length);
  const line = new Float32Array(Math.max(width, height));
  for (let p = 0; p < passes; p++) {
    for (let axis = 0; axis < 2; axis++) {
      const L = axis === 0 ? width : height, M = axis === 0 ? height : width;
      for (let b = 0; b < M; b++) {
        const idx = (a: number) => (axis === 0 ? b * width + a : a * width + b);
        for (let a = 0; a < L; a++) line[a] = f[idx(a)];
        let sum = 0;
        for (let a = -radius; a <= radius; a++) sum += line[Math.min(L - 1, Math.max(0, a))];
        for (let a = 0; a < L; a++) {
          tmp[idx(a)] = sum / (2 * radius + 1);
          sum += line[Math.min(L - 1, a + radius + 1)] - line[Math.max(0, a - radius)];
        }
      }
      f.set(tmp);
    }
  }
}

export function generateWorld(seed: string, width = DEFAULT_SIZE, height = width): WorldData {
  const t0 = performance.now();
  const seedHash = hashSeed(seed);
  const rng = mulberry32(seedHash);
  const nWarpX = createNoise2D(rng), nWarpY = createNoise2D(rng);
  const nBase = createNoise2D(rng), nRidge = createNoise2D(rng), nRange = createNoise2D(rng);
  const nIslet = createNoise2D(rng), nMeander = createNoise2D(rng);
  const nRain = createNoise2D(rng), nMoist = createNoise2D(rng), nTemp = createNoise2D(rng);
  const nPatch = createNoise2D(rng);

  const N = width * height;
  const S = Math.min(width, height);
  const elevation = new Float32Array(N);
  const moisture = new Float32Array(N);
  const temperature = new Float32Array(N);
  const biome = new Uint8Array(N);
  const river = new Uint8Array(N);
  const flow = new Int32Array(N).fill(-1);

  // ── 1–2. Shape + raw elevation ──────────────────────────────────────────────
  // Main body plus 3–5 lobes. Their sum (a soft union) gives peninsulas and bays.
  const lobes = [{ x: 0, y: 0, r: 0.52, a: 1 }];
  const lobeCount = 3 + Math.floor(rng() * 3);
  for (let k = 0; k < lobeCount; k++) {
    const ang = rng() * Math.PI * 2, d = 0.28 + rng() * 0.3;
    lobes.push({ x: Math.cos(ang) * d, y: Math.sin(ang) * d, r: 0.16 + rng() * 0.18, a: 0.65 + rng() * 0.35 });
  }
  const raw = new Float32Array(N);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // normalised coords in [-1, 1], domain-warped for a ragged coastline
      const u = (x / width - 0.5) * 2 + fbm(nWarpX, x, y, 3, 1 / 160) * 0.2;
      const v = (y / height - 0.5) * 2 + fbm(nWarpY, x, y, 3, 1 / 160) * 0.2;
      let shape = 0;
      for (const l of lobes) {
        const dx = u - l.x, dy = v - l.y;
        shape += l.a * Math.exp(-(dx * dx + dy * dy) / (l.r * l.r));
      }
      // The shape only decides where land is; it saturates inland (a plateau, not a dome),
      // so interior relief comes from hills and mountain belts.
      const inland = smoothstep(0.15, 0.6, shape);
      const hills = fbm(nBase, x, y, 6, 1 / 120); // -1..1, rolling terrain
      // Mountain belts: ridged crests, only where the low-frequency "range" field is high
      const belt = smoothstep(0.1, 0.5, fbm(nRange, x, y, 2, 1 / 300));
      const ridge = ridged(nRidge, x, y, 5, 1 / 170) * belt * inland;
      const islets = Math.max(0, fbm(nIslet, x, y, 3, 1 / 28)) * 0.22 * (1 - inland);
      // a gentle dome keeps the interior draining to the sea (otherwise it fills with lakes)
      let e = Math.min(shape, 0.45) + Math.min(shape, 1) * 0.25 + hills * 0.2 + ridge * 0.45 + islets;
      // force ocean near the map edge
      const edge = Math.min(x, y, width - 1 - x, height - 1 - y) / S;
      const f = smoothstep(0.015, 0.08, edge);
      e = e * f - (1 - f);
      raw[y * width + x] = e;
    }
  }
  // Sea level as a percentile → land is always ~LAND_TARGET of the map.
  const sorted = raw.slice().sort();
  const thr = sorted[Math.floor(N * (1 - LAND_TARGET))];
  const rawMin = sorted[0];

  // Land heights by rank: h = rank^2.4. Ocean depth from distance to land + raw depth.
  const landIdx: number[] = [];
  for (let i = 0; i < N; i++) if (raw[i] >= thr) landIdx.push(i);
  landIdx.sort((a, b) => raw[a] - raw[b]);
  const land = landIdx.length;
  for (let r = 0; r < land; r++) {
    const h = (r / land) ** 2.4;
    elevation[landIdx[r]] = SEA_LEVEL + h * (1 - SEA_LEVEL);
  }
  // A blurred land mask gives a smooth shelf around every coast (BFS distance would
  // make diamond-shaped shallows around small islets).
  const shelf = new Float32Array(N);
  for (let i = 0; i < N; i++) shelf[i] = raw[i] >= thr ? 1 : 0;
  blur(shelf, width, height, 3, 3);
  for (let i = 0; i < N; i++) {
    if (raw[i] >= thr) continue;
    const depth = 0.07 * Math.sqrt(1 - shelf[i]) + 1.0 * ((thr - raw[i]) / (thr - rawMin + 1e-9));
    elevation[i] = Math.max(0.01, SEA_LEVEL - 0.002 - depth);
  }

  // ── 3. Drainage via priority-flood (Barnes et al.) ──────────────────────────
  // Runs on the raw heights: rank redistribution preserves order, so flow directions are
  // the same, but depression depths stay comparable between lowland and highland.
  // Flood inward from the ocean, always expanding the lowest frontier tile; each tile
  // drains to whoever reached it. `spill` is the water level the flood needed.
  // Inside a filled depression every tile has the same spill level, so ties are broken
  // by a smooth seeded noise (`key`): rivers meander across flats instead of running in
  // the straight lines a scan-order tie-break produces.
  const spill = new Float64Array(N);
  const key = new Float64Array(N);
  const closed = new Uint8Array(N);
  const order = new Int32Array(N);
  let orderLen = 0;
  const heap = new MinHeap(key);
  const tie = (i: number) => {
    const x = i % width, y = (i / width) | 0;
    return (fbm(nMeander, x, y, 2, 1 / 10) * 0.5 + 0.5) * 3e-4 + hash2(x, y, seedHash) * 2e-5;
  };
  for (let i = 0; i < N; i++) {
    if (raw[i] < thr) { closed[i] = 1; spill[i] = key[i] = raw[i]; heap.push(i); }
  }
  while (heap.size) {
    const c = heap.pop();
    order[orderLen++] = c;
    const cx = c % width, cy = (c / width) | 0;
    for (let k = 0; k < 4; k++) {
      const x = cx + DX[k], y = cy + DY[k];
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const n = y * width + x;
      if (closed[n]) continue;
      closed[n] = 1;
      flow[n] = c;
      spill[n] = Math.max(raw[n], spill[c]);
      key[n] = Math.max(spill[n] + tie(n), key[c] + 1e-9);
      heap.push(n);
    }
  }
  // Lakes: depressions the flood had to fill noticeably.
  const lake = new Uint8Array(N);
  let lakeTiles = 0;
  for (let i = 0; i < N; i++) {
    if (raw[i] >= thr && spill[i] - raw[i] > LAKE_DEPTH) { lake[i] = 1; lakeTiles++; }
  }

  // ── 4. Rain from a prevailing wind ──────────────────────────────────────────
  // March along the wind's dominant axis; each tile takes its humidity from the tile
  // one step upwind (interpolated across the minor axis).
  const windAngle = rng() * Math.PI * 2;
  const wx = Math.cos(windAngle), wy = Math.sin(windAngle);
  const alongX = Math.abs(wx) >= Math.abs(wy);
  const L = alongX ? width : height, M = alongX ? height : width;
  const dir = Math.sign(alongX ? wx : wy) || 1;
  const drift = alongX ? wy / Math.abs(wx) : wx / Math.abs(wy); // minor-axis offset per step
  const at = (maj: number, min: number) => (alongX ? min * width + maj : maj * width + min);
  const hum = new Float32Array(N);
  const rain = new Float32Array(N);
  for (let a = 0; a < L; a++) {
    const maj = dir > 0 ? a : L - 1 - a;
    for (let b = 0; b < M; b++) {
      const i = at(maj, b);
      let hu = 1, eUp = SEA_LEVEL;
      if (a > 0) {
        const fb = Math.min(M - 1, Math.max(0, b - drift));
        const b0 = Math.floor(fb), b1 = Math.min(M - 1, b0 + 1), f = fb - b0;
        const i0 = at(maj - dir, b0), i1 = at(maj - dir, b1);
        hu = hum[i0] * (1 - f) + hum[i1] * f;
        eUp = Math.max(SEA_LEVEL, elevation[i0] * (1 - f) + elevation[i1] * f);
      }
      const e = elevation[i];
      if (e < SEA_LEVEL) {
        hu += (1 - hu) * 0.06; // the sea recharges the air
        rain[i] = hu * 0.004;
      } else {
        const climb = e - eUp;
        // base drizzle + orographic rain on rising ground; descending air rains less
        const rate = climb > 0 ? 0.0025 + climb * 10 : 0.0015;
        const r = hu * Math.min(0.45, rate);
        rain[i] = r;
        hu -= r;
        if (lake[i]) hu += (1 - hu) * 0.03; // lakes give a little back
      }
      hum[i] = hu;
    }
  }
  blur(rain, width, height, 4, 2);
  // Regional variety (storm tracks): ±35%
  const landRain: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      rain[i] *= 1 + fbm(nRain, x, y, 3, 1 / 220) * 0.35;
      if (elevation[i] >= SEA_LEVEL) landRain.push(rain[i]);
    }
  }
  // Normalise by the median, not the mean: wet mountain slopes would inflate the mean
  // and make ordinary lowland read as dry.
  landRain.sort((a, b) => a - b);
  const rainMedian = landRain[landRain.length >> 1] || 1;
  for (let i = 0; i < N; i++) rain[i] /= rainMedian; // 1 = typical land rainfall
  for (let k = 0; k < landRain.length; k++) landRain[k] /= rainMedian;
  // Rain percentile among land tiles (0 = driest, 1 = wettest). Raw rain spans orders of
  // magnitude (windward slopes vs rain shadows); the percentile spreads biomes evenly
  // across the Whittaker bands while keeping the wet/dry geography.
  const rainRank = (r: number) => {
    let lo = 0, hi = landRain.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (landRain[mid] < r) lo = mid + 1; else hi = mid; }
    return lo / landRain.length;
  };

  // ── 5. Rivers: rain-weighted flow accumulation (reverse flood order) ───────
  const acc = new Float32Array(N);
  // capped so a very wet coast doesn't sprout a stream every few tiles
  for (let i = 0; i < N; i++) if (elevation[i] >= SEA_LEVEL) acc[i] = Math.min(rain[i], 2.5);
  for (let j = orderLen - 1; j >= 0; j--) {
    const i = order[j];
    if (flow[i] >= 0) acc[flow[i]] += acc[i];
  }
  let riverTiles = 0;
  for (let i = 0; i < N; i++) {
    if (elevation[i] < SEA_LEVEL || lake[i] || acc[i] < RIVER_MIN) continue;
    river[i] = acc[i] >= RIVER_HUGE ? 3 : acc[i] >= RIVER_BIG ? 2 : 1;
    riverTiles++;
  }

  // ── 6–8. Moisture, temperature, biomes ──────────────────────────────────────
  const coast = distanceField(width, height, (i) => elevation[i] < SEA_LEVEL, 254);
  const fresh = distanceField(width, height, (i) => lake[i] === 1 || river[i] > 0, 6);
  const climateBase = 0.4 + rng() * 0.22; // some seeds are cooler, some warmer
  const aridity = (rng() - 0.5) * 0.16; // some seeds are drier, some wetter
  const hOf = (i: number) => Math.max(0, (elevation[i] - SEA_LEVEL) / (1 - SEA_LEVEL));
  const biomeCounts = new Array(BIOME_COUNT).fill(0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const h = hOf(i);
      // moisture: rain on a saturating curve, wetter beside rivers and lakes, a little noise
      const riparian = fresh[i] === 255 ? 0 : (1 - fresh[i] / 6) * (river[i] === 0 ? 0.22 : 0.3);
      const m = clamp01(0.1 + rainRank(rain[i]) * 0.8 - aridity + riparian + fbm(nMoist, x, y, 4, 1 / 50) * 0.11);
      // temperature: north is cold, height is cold, the sea moderates the coast
      const lat = y / height - 0.5;
      let t = climateBase + lat * 0.7 - h * 0.45 + fbm(nTemp, x, y, 3, 1 / 260) * 0.08;
      t += (0.55 - t) * 0.12 * Math.exp(-coast[i] / 8);
      t = clamp01(t);
      moisture[i] = m;
      temperature[i] = t;
      const patch = fbm(nPatch, x, y, 3, 1 / 36) * 0.5 + 0.5;
      let b: Biome;
      if (elevation[i] < SEA_LEVEL) b = classifyOcean(elevation[i], SEA_LEVEL, t, patch);
      else if (lake[i]) b = Biome.Lake;
      else {
        let slope = 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k], ny = y + DY[k];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          slope = Math.max(slope, Math.abs(h - hOf(ny * width + nx)));
        }
        b = classifyLand({ h, m, t, coast: coast[i], fresh: fresh[i], slope, patch });
      }
      biome[i] = b;
      biomeCounts[b]++;
    }
  }

  // Majority filter: a land tile whose biome differs from most of its 8 neighbours joins
  // them (removes single-tile speckle like lone snow tiles in rock). Coastal and wetland
  // biomes are left alone; they follow real features.
  const keep = (b: number) => b === Biome.Lake || b === Biome.Beach || b === Biome.Cliffs || b === Biome.Mangrove || b === Biome.Marsh || b === Biome.Bog || b === Biome.Dunes;
  const src = biome.slice();
  const votes = new Uint8Array(BIOME_COUNT);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x, b = src[i];
      if (elevation[i] < SEA_LEVEL || keep(b)) continue;
      votes.fill(0);
      let best = b, bestN = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nb = src[i + dy * width + dx];
        if (elevation[i + dy * width + dx] < SEA_LEVEL || keep(nb)) continue;
        if (++votes[nb] > bestN) { bestN = votes[nb]; best = nb; }
      }
      if (best !== b && bestN >= 5 && votes[b] <= 1) {
        biome[i] = best;
        biomeCounts[b]--; biomeCounts[best]++;
      }
    }
  }

  // ── Floodplains: low, flat ground beside a river that the water spreads over when it runs high.
  // Nearest river by a short search (bigger rivers reach further); proneness falls with distance
  // and with height above the river's own level. The wettest, flattest of it is marsh.
  const floodSrc = new Int32Array(N).fill(-1);
  const plain = new Uint8Array(N);
  {
    const fd = new Uint8Array(N).fill(255);
    const q = new Int32Array(N);
    let qh = 0, qt = 0;
    for (let i = 0; i < N; i++) if (river[i] && !lake[i]) { floodSrc[i] = i; fd[i] = 0; q[qt++] = i; }
    const reach = (r: number) => (r === 3 ? 10 : r === 2 ? 6 : 2);
    while (qh < qt) {
      const c = q[qh++];
      if (fd[c] >= reach(river[floodSrc[c]])) continue;
      const cx = c % width, cy = (c / width) | 0;
      for (let k = 0; k < 4; k++) {
        const x = cx + DX[k], y = cy + DY[k];
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const n = y * width + x;
        if (fd[n] !== 255 || elevation[n] < SEA_LEVEL || lake[n]) continue;
        fd[n] = fd[c] + 1; floodSrc[n] = floodSrc[c]; q[qt++] = n;
      }
    }
    for (let i = 0; i < N; i++) {
      const src = floodSrc[i];
      if (src < 0 || fd[i] === 0) continue;
      const R = reach(river[src]);
      const dh = hOf(i) - hOf(src);
      const f = (1 - (fd[i] - 1) / R) * clamp01(1 - dh / (FLOOD_RISE * river[src]));
      plain[i] = Math.round(clamp01(f) * 255);
      // the lowest, flattest reaches of the plain stay waterlogged: marsh (bog where cold)
      const b = biome[i];
      if (plain[i] > 190 && moisture[i] > 0.45 && (b === Biome.Grassland || b === Biome.Shrubland || b === Biome.Savanna || b === Biome.Steppe || b === Biome.Woodland || b === Biome.Heath)) {
        const nb = temperature[i] < 0.35 ? Biome.Bog : Biome.Marsh;
        biomeCounts[b]--; biomeCounts[nb]++; biome[i] = nb;
      }
    }
  }

  // ── Natural shelters: caves and rock overhangs at the foot of rock ──────────
  // A walkable tile next to bare rock (mountain, cliffs) or a sharp rise can hold a shelter.
  // Candidates are taken in hash order with a minimum spacing, so they're scattered.
  const shelter = new Uint8Array(N);
  const rocky = (b: number) => b === Biome.Mountain || b === Biome.Cliffs;
  const cands: number[] = [];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x, b = biome[i];
      if (elevation[i] < SEA_LEVEL || b === Biome.Lake || b === Biome.Snow || rocky(b) || river[i]) continue;
      let rock = 0, rise = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const j = i + dy * width + dx;
        if (rocky(biome[j])) rock++;
        rise = Math.max(rise, hOf(j) - hOf(i));
      }
      if ((rock >= 2 || rise > 0.06) && hash2(x, y, seedHash ^ 0x5e1) < 0.35) cands.push(i);
    }
  }
  cands.sort((a, b) => hash2(a, 7, seedHash) - hash2(b, 7, seedHash));
  const taken: number[] = [];
  const SPACING = 9;
  for (const i of cands) {
    const x = i % width, y = (i / width) | 0;
    if (taken.some((t) => Math.abs((t % width) - x) < SPACING && Math.abs(((t / width) | 0) - y) < SPACING)) continue;
    shelter[i] = hash2(x, y, seedHash ^ 0xca7e) < 0.4 ? 2 : 1;
    taken.push(i);
  }

  // ── Terrain steepness from the height difference to the neighbours ───────────
  // About 10% of land is steep and 2–3% cliff: mountain belts become barriers, with passes
  // where the slope eases. Lone cliff tiles are dropped so cliffs form lines and bands.
  const STEEP = 0.045, CLIFF = 0.065;
  const terrain = new Uint8Array(N);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (elevation[i] < SEA_LEVEL || lake[i]) continue;
      let m = 0;
      for (const j of [i - 1, i + 1, i - width, i + width]) if (elevation[j] >= SEA_LEVEL) m = Math.max(m, Math.abs(hOf(i) - hOf(j)));
      terrain[i] = m > CLIFF ? 3 : m > STEEP ? 2 : m > 0.025 ? 1 : 0;
      if (biome[i] === Biome.Cliffs && terrain[i] < 2) terrain[i] = 2;
    }
  }
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (terrain[i] !== 3) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && terrain[i + dy * width + dx] === 3) n++;
      if (n === 0) terrain[i] = 2;
    }
  }
  for (let i = 0; i < N; i++) if (terrain[i] === 3) shelter[i] = 0; // no cave on a cliff face itself

  const ore = materials({ width, height, seed, biome, terrain, river, coast, elevation, moisture, temperature });

  return {
    seed, width, height, elevation, moisture, temperature, biome, river, flow, coast, windAngle, shelter, terrain, ore,
    floodplain: plain, floodSrc, discharge: acc, drainOrder: order.slice(0, orderLen),
    stats: { landFraction: land / N, riverTiles, lakeTiles, genMs: Math.round(performance.now() - t0), biomeCounts },
  };
}
