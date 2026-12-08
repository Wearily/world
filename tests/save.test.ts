/// <reference types="node" />
// Saving (src/sim/save.ts, Engine.save/load): what comes back must step exactly as the original,
// in a fresh copy of the modules, as after a server restart.
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { decodeState, encodeState, hashBytes } from '../src/sim/save';
import { mulberry32 } from '../src/sim/rng';
import { TICKS_PER_DAY } from '../src/sim/clock';

describe('save codec', () => {
  it('carries values, typed arrays, maps, sets, holes, shared references and generators', () => {
    const shared = { a: 1 };
    const r = mulberry32(42); r(); r();
    const holes: number[] = []; holes[3] = 7;
    const v = { n: [0, -0, 1.5, -3, 2 ** 40, NaN, Infinity, 'x', 'x', null, undefined, true], f: new Float32Array([1.25, -2]), i: new Int16Array([-5, 9]),
      m: new Map<unknown, unknown>([[1, shared], ['k', [shared]]]), s: new Set([3, 'z']), holes, r };
    const back = decodeState<typeof v>(encodeState(v));
    expect(back.n.slice(0, 5)).toEqual([0, -0, 1.5, -3, 2 ** 40]);
    expect(Object.is(back.n[1], -0)).toBe(true);
    expect(back.n[5]).toBeNaN();
    expect(back.n.slice(6)).toEqual([Infinity, 'x', 'x', null, undefined, true]);
    expect(back.f).toEqual(v.f); expect(back.i).toEqual(v.i);
    expect(back.m.get(1)).toBe((back.m.get('k') as unknown[])[0]); // one object, not two copies
    expect([...back.s]).toEqual([3, 'z']);
    expect(3 in back.holes && !(2 in back.holes)).toBe(true);
    expect(back.r()).toBe(r());
  });
  it('refuses closures and class instances', () => {
    expect(() => encodeState({ f: () => 1 })).toThrow(/function at state\.f/);
    expect(() => encodeState({ d: new Date() })).toThrow(/class instance/);
  });
});

describe('engine save and load', () => {
  it('a world loaded into fresh modules carries on exactly as if never saved', async () => {
    const A = await import('../src/sim/engine');
    const a = new A.Engine();
    a.generate({ seed: 'adrian', size: 640, startDay: 3 });
    for (let t = 0; t < TICKS_PER_DAY * 0.6; t++) a.step(); // save mid-day
    const bytes = a.save();
    for (let t = 0; t < TICKS_PER_DAY * 2; t++) a.step();
    const want = hashBytes(a.save());

    vi.resetModules();
    const B = await import('../src/sim/engine');
    expect(B.Engine).not.toBe(A.Engine);
    const b = new B.Engine();
    b.load(bytes);
    for (let t = 0; t < TICKS_PER_DAY * 2; t++) b.step();
    expect(hashBytes(b.save())).toBe(want);
    expect(b.tick).toBe(a.tick);
  }, 120_000);
});

// Every save version ever written (scripts/fixture.ts) must still load and run with the current code:
// the global island (server/) is a save from an older build every time new code is deployed.
describe('old saves load with this code', () => {
  const dir = new URL('./fixtures/', import.meta.url);
  const files = readdirSync(dir).filter((f: string) => /^save-v\d+\.bin\.gz$/.test(f));
  it('there is a fixture for the current save version', async () => {
    const { SAVE_VERSION } = await import('../src/sim/engine');
    expect(files).toContain(`save-v${SAVE_VERSION}.bin.gz`);
  });
  for (const f of files) {
    it(`${f} migrates, loads and runs`, async () => {
      const { Engine } = await import('../src/sim/engine');
      const e = new Engine();
      e.load(new Uint8Array(gunzipSync(readFileSync(new URL(f, dir)))));
      const before = e.tick;
      for (let t = 0; t < 3 * TICKS_PER_DAY; t++) e.step();
      expect(e.tick).toBe(before + 3 * TICKS_PER_DAY);
      const s = e.state!.society;
      let alive = 0;
      for (let i = 0; i < s.n; i++) if (s.alive[i]) { alive++; for (const a of [s.x, s.y, s.energy, s.health, s.mood]) expect(Number.isFinite(a[i])).toBe(true); }
      expect(alive).toBeGreaterThan(0);
      expect(e.detail(true, true)).toBeTruthy();
      expect(e.society({ x0: 0, y0: 0, x1: 100, y1: 100 })).toBeTruthy();
    }, 120_000);
  }
});
