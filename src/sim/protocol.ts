// Messages between the main thread (rendering/UI) and the sim worker.
// Keep this the ONLY coupling between the two sides.

import type { GameTime } from './clock';
import type { WorldData } from './worldgen';

export type ToSim =
  | { type: 'generate'; seed: string; size: number }
  | { type: 'setSpeed'; speed: number }; // 0 = paused

export type FromSim =
  | { type: 'world'; world: WorldData }
  | { type: 'time'; time: GameTime; speed: number };
