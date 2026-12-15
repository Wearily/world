// The site itself, from the server: Vite's build (dist/) served as files.
//   /           the global island (dist/global/index.html): what a visitor sees
//   /global/    the same page (old links)
//   /play/      the single-player game (dist/index.html)
//   /assets/…   hashed bundles, cached for a year
// Text files are gzipped once and kept in memory.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { IncomingMessage, ServerResponse } from 'node:http';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.map': 'application/json',
};
const PAGES: Record<string, string> = { '/': 'global/index.html', '/global/': 'global/index.html', '/play/': 'index.html' };

interface File { body: Buffer; gz: Buffer | null; type: string }

/** A handler for the built site in `dir`, or null when there is no build (the server then serves only the world). */
export function siteHandler(dir: string): ((req: IncomingMessage, res: ServerResponse) => boolean) | null {
  if (!existsSync(join(dir, 'global', 'index.html'))) return null;
  const root = normalize(dir + sep);
  const cache = new Map<string, File | null>();

  const read = (rel: string): File | null => {
    if (cache.has(rel)) return cache.get(rel)!;
    const path = normalize(join(root, rel));
    let f: File | null = null;
    if (path.startsWith(root) && existsSync(path) && statSync(path).isFile()) {
      const body = readFileSync(path);
      const type = TYPES[extname(path)] ?? 'application/octet-stream';
      const text = /^text\/|json|svg|javascript/.test(type) && body.length > 1024;
      f = { body, gz: text ? gzipSync(body, { level: 9 }) : null, type };
    }
    if (cache.size < 500) cache.set(rel, f);
    return f;
  };

  return (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    let path: string;
    try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { return false; }
    if (path === '/global' || path === '/play') { res.statusCode = 301; res.setHeader('Location', path + '/'); res.end(); return true; }
    const page = PAGES[path];
    const f = read(page ?? path.slice(1));
    if (!f) return false;
    res.setHeader('Content-Type', f.type);
    res.setHeader('Cache-Control', page ? 'no-cache' : path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    const zip = f.gz && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    if (zip) res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    const body = zip ? f.gz! : f.body;
    res.setHeader('Content-Length', body.length);
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  };
}
