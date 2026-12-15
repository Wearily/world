// The global island (/global/): a socket to the server instead of the sim worker. The server owns
// the world; this page only watches. Messages arrive in the same shapes the worker sends.
import type { FromServer, FromSim, ToSim } from './sim/protocol';
import { GLOBAL_PROTOCOL } from './sim/protocol';
import { decodeState, encodeState, worldHash } from './sim/save';
import type { WorldData } from './sim/worldgen';

declare const __BUILD__: string;

/**
 * ws(s)://host of the global server: ?server=, else the build's VITE_GLOBAL_SERVER (the static
 * site on GitHub Pages), else a local server under `npm run dev`, else the server this page came from.
 */
export function serverUrl(params: URLSearchParams): string {
  const s = params.get('server') || (import.meta.env.VITE_GLOBAL_SERVER as string | undefined)
    || (import.meta.env.DEV ? 'ws://localhost:8787' : location.origin.replace(/^http/, 'ws'));
  return s.replace(/\/+$/, '');
}

export interface GlobalStatus { state: 'connecting' | 'making the island' | 'live' | 'offline'; yearSeconds?: number }

/** Connect, make (or fetch) the island, then pass every message on. Reconnects when the server goes away. */
export function connectGlobal(url: string, onMsg: (m: FromSim) => void, onStatus: (s: GlobalStatus) => void): (m: ToSim) => void {
  let ws: WebSocket | null = null;
  let ready = false; // the island is on screen: snapshots can be drawn
  let haveWorld: string | null = null;
  let retry = 1000;
  const queue: ToSim[] = [];
  const send = (m: ToSim) => { if (ws && ws.readyState === WebSocket.OPEN && ready) ws.send(encodeState(m)); else if (m.type !== 'view') queue.push(m); };

  const makeWorld = (seed: string, size: number) => new Promise<WorldData>((res) => {
    const w = new Worker(new URL('./sim/worldgen.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<WorldData>) => { w.terminate(); res(e.data); };
    w.postMessage({ seed, size });
  });
  const fetchWorld = async () => decodeState<WorldData>(new Uint8Array(await (await fetch(url.replace(/^ws/, 'http') + '/world')).arrayBuffer()));

  const open = () => {
    onStatus({ state: 'connecting' });
    ws = new WebSocket(url + '/ws');
    ws.binaryType = 'arraybuffer';
    ws.onmessage = async (e) => {
      const msg = decodeState<FromServer>(new Uint8Array(e.data as ArrayBuffer));
      if (msg.type === 'hello') {
        onStatus({ state: 'making the island', yearSeconds: msg.yearSeconds });
        // a new build on the server: this page may be stale (reload at most every 10 minutes)
        if ((msg.build !== __BUILD__ || msg.protocol !== GLOBAL_PROTOCOL) && __BUILD__ !== 'dev' && msg.build !== 'dev') {
          let last = 0;
          try { last = Number(sessionStorage.getItem('globalReload') ?? 0); sessionStorage.setItem('globalReload', String(Date.now())); } catch { /* storage blocked */ }
          if (Date.now() - last > 600_000) { location.reload(); return; }
        }
        if (haveWorld !== msg.worldHash) {
          let world = await makeWorld(msg.seed, msg.size);
          if (worldHash(world) !== msg.worldHash) world = await fetchWorld(); // made differently here: take the server's
          haveWorld = msg.worldHash;
          onMsg({ type: 'world', world });
        }
        ready = true;
        retry = 1000;
        onStatus({ state: 'live', yearSeconds: msg.yearSeconds });
        for (const m of queue.splice(0)) send(m);
        return;
      }
      if (ready) onMsg(msg);
    };
    ws.onclose = () => {
      ready = false;
      onStatus({ state: 'offline' });
      setTimeout(open, retry);
      retry = Math.min(30_000, retry * 2);
    };
  };
  open();
  return send;
}
