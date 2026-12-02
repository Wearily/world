// Pan/zoom camera. Drag to pan, wheel to zoom around the cursor, WASD/arrows to move,
// - and = to zoom out and in. Zoom is continuous and eases toward its target, so it glides
// instead of jumping; the screen position still rounds to whole pixels.

import type { Container } from 'pixi.js';

const ZOOMS = [0.125, 0.25, 0.5, 1, 2, 3, 4, 6]; // steps used by fit() and focus()
export const MIN_ZOOM = 0.125, MAX_ZOOM = 6;
/** Zoom factor per pixel of scroll: one mouse notch (~100 px) zooms by ~35%. */
const WHEEL_RATE = 0.003;
/** Zoom per second while - or = is held. */
const KEY_RATE = 2.2;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export class Camera {
  x = 0; // world px at screen top-left
  y = 0;
  private z = 1; // current zoom
  private zTarget = 1; // where the zoom is easing to
  private anchor = { x: 0, y: 0 }; // screen point that stays put while zooming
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

  get zoom() { return this.z; }

  setWorldSize(w: number, h: number) { this.worldW = w; this.worldH = h; }

  /** Largest zoom step where the whole island fits, centred. */
  fit() {
    const sw = this.canvas.clientWidth, sh = this.canvas.clientHeight;
    this.z = ZOOMS[0];
    for (let k = ZOOMS.length - 1; k >= 0; k--) {
      if (this.worldW * ZOOMS[k] <= sw * 1.5 && this.worldH * ZOOMS[k] <= sh * 1.5) { this.z = ZOOMS[k]; break; }
    }
    this.zTarget = this.z;
    this.x = this.worldW / 2 - sw / 2 / this.zoom;
    this.y = this.worldH / 2 - sh / 2 / this.zoom;
    this.apply();
  }

  /** Centre on a world point at a given zoom step (e.g. 4 = 4×). */
  focus(wx: number, wy: number, zoom: number) {
    this.z = this.zTarget = clampZoom(zoom);
    this.x = wx - this.canvas.clientWidth / 2 / this.zoom;
    this.y = wy - this.canvas.clientHeight / 2 / this.zoom;
    this.apply();
  }

  /** Glide to centre on a world point (over ~0.4 s), zooming in to at least `minZoom`. */
  panTo(wx: number, wy: number, minZoom = 1) {
    if (this.zoom < minZoom) this.z = this.zTarget = clampZoom(minZoom);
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
    // - and = zoom out and in about the centre of the screen while held
    const zin = this.keys.has('=') || this.keys.has('+'), zout = this.keys.has('-') || this.keys.has('_');
    if (zin !== zout) {
      this.zTarget = clampZoom(this.zTarget * Math.pow(KEY_RATE, ((zin ? 1 : -1) * dtMs) / 1000));
      this.anchor = { x: this.canvas.clientWidth / 2, y: this.canvas.clientHeight / 2 };
    }
    // ease the zoom toward its target (in log space), keeping the anchor point still
    if (Math.abs(Math.log(this.zTarget / this.z)) > 0.002) {
      const before = this.screenToWorld(this.anchor.x, this.anchor.y);
      const k = 1 - Math.exp(-dtMs / 70);
      this.z = Math.exp(Math.log(this.z) + (Math.log(this.zTarget) - Math.log(this.z)) * k);
      if (Math.abs(Math.log(this.zTarget / this.z)) <= 0.002) this.z = this.zTarget;
      this.x = before.x - this.anchor.x / this.z;
      this.y = before.y - this.anchor.y / this.z;
      if (this.glide) this.glide = null;
      this.apply();
    }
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

  // Wheel zoom: every bit of scroll changes the target zoom in proportion (a mouse notch
  // ~35%, a trackpad swipe smoothly), about the cursor; update() eases toward it.
  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    // deltaMode 1 = lines (Firefox: 3 lines per notch), 2 = pages; normalise to pixels.
    const dy = Math.max(-150, Math.min(150, e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1)));
    this.zTarget = clampZoom(this.zTarget * Math.exp(-dy * WHEEL_RATE));
    this.anchor = { x: e.offsetX, y: e.offsetY };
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
