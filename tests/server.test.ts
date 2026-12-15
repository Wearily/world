// The global server's pieces that don't need the world running: the site handler, and (when
// TEST_DATABASE_URL points at a throwaway Postgres) the database store.
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { siteHandler } from '../server/static';
import { PgStore } from '../server/db';

function call(h: NonNullable<ReturnType<typeof siteHandler>>, url: string) {
  const out = { status: 200, headers: {} as Record<string, unknown>, body: '' };
  const res = {
    set statusCode(s: number) { out.status = s; },
    setHeader(k: string, v: unknown) { out.headers[k.toLowerCase()] = v; },
    end(b?: Buffer) { if (b) out.body = b.toString(); },
  } as unknown as ServerResponse;
  const handled = h({ method: 'GET', url, headers: {} } as IncomingMessage, res);
  return { handled, ...out };
}

describe('site', () => {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  mkdirSync(join(dir, 'global')); mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), 'single player');
  writeFileSync(join(dir, 'global', 'index.html'), 'the live island');
  writeFileSync(join(dir, 'assets', 'main-abc.js'), 'x');
  writeFileSync(join(tmpdir(), 'secret.txt'), 'no');
  const h = siteHandler(dir)!;

  it('serves the live island at / and the game at /play/', () => {
    expect(call(h, '/').body).toBe('the live island');
    expect(call(h, '/global/').body).toBe('the live island');
    expect(call(h, '/play/?seed=a').body).toBe('single player');
    expect(call(h, '/play').status).toBe(301);
    const a = call(h, '/assets/main-abc.js');
    expect(a.body).toBe('x');
    expect(String(a.headers['cache-control'])).toContain('immutable');
  });
  it('leaves everything else to the server', () => {
    expect(call(h, '/nothing.js').handled).toBe(false);
    expect(call(h, '/../secret.txt').handled).toBe(false);
    expect(call(h, '/%2e%2e/secret.txt').handled).toBe(false);
  });
  it('is off without a build', () => expect(siteHandler(join(dir, 'none'))).toBeNull());
});

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)('postgres store', () => {
  const meta = (tick: number) => ({ build: 'test', saveVersion: 3, tick, savedAt: '', seed: 's' });
  it('saves, loads the latest, keeps backups, prunes the rest', async () => {
    const db = new PgStore({ url: url!, world: `test-${Date.now()}`, keep: 2, daily: 0, backups: 1 });
    await db.migrate();
    await db.lock(() => {});
    expect(await db.load()).toBeNull();
    for (let i = 1; i <= 3; i++) await db.save(new Uint8Array([i, i, i]), meta(i));
    await db.backup('new-build');
    for (let i = 4; i <= 6; i++) await db.save(new Uint8Array([i]), meta(i));
    expect([...(await db.load())!]).toEqual([6]);
    expect((await db.meta())!.tick).toBe(6);
    expect(await db.count()).toBe(3); // the last two and the backup
    await db.close();
  });
  it('lets only one server run a world', async () => {
    const world = `lock-${Date.now()}`;
    const a = new PgStore({ url: url!, world }), b = new PgStore({ url: url!, world });
    await a.lock(() => {});
    let waited = false;
    const got = b.lock(() => { waited = true; });
    await new Promise((r) => setTimeout(r, 200));
    expect(waited).toBe(true);
    await a.close();
    await got;
    await b.close();
  });
});
