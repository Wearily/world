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

/** Every live animal (index i across the arrays), plus carcasses. Sent with every time update. */
export interface FaunaSnapshot {
  count: number;
  uid: Uint32Array;
  /** tile coordinates (float) */
  x: Float32Array;
  y: Float32Array;
  /** index into SPECIES */
  species: Uint8Array;
  /** Anim: 0 stand, 1 walk, 2 run, 3 eat, 4 sleep */
  anim: Uint8Array;
  facing: Int8Array;
  /** bit 0 = male, bit 1 = young */
  flags: Uint8Array;
  carcX: Float32Array;
  carcY: Float32Array;
}

export type ToSim =
  /** startDay > 0 fast-forwards the sim that many days before the first snapshot */
  | { type: 'generate'; seed: string; size: number; startDay?: number }
  | { type: 'setSpeed'; speed: number }; // 0 = paused

export type FromSim =
  | { type: 'world'; world: WorldData }
  | { type: 'time'; time: GameTime; speed: number; weather?: WeatherSnapshot; seasonTemp: number; fauna?: FaunaSnapshot }
  | { type: 'nature'; nature: NatureSnapshot };
