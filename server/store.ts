// Where the global world is kept between restarts: a gzipped save on disk (a Railway volume in
// production), rotated, with a copy kept from before every new build or migration touches it.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { gzip, gunzipSync } from 'node:zlib';
import { promisify } from 'node:util';
import { join } from 'node:path';

const gz = promisify(gzip);

export interface Meta { build: string; saveVersion: number; tick: number; savedAt: string; seed: string }

export class Store {
  readonly dir: string;
  readonly keep: number;
  readonly keepBackups: number;
  constructor(dir: string, keep = 3, keepBackups = 20) {
    this.dir = dir; this.keep = keep; this.keepBackups = keepBackups;
    mkdirSync(join(dir, 'backups'), { recursive: true });
  }
  private file(k: number) { return join(this.dir, k ? `world.${k}.bin.gz` : 'world.bin.gz'); }
  private get metaFile() { return join(this.dir, 'world.json'); }

  meta(): Meta | null {
    try { return JSON.parse(readFileSync(this.metaFile, 'utf8')) as Meta; } catch { return null; }
  }

  /** The latest save that unzips (an older one if the latest is damaged), or null for a new world. */
  load(): Uint8Array | null {
    for (let k = 0; k < this.keep; k++) {
      if (!existsSync(this.file(k))) continue;
      try { return new Uint8Array(gunzipSync(readFileSync(this.file(k)))); } catch (e) { console.error(`store: ${this.file(k)} unreadable`, e); }
    }
    return null;
  }

  /**
   * Keep the save as it was before a new build (or a migration) runs on it: backups/<time>-<old build>-v<version>.bin.gz.
   * New code changes the world from here on, so this is the way back.
   */
  backup(why: string) {
    const m = this.meta();
    if (!m || !existsSync(this.file(0))) return;
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${m.build.slice(0, 7)}-v${m.saveVersion}-${why}.bin.gz`;
    copyFileSync(this.file(0), join(this.dir, 'backups', name));
    writeFileSync(join(this.dir, 'backups', name.replace('.bin.gz', '.json')), JSON.stringify(m, null, 1));
    const old = readdirSync(join(this.dir, 'backups')).filter((f) => f.endsWith('.bin.gz')).sort();
    for (const f of old.slice(0, Math.max(0, old.length - this.keepBackups))) { rmSync(join(this.dir, 'backups', f)); rmSync(join(this.dir, 'backups', f.replace('.bin.gz', '.json')), { force: true }); }
    console.log(`store: kept ${name}`);
  }

  /** Write a save: zip, write beside, rotate the older ones down, rename into place (a crash mid-write loses nothing). */
  async save(bytes: Uint8Array, meta: Meta, fast = false) {
    const z = await gz(bytes, { level: fast ? 1 : 6 });
    const tmp = this.file(0) + '.tmp';
    writeFileSync(tmp, z);
    for (let k = this.keep - 1; k > 0; k--) if (existsSync(this.file(k - 1))) renameSync(this.file(k - 1), this.file(k));
    renameSync(tmp, this.file(0));
    writeFileSync(this.metaFile, JSON.stringify(meta, null, 1));
    return z.length;
  }
}
