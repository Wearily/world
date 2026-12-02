// Pan/zoom camera. Drag to pan, wheel to zoom around the cursor, WASD/arrows to move.
// Zoom snaps to fixed steps and positions round to whole pixels so pixel art stays crisp.

import type { Container } from 'pixi.js';

const ZOOMS = [0.125, 0.25, 0.5, 1, 2, 3, 4, 6];
const WHEEL_STEP = 100; // scroll px per zoom step (about one mouse-wheel notch)
const STEP_COOLDOWN_MS = 180; // minimum time between zoom steps

export class Camera {
  x = 0; // world px at screen top-left
  y = 0;
  private zi = 3;
  private keys = new Set<string>();
  private drag: { sx: number; sy: number; cx: number; cy: number } | null = null;
  onChange?: () => void;

  constructor(
    private canvas: HTMLCanvasElement,
    private target: Container,
    private worldW: number,
    private worldH: number,
  ) {
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
  }

  get zoom() { return ZOOMS[this.zi]; }

  setWorldSize(w: number, h: number) { this.worldW = w; this.worldH = h; }

  /** Largest zoom step where the whole island fits, centred. */
  fit() {
    const sw = this.canvas.clientWidth, sh = this.canvas.clientHeight;
    this.zi = 0;
    for (let k = ZOOMS.length - 1; k >= 0; k--) {
      if (this.worldW * ZOOMS[k] <= sw * 1.5 && this.worldH * ZOOMS[k] <= sh * 1.5) { this.zi = k; break; }
    }
    this.x = this.worldW / 2 - sw / 2 / this.zoom;
    this.y = this.worldH / 2 - sh / 2 / this.zoom;
    this.apply();
  }

  /** Centre on a world point at a given zoom step (e.g. 4 = 4×). */
  focus(wx: number, wy: number, zoom: number) {
    const k = ZOOMS.indexOf(zoom);
    if (k >= 0) this.zi = k;
    this.x = wx - this.canvas.clientWidth / 2 / this.zoom;
    this.y = wy - this.canvas.clientHeight / 2 / this.zoom;
    this.apply();
  }

  /** Glide to centre on a world point (over ~0.4 s), zooming in to at least `minZoom`. */
  panTo(wx: number, wy: number, minZoom = 1) {
    if (this.zoom < minZoom) { const k = ZOOMS.indexOf(minZoom); if (k >= 0) this.zi = k; }
    this.glide = { x: wx - this.canvas.clientWidth / 2 / this.zoom, y: wy - this.canvas.clientHeight / 2 / this.zoom };
  }
  private glide: { x: number; y: number } | null = null;

  /** World point at the centre of the view. */
  center() { return { x: this.x + this.canvas.clientWidth / 2 / this.zoom, y: this.y + this.canvas.clientHeight / 2 / this.zoom }; }

  screenToWorld(sx: number, sy: number) {
    return { x: this.x + sx / this.zoom, y: this.y + sy / this.zoom };
  }

  /** Call every frame (handles keyboard panning). */
  update(dtMs: number) {
    if (this.glide) {
      const k = 1 - Math.exp(-dtMs / 90);
      this.x += (this.glide.x - this.x) * k;
      this.y += (this.glide.y - this.y) * k;
      if (Math.abs(this.glide.x - this.x) + Math.abs(this.glide.y - this.y) < 0.5) { this.x = this.glide.x; this.y = this.glide.y; this.glide = null; }
      this.apply();
    }
    let dx = 0, dy = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx--;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx++;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy--;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dy++;
    if (dx || dy) {
      const speed = (700 * dtMs) / 1000 / this.zoom;
      this.x += dx * speed;
      this.y += dy * speed;
      this.apply();
    }
  }

  apply() {
    const sw = this.canvas.clientWidth, sh = this.canvas.clientHeight;
    const z = this.zoom;
    const margin = 200 / z;
    this.x = Math.min(Math.max(this.x, -margin - sw / z / 2), this.worldW + margin - sw / z / 2);
    this.y = Math.min(Math.max(this.y, -margin - sh / z / 2), this.worldH + margin - sh / z / 2);
    this.target.scale.set(z);
    this.target.position.set(Math.round(-this.x * z), Math.round(-this.y * z));
    this.onChange?.();
  }

  // Wheel zoom: accumulate scroll distance and take one zoom step per WHEEL_STEP px,
  // with a cooldown between steps. Without this, a trackpad (which fires many small
  // wheel events per swipe) jumps through every zoom level in one gesture.
  private wheelAcc = 0;
  private wheelLast = 0; // time of the last wheel event (ms)
  private stepLast = 0; // time of the last zoom step (ms)

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const now = performance.now();
    // deltaMode 1 = lines (Firefox: 3 lines per notch), 2 = pages; normalise to pixels.
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
    if (now - this.wheelLast > 250 || Math.sign(dy) !== Math.sign(this.wheelAcc)) this.wheelAcc = 0;
    this.wheelLast = now;
    if (now - this.stepLast < STEP_COOLDOWN_MS) { this.wheelAcc = 0; return; } // swallow momentum
    this.wheelAcc += dy;
    if (Math.abs(this.wheelAcc) < WHEEL_STEP) return;
    this.wheelAcc = 0;
    this.stepLast = now;
    const before = this.screenToWorld(e.offsetX, e.offsetY);
    this.zi = Math.min(ZOOMS.length - 1, Math.max(0, this.zi + (dy < 0 ? 1 : -1)));
    this.x = before.x - e.offsetX / this.zoom;
    this.y = before.y - e.offsetY / this.zoom;
    this.apply();
  };

  private onDown = (e: PointerEvent) => {
    this.drag = { sx: e.clientX, sy: e.clientY, cx: this.x, cy: this.y };
    this.canvas.style.cursor = 'grabbing';
  };

  private onMove = (e: PointerEvent) => {
    if (!this.drag) return;
    this.x = this.drag.cx - (e.clientX - this.drag.sx) / this.zoom;
    this.y = this.drag.cy - (e.clientY - this.drag.sy) / this.zoom;
    this.apply();
  };

  private onUp = () => {
    this.drag = null;
    this.canvas.style.cursor = '';
  };

  private onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (e.type === 'keydown') this.keys.add(k);
    else this.keys.delete(k);
  };
}
