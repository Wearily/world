// Wheel zoom sensitivity: a mouse notch is one step; a trackpad swipe (many small
// events) must not race through every zoom level.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Container } from 'pixi.js';
import { Camera } from '../src/render/camera';

const noop = () => {};

function makeCamera() {
  (globalThis as any).window ??= { addEventListener: noop };
  const canvas = { addEventListener: noop, clientWidth: 1400, clientHeight: 900, style: {} } as unknown as HTMLCanvasElement;
  const target = { scale: { set: noop }, position: { set: noop } } as unknown as Container;
  const cam = new Camera(canvas, target, 5120, 5120);
  const wheel = (deltaY: number, deltaMode = 0) =>
    (cam as any).onWheel({ deltaY, deltaMode, offsetX: 700, offsetY: 450, preventDefault: noop });
  return { cam, wheel };
}

describe('camera wheel zoom', () => {
  let t = 1000;
  beforeEach(() => { t = 1000; vi.spyOn(performance, 'now').mockImplementation(() => t); });
  afterEach(() => vi.restoreAllMocks());

  it('one mouse notch = one zoom step', () => {
    const { cam, wheel } = makeCamera();
    expect(cam.zoom).toBe(1);
    wheel(-100);
    expect(cam.zoom).toBe(2);
    t += 300; wheel(100);
    expect(cam.zoom).toBe(1);
  });

  it('line-mode wheels (Firefox) also step once per notch', () => {
    const { cam, wheel } = makeCamera();
    wheel(-3, 1);
    expect(cam.zoom).toBe(2);
  });

  it('a small trackpad nudge does not zoom', () => {
    const { cam, wheel } = makeCamera();
    for (let i = 0; i < 10; i++) { t += 16; wheel(-4); }
    expect(cam.zoom).toBe(1);
  });

  it('a fast trackpad swipe moves at most a couple of steps, not all of them', () => {
    const { cam, wheel } = makeCamera();
    // ~0.5 s swipe at 60 events/s, 30 px each = 900 px of scroll
    for (let i = 0; i < 30; i++) { t += 16; wheel(-30); }
    expect(cam.zoom).toBeGreaterThan(1);
    expect(cam.zoom).toBeLessThanOrEqual(4);
  });
});
