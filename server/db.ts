// The global world in Postgres (Railway's managed Postgres: DATABASE_URL). The world is one row per
// save: the save codec's bytes, gzipped, in a bytea. Splitting the sim state into rows would be
// slower and would lose the exact resume the codec gives; rows are for what the site queries.
//
// Kept: the last KEEP saves, the newest save of each of the last DAILY days, and the last BACKUPS
// backups (the save each new build or migration first ran on, and the world imported from a volume).
//
// Only one server may run the world: a session advisory lock, held while the world runs. A new
// deploy waits for it (answering /health meanwhile), so the old one saves last and the new one
// loads that save.
import pg from 'pg';
import { gzip, gunzipSync } from 'node:zlib';
import { promisify } from 'node:util';
import type { Meta, WorldStore } from './store';

const gz = promisify(gzip);

const MIGRATIONS: string[] = [
  `create table snapshots (
     id           bigserial primary key,
     world        text        not null,
     kind         text        not null default 'auto',   -- auto | backup | import
     note         text,
     tick         bigint      not null,
     save_version int         not null,
     build        text        not null,
     seed         text        not null,
     bytes        int         not null,
     data         bytea       not null,
     created_at   timestamptz not null default now()
   );
   create index snapshots_world_id on snapshots (world, id desc);`,
];

export interface PgOptions { url: string; world?: string; keep?: number; daily?: number; backups?: number }

/** a stable 32-bit key for the world's advisory lock */
function lockKey(world: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < world.length; i++) h = Math.imul(h ^ world.charCodeAt(i), 0x01000193);
  return h | 0;
}

export class PgStore implements WorldStore {
  readonly kind = 'postgres' as const;
  readonly world: string;
  private pool: pg.Pool;
  private lockClient: pg.PoolClient | null = null;
  private keep: number; private daily: number; private backups: number;

  constructor(o: PgOptions) {
    this.world = o.world ?? 'global';
    this.keep = o.keep ?? 12; this.daily = o.daily ?? 14; this.backups = o.backups ?? 20;
    const ssl = /sslmode=(require|verify)/.test(o.url) ? { rejectUnauthorized: false } : undefined;
    this.pool = new pg.Pool({ connectionString: o.url, max: 3, ssl, connectionTimeoutMillis: 10_000 });
    this.pool.on('error', (e) => console.error('db: idle client error', e.message));
  }

  /** Create or update the tables (each migration once, in order). */
  async migrate() {
    const c = await this.pool.connect();
    try {
      await c.query('select pg_advisory_lock(7151)'); // two servers starting at once migrate one after the other
      await c.query('create table if not exists schema_version (version int not null)');
      const r = await c.query<{ version: number }>('select version from schema_version');
      let v = r.rows[0]?.version ?? 0;
      if (!r.rows.length) await c.query('insert into schema_version values (0)');
      for (; v < MIGRATIONS.length; v++) {
        await c.query('begin');
        await c.query(MIGRATIONS[v]);
        await c.query('update schema_version set version = $1', [v + 1]);
        await c.query('commit');
        console.log(`db: schema v${v + 1}`);
      }
    } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally {
      await c.query('select pg_advisory_unlock(7151)').catch(() => {});
      c.release();
    }
  }

  /** Wait until no other server runs this world, then hold it until close(). */
  async lock(onWait: () => void) {
    const c = await this.pool.connect();
    const key = lockKey(this.world);
    const got = await c.query<{ ok: boolean }>('select pg_try_advisory_lock($1) as ok', [key]);
    if (!got.rows[0].ok) { onWait(); await c.query('select pg_advisory_lock($1)', [key]); }
    // losing this connection would let another server take the world: stop and let Railway restart us
    c.on('error', (e) => { console.error('db: lost the world lock', e.message); process.exit(1); });
    this.lockClient = c;
  }

  async meta(): Promise<Meta | null> {
    const r = await this.pool.query<{ build: string; save_version: number; tick: string; created_at: Date; seed: string }>(
      'select build, save_version, tick, created_at, seed from snapshots where world = $1 order by id desc limit 1', [this.world]);
    const m = r.rows[0];
    return m ? { build: m.build, saveVersion: m.save_version, tick: Number(m.tick), savedAt: m.created_at.toISOString(), seed: m.seed } : null;
  }

  async count() {
    const r = await this.pool.query<{ n: string }>('select count(*) as n from snapshots where world = $1', [this.world]);
    return Number(r.rows[0].n);
  }

  async load(): Promise<Uint8Array | null> {
    const r = await this.pool.query<{ id: string; data: Buffer }>(
      'select id, data from snapshots where world = $1 order by id desc limit 3', [this.world]);
    for (const row of r.rows) {
      try { return new Uint8Array(gunzipSync(row.data)); } catch (e) { console.error(`db: snapshot ${row.id} unreadable`, e); }
    }
    if (r.rows.length) throw new Error('db: no readable snapshot'); // never start a new island over a damaged one
    return null;
  }

  /** The latest save becomes a backup (kept past the usual rotation); no copy needed. */
  async backup(why: string) {
    const r = await this.pool.query<{ id: string }>(
      `update snapshots set kind = 'backup', note = $2
        where id = (select id from snapshots where world = $1 order by id desc limit 1) and kind = 'auto' returning id`, [this.world, why]);
    if (r.rows.length) console.log(`db: kept snapshot ${r.rows[0].id} (${why})`);
  }

  async save(bytes: Uint8Array, meta: Meta, fast = false) {
    const z = await gz(bytes, { level: fast ? 1 : 6 });
    await this.insert(z, meta, 'auto', null);
    await this.prune();
    return z.length;
  }

  /** Put an already zipped save in (the world moved from a volume). */
  async insert(z: Buffer, meta: Meta, kind: 'auto' | 'backup' | 'import', note: string | null) {
    await this.pool.query(
      'insert into snapshots (world, kind, note, tick, save_version, build, seed, bytes, data) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [this.world, kind, note, meta.tick, meta.saveVersion, meta.build, meta.seed, z.length, z]);
  }

  /** Drop the saves nobody will want: keep the last few, one a day for a while, and the backups. */
  async prune() {
    await this.pool.query(
      `delete from snapshots s where s.world = $1 and s.kind = 'auto'
         and s.id not in (select id from snapshots where world = $1 and kind = 'auto' order by id desc limit $2)
         and s.id not in (select distinct on (date_trunc('day', created_at)) id from snapshots
                           where world = $1 and kind = 'auto' and created_at > now() - make_interval(days => $3)
                           order by date_trunc('day', created_at), id desc)`,
      [this.world, this.keep, this.daily]);
    await this.pool.query(
      `delete from snapshots where world = $1 and kind <> 'auto'
         and id not in (select id from snapshots where world = $1 and kind <> 'auto' order by id desc limit $2)`,
      [this.world, this.backups]);
  }

  async close() {
    if (this.lockClient) { this.lockClient.release(true); this.lockClient = null; } // closing the session lets the next server in
    await this.pool.end();
  }
}
