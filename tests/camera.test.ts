// Camera zoom: continuous and eased. A mouse notch zooms by a modest factor, a trackpad
// swipe zooms smoothly in proportion, - and = zoom while held, and zoom stays in range.
import { describe, expect, it } from 'vitest';
import type { Container } from 'pixi.js';
import { Camera, MAX_ZOOM, MIN_ZOOM } from '../src/render/camera';

const noop = () => {};

function makeCamera() {
  (globalThis as any).window ??= { addEventListener: noop };
  const canvas = { addEventListener: noop, clientWidth: 1400, clientHeight: 900, style: {} } as unknown as HTMLCanvasElement;
  const target = { scale: { set: noop }, position: { set: noop } } as unknown as Container;
  const cam = new Camera(canvas, target, 5120, 5120);
  const wheel = (deltaY: number, deltaMode = 0, x = 700, y = 450) =>
    (cam as any).onWheel({ deltaY, deltaMode, offsetX: x, offsetY: y, preventDefault: noop });
  const settle = () => { for (let i = 0; i < 120; i++) cam.update(16); };
  const key = (k: string, down: boolean) => (cam as any).onKey({ type: down ? 'keydown' : 'keyup', key: k, target: {} });
  return { cam, wheel, settle, key };
}

describe('camera zoom', () => {
  it('one mouse notch zooms by about a third, and back', () => {
    const { cam, wheel, settle } = makeCamera();
    expect(cam.zoom).toBe(1);
    wheel(-100); settle();
    expect(cam.zoom).toBeGreaterThan(1.25);
    expect(cam.zoom).toBeLessThan(1.5);
    wheel(100); settle();
    expect(cam.zoom).toBeCloseTo(1, 5);
  });

  it('zoom glides: right after a notch it is only part of the way there', () => {
    const { cam, wheel } = makeCamera();
    wheel(-100);
    cam.update(16);
    expect(cam.zoom).toBeGreaterThan(1);
    expect(cam.zoom).toBeLessThan(1.2);
  });

  it('line-mode wheels (Firefox) zoom like a pixel notch', () => {
    const { cam, wheel, settle } = makeCamera();
    wheel(-3, 1); settle();
    expect(cam.zoom).toBeGreaterThan(1.25);
  });

  it('a trackpad swipe zooms in proportion to the scroll, smoothly', () => {
    const { cam, wheel, settle } = makeCamera();
    for (let i = 0; i < 10; i++) wheel(-4);
    settle();
    expect(cam.zoom).toBeGreaterThan(1.05);
    expect(cam.zoom).toBeLessThan(1.2);
  });

  it('the point under the cursor stays put while zooming', () => {
    const { cam, wheel, settle } = makeCamera();
    const before = cam.screenToWorld(300, 200);
    wheel(-100, 0, 300, 200); settle();
    const after = cam.screenToWorld(300, 200);
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
  });

  it('zoom stays within its range', () => {
    const { cam, wheel, settle } = makeCamera();
    for (let i = 0; i < 50; i++) wheel(-150);
    settle();
    expect(cam.zoom).toBeCloseTo(MAX_ZOOM, 5);
    for (let i = 0; i < 80; i++) wheel(150);
    settle();
    expect(cam.zoom).toBeCloseTo(MIN_ZOOM, 5);
  });

  it('= zooms in and - zooms out while held', () => {
    const { cam, settle, key } = makeCamera();
    key('=', true); for (let i = 0; i < 30; i++) cam.update(16); key('=', false); settle();
    expect(cam.zoom).toBeGreaterThan(1.3);
    const z = cam.zoom;
    key('-', true); for (let i = 0; i < 30; i++) cam.update(16); key('-', false); settle();
    expect(cam.zoom).toBeLessThan(z);
  });
});
