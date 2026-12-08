// Saving the world: any sim state (typed arrays, plain objects, arrays, Maps, Sets, seeded
// generators) to bytes and back, keeping shared references and holes. Pure TS: the worker, the
// server and the tests all use it. The bytes are not compressed (the server gzips them on disk).
//
// A state that comes back from decode must step exactly as the original would have (tests/save.test.ts).

import { mulberry32 } from './rng';
import type { WorldData } from './worldgen';

const T_UNDEF = 0, T_NULL = 1, T_FALSE = 2, T_TRUE = 3, T_INT = 4, T_F64 = 5, T_STR = 6, T_ARR = 7, T_OBJ = 8,
  T_MAP = 9, T_SET = 10, T_TYPED = 11, T_REF = 12, T_RNG = 13, T_HOLE = 14, T_NEG0 = 15;

const TYPED = [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array] as const;
type Typed = InstanceType<(typeof TYPED)[number]>;

class Writer {
  buf: Uint8Array<ArrayBuffer> = new Uint8Array(1 << 16);
  view = new DataView(this.buf.buffer);
  at = 0;
  room(n: number) {
    if (this.at + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.at + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.at));
    this.buf = next; this.view = new DataView(next.buffer);
  }
  byte(b: number) { this.room(1); this.buf[this.at++] = b; }
  /** unsigned varint */
  uint(n: number) { this.room(10); while (n >= 0x80) { this.buf[this.at++] = (n % 0x80) | 0x80; n = Math.floor(n / 0x80); } this.buf[this.at++] = n; }
  f64(x: number) { this.room(8); this.view.setFloat64(this.at, x, true); this.at += 8; }
  bytes(b: Uint8Array) { this.uint(b.length); this.room(b.length); this.buf.set(b, this.at); this.at += b.length; }
}

const enc = new TextEncoder(), dec = new TextDecoder();

/** Encode a sim state. Throws on anything it cannot carry (a closure, a class instance), naming where it is. */
export function encodeState(value: unknown): Uint8Array<ArrayBuffer> {
  const w = new Writer();
  const seen = new Map<object, number>();
  const strings = new Map<string, number>();
  const put = (v: unknown, path: string): void => {
    if (v === undefined) return w.byte(T_UNDEF);
    if (v === null) return w.byte(T_NULL);
    if (v === false) return w.byte(T_FALSE);
    if (v === true) return w.byte(T_TRUE);
    if (typeof v === 'number') {
      if (Object.is(v, -0)) return w.byte(T_NEG0);
      if (Number.isInteger(v) && Math.abs(v) <= 0x3fffffff) { w.byte(T_INT); w.uint(v < 0 ? -2 * v - 1 : 2 * v); return; }
      w.byte(T_F64); w.f64(v); return;
    }
    if (typeof v === 'string') {
      // names and reasons repeat a lot: each string is written once, then by number
      const k = strings.get(v);
      if (k !== undefined) { w.byte(T_STR); w.uint(k + 1); return; }
      strings.set(v, strings.size);
      w.byte(T_STR); w.uint(0); w.bytes(enc.encode(v)); return;
    }
    if (typeof v === 'function') {
      const st = (v as { state?: () => number }).state;
      if (typeof st !== 'function') throw new Error(`save: a function at ${path}`);
      w.byte(T_RNG); w.uint(st() >>> 0); return;
    }
    if (typeof v !== 'object') throw new Error(`save: a ${typeof v} at ${path}`);
    const ref = seen.get(v);
    if (ref !== undefined) { w.byte(T_REF); w.uint(ref); return; }
    seen.set(v, seen.size);
    if (ArrayBuffer.isView(v)) {
      const kind = TYPED.findIndex((C) => v instanceof C);
      if (kind < 0) throw new Error(`save: an unknown typed array at ${path}`);
      const t = v as Typed;
      w.byte(T_TYPED); w.byte(kind);
      w.bytes(new Uint8Array(t.buffer, t.byteOffset, t.byteLength));
      return;
    }
    if (Array.isArray(v)) {
      w.byte(T_ARR); w.uint(v.length);
      for (let i = 0; i < v.length; i++) { if (!(i in v)) w.byte(T_HOLE); else put(v[i], path + '[' + i + ']'); }
      return;
    }
    if (v instanceof Map) {
      w.byte(T_MAP); w.uint(v.size);
      for (const [k, x] of v) { put(k, path + '.key'); put(x, path + '.get(' + String(k) + ')'); }
      return;
    }
    if (v instanceof Set) {
      w.byte(T_SET); w.uint(v.size);
      for (const x of v) put(x, path + '.item');
      return;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) throw new Error(`save: a class instance at ${path}`);
    const keys = Object.keys(v);
    w.byte(T_OBJ); w.uint(keys.length);
    for (const k of keys) { put(k, path); put((v as Record<string, unknown>)[k], path + '.' + k); }
  };
  put(value, 'state');
  return w.buf.slice(0, w.at);
}

/** Decode what encodeState wrote. Typed arrays get their own buffers. */
export function decodeState<T = unknown>(bytes: Uint8Array): T {
  let at = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const objs: unknown[] = [];
  const strings: string[] = [];
  const uint = () => { let n = 0, mul = 1, b: number; do { b = bytes[at++]; n += (b & 0x7f) * mul; mul *= 0x80; } while (b & 0x80); return n; };
  const raw = () => { const n = uint(); const out = bytes.subarray(at, at + n); at += n; return out; };
  const get = (): unknown => {
    const t = bytes[at++];
    switch (t) {
      case T_UNDEF: return undefined;
      case T_NULL: return null;
      case T_FALSE: return false;
      case T_TRUE: return true;
      case T_NEG0: return -0;
      case T_INT: { const z = uint(); return z % 2 ? -(z + 1) / 2 : z / 2; }
      case T_F64: { const x = view.getFloat64(at, true); at += 8; return x; }
      case T_STR: { const k = uint(); if (k) return strings[k - 1]; const s = dec.decode(raw()); strings.push(s); return s; }
      case T_RNG: return mulberry32(uint());
      case T_REF: return objs[uint()];
      case T_TYPED: {
        const C = TYPED[bytes[at++]];
        const b = raw();
        const copy = new Uint8Array(b.length); copy.set(b);
        const a = new C(copy.buffer, 0, b.length / C.BYTES_PER_ELEMENT);
        objs.push(a); return a;
      }
      case T_ARR: {
        const n = uint(); const a: unknown[] = new Array(n); objs.push(a);
        for (let i = 0; i < n; i++) { if (bytes[at] === T_HOLE) { at++; continue; } a[i] = get(); }
        return a;
      }
      case T_MAP: { const n = uint(); const m = new Map(); objs.push(m); for (let i = 0; i < n; i++) { const k = get(); m.set(k, get()); } return m; }
      case T_SET: { const n = uint(); const s = new Set(); objs.push(s); for (let i = 0; i < n; i++) s.add(get()); return s; }
      case T_OBJ: {
        const n = uint(); const o: Record<string, unknown> = {}; objs.push(o);
        for (let i = 0; i < n; i++) { const k = get() as string; o[k] = get(); }
        return o;
      }
      default: throw new Error(`load: bad tag ${t} at byte ${at - 1}`);
    }
  };
  return get() as T;
}

/** A short fingerprint of bytes (FNV-1a), to tell two saves or two worlds apart. */
export function hashBytes(b: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Fingerprint of a world's land (heights and biomes): a browser that made the island from the seed checks it is the server's. */
export function worldHash(w: WorldData): string {
  const e = new Uint8Array(w.elevation.buffer, w.elevation.byteOffset, w.elevation.byteLength);
  const b = new Uint8Array(w.biome.buffer, w.biome.byteOffset, w.biome.byteLength);
  return hashBytes(e) + hashBytes(b);
}
