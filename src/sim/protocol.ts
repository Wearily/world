// Messages between the main thread (rendering/UI) and the sim worker.
// Keep this the ONLY coupling between the two sides.

import type { GameTime } from './clock';
import type { WorldData } from './worldgen';

/** Ecology fields quantised to bytes (0..255 = 0..1), one per tile. Sent once per day. */
export interface NatureSnapshot {
  day: number;
  grass: Uint8Array;
  shrub: Uint8Array;
  trees: Uint8Array;
  snow: Uint8Array;
  vigor: Uint8Array;
  soil: Uint8Array;
  berries: Uint8Array;
}

/** Coarse weather grid (cells of `cell` tiles), sent with every time update. */
export interface WeatherSnapshot {
  gw: number;
  gh: number;
  cell: number;
  cloud: Float32Array;
  rain: Float32Array;
  /** -1..1 slow wet/dry anomaly */
  anomaly: number;
  /** direction fronts are moving, radians */
  windAngle: number;
}

export type ToSim =
  /** startDay > 0 fast-forwards the sim that many days before the first snapshot */
  | { type: 'generate'; seed: string; size: number; startDay?: number }
  | { type: 'setSpeed'; speed: number }; // 0 = paused

export type FromSim =
  | { type: 'world'; world: WorldData }
  | { type: 'time'; time: GameTime; speed: number; weather?: WeatherSnapshot; seasonTemp: number }
  | { type: 'nature'; nature: NatureSnapshot };
