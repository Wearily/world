// Makes an island from its seed off the main thread (the global page: the server sends only the seed).
import { generateWorld } from './worldgen';
self.onmessage = (e: MessageEvent<{ seed: string; size: number }>) => {
  self.postMessage(generateWorld(e.data.seed, e.data.size, e.data.size));
};
