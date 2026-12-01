// Island world generation. Pure TS, no DOM, no Pixi: runs in a Worker or in tests.
//
// Pipeline:
//   1. elevation  = fractal noise + island falloff (+ domain warp for ragged coasts)
//   2. drainage   = priority-flood: every land tile gets a downstream neighbour,
//                   guaranteed to reach the sea. Depressions become lakes.
//   3. rivers     = tiles whose upstream catchment area passes a threshold
//   4. moisture   = noise + bonus near water
//   5. biomes     = classify(elevation, moisture, temperature)

import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { Biome, classify } from './biomes';
import { hashSeed, mulberry32 } from './rng';

export const SEA_LEVEL = 0.4;

export interface WorldData {
  seed: string;
  width: number;
  height: number;
  /** 0..1, sea level = SEA_LEVEL */
  elevation: Float32Array;
  /** 0..1 */
  moisture: Float32Array;
  /** 0..1, 1 = hot */
  temperature: Float32Array;
  biome: Uint8Array;
  /** 0 = none, 1 = stream, 2 = big river */
  river: Uint8Array;
  /** index of the downstream tile, -1 for ocean. Useful later for irrigation, pollution, boats. */
  flow: Int32Array;
  stats: { landFraction: number; riverTiles: number; lakeTiles: number; genMs: number };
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

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Binary min-heap of tile indices keyed by a Float32Array. */
class MinHeap {
  private items: number[] = [];
  constructor(private key: Float32Array) {}
  get size() { return this.items.length; }
  push(i: number) {
    const a = this.items, k = this.key;
    a.push(i);
    let c = a.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (k[a[p]] <= k[a[c]]) break;
      [a[p], a[c]] = [a[c], a[p]];
      c = p;
    }
  }
  pop(): number {
    const a = this.items, k = this.key;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let p = 0;
      for (;;) {
        const l = 2 * p + 1, r = l + 1;
        let m = p;
        if (l < a.length && k[a[l]] < k[a[m]]) m = l;
        if (r < a.length && k[a[r]] < k[a[m]]) m = r;
        if (m === p) break;
        [a[p], a[m]] = [a[m], a[p]];
        p = m;
      }
    }
    return top;
  }
}

export function generateWorld(seed: string, width = 256, height = 256): WorldData {
  const t0 = performance.now();
  const rng = mulberry32(hashSeed(seed));
  const nElev = createNoise2D(rng);
  const nWarp = createNoise2D(rng);
  const nMoist = createNoise2D(rng);
  const nTemp = createNoise2D(rng);

  const N = width * height;
  const elevation = new Float32Array(N);
  const moisture = new Float32Array(N);
  const temperature = new Float32Array(N);
  const biome = new Uint8Array(N);
  const river = new Uint8Array(N);
  const flow = new Int32Array(N).fill(-1);
  const scale = 256 / Math.max(width, height); // keep feature size stable across map sizes

  // 1. Elevation
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = x / width - 0.5, ny = y / height - 0.5;
      const warp = fbm(nWarp, x * scale, y * scale, 3, 1 / 90) * 0.22;
      const d = Math.sqrt(nx * nx + ny * ny) * 2 + warp; // 0 centre, 1 edge midpoint
      let e = fbm(nElev, x * scale, y * scale, 6, 1 / 80) * 0.5 + 0.5;
      e += 0.22 * (1 - d); // lift the interior so mountains sit inland
      const f = smoothstep(0.55, 0.98, d);
      e = e * (1 - f) - 0.15 * f; // force ocean at the map edge
      elevation[y * width + x] = e;
    }
  }
  // Redistribute land heights by rank: h = rank². Most land ends up as lowland,
  // with a few true peaks. Order is preserved, so drainage is unaffected.
  const landIdx: number[] = [];
  for (let i = 0; i < N; i++) if (elevation[i] >= SEA_LEVEL) landIdx.push(i);
  landIdx.sort((a, b) => elevation[a] - elevation[b]);
  for (let r = 0; r < landIdx.length; r++) {
    const h = (r / landIdx.length) ** 2;
    elevation[landIdx[r]] = SEA_LEVEL + h * (1 - SEA_LEVEL);
  }

  // 2. Drainage via priority-flood (Barnes et al.). Flood inward from the ocean,
  //    always expanding the lowest frontier tile. Each tile drains to whoever reached it.
  const filled = new Float32Array(elevation);
  const closed = new Uint8Array(N);
  const order = new Int32Array(N);
  let orderLen = 0;
  const heap = new MinHeap(filled);
  for (let i = 0; i < N; i++) {
    if (elevation[i] < SEA_LEVEL) { closed[i] = 1; heap.push(i); }
  }
  const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];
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
      if (elevation[n] >= SEA_LEVEL) flow[n] = c;
      filled[n] = Math.max(elevation[n], filled[c] + 1e-6);
      heap.push(n);
    }
  }

  // Lakes: noticeable depressions that the flood had to fill.
  const lake = new Uint8Array(N);
  let lakeTiles = 0;
  for (let i = 0; i < N; i++) {
    if (elevation[i] >= SEA_LEVEL && filled[i] - elevation[i] > 0.015) { lake[i] = 1; lakeTiles++; }
  }

  // 3. Flow accumulation (process from highest to lowest = reverse flood order).
  const acc = new Float32Array(N);
  let land = 0;
  for (let i = 0; i < N; i++) if (elevation[i] >= SEA_LEVEL) { acc[i] = 1; land++; }
  for (let j = orderLen - 1; j >= 0; j--) {
    const i = order[j];
    if (flow[i] >= 0) acc[flow[i]] += acc[i];
  }
  const threshold = Math.max(40, land * 0.006);
  let riverTiles = 0;
  for (let i = 0; i < N; i++) {
    if (elevation[i] >= SEA_LEVEL && !lake[i] && acc[i] >= threshold) {
      river[i] = acc[i] >= threshold * 10 ? 2 : 1;
      riverTiles++;
    }
  }

  // 4. Moisture: noise + bonus within ~12 tiles of any water (BFS distance).
  const dist = new Uint8Array(N).fill(255);
  const queue = new Int32Array(N);
  let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) {
    if (elevation[i] < SEA_LEVEL || lake[i] || river[i]) { dist[i] = 0; queue[qt++] = i; }
  }
  while (qh < qt) {
    const c = queue[qh++];
    if (dist[c] >= 12) continue;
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

  // 5. Temperature + biomes
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const e = elevation[i];
      const m0 = fbm(nMoist, x * scale, y * scale, 4, 1 / 70) * 0.5 + 0.5;
      const wet = dist[i] === 255 ? 0 : Math.max(0, 1 - dist[i] / 12);
      const m = Math.min(1, Math.max(0, m0 * 0.9 + wet * 0.22 - 0.06));
      const h = Math.max(0, (e - SEA_LEVEL) / (1 - SEA_LEVEL));
      // warmer to the south, colder with altitude, plus broad noise
      const lat = y / height - 0.5;
      const t = Math.min(1, Math.max(0, 0.64 + lat * 0.6 - h * 0.5 + fbm(nTemp, x * scale, y * scale, 3, 1 / 120) * 0.3));
      moisture[i] = m;
      temperature[i] = t;
      biome[i] = lake[i] ? Biome.Lake : classify(e, m, t, SEA_LEVEL);
    }
  }

  return {
    seed, width, height, elevation, moisture, temperature, biome, river, flow,
    stats: { landFraction: land / N, riverTiles, lakeTiles, genMs: Math.round(performance.now() - t0) },
  };
}
