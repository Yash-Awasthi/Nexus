// SPDX-License-Identifier: Apache-2.0
/**
 * PersistentStore — Map-compatible store that survives server restarts.
 *
 * Backed by Postgres (nexus_kv table) when DATABASE_URL is set, otherwise a
 * JSON file under NEXUS_DATA_DIR. Route handlers stay synchronous — writes are
 * fire-and-forget to the backing store. On server start call load() once per
 * store to hydrate the in-memory map.
 *
 * Generic infrastructure, extracted from routes/api-bridge.ts (which owns its
 * own raw-pg pool for its ~17 direct query sites; this module keeps a private
 * pool so other route modules can share the store class without importing the
 * bridge monolith).
 *
 * With several API processes on one Postgres, each write names its row on the
 * replica channel and the others re-read it, so a map trails another replica's
 * write by milliseconds. Two replicas changing one record inside that window
 * still resolve as last write wins; both end up holding the same row.
 */

import fs from "node:fs";
import path from "node:path";

import { getPgPool } from "./pg-pool.ts";
import { broadcast, isReplicated, notifyArgs, onBroadcast, setResync } from "./replica-sync.ts";

/** NEXUS_DATA_DIR, else ./data (./data/stores for the JSON-backed stores, where they always lived). */
export function dataDir(sub?: "stores"): string {
  return process.env.NEXUS_DATA_DIR ?? path.join(process.cwd(), "data", ...(sub ? [sub] : []));
}

const _DATA_DIR = dataDir("stores");

const _getPool = getPgPool;

let _tableReady: Promise<void> | null = null;
/** Ensure the nexus_kv table exists (idempotent; called lazily by load()). */
function _ensureTable(): Promise<void> {
  if (_tableReady) return _tableReady;
  const pool = _getPool();
  if (!pool) {
    _tableReady = Promise.resolve();
    return _tableReady;
  }
  _tableReady = pool
    .query(
      `CREATE TABLE IF NOT EXISTS nexus_kv (
        collection TEXT NOT NULL,
        id         TEXT NOT NULL,
        data       JSONB NOT NULL,
        PRIMARY KEY (collection, id)
      )`,
    )
    .then(() => undefined)
    .catch(() => undefined);
  return _tableReady;
}

/** Every store this process built, so an erasure reaches records already held in memory. */
const _stores = new Set<PersistentStore<unknown>>();

/** Records name their account by key (`<id>`, `<id>::…` from `for`) or by an ownerId/userId field. */
function ownedBy(userId: string, key: string, val: unknown): boolean {
  if (key === userId || key.startsWith(`${userId}::`)) return true;
  const v = val as { ownerId?: unknown; userId?: unknown } | null;
  return typeof v === "object" && v !== null && (v.ownerId === userId || v.userId === userId);
}

/** Remove an account's records from every store, in memory and in the backing table. */
export async function eraseStoredRecords(userId: string): Promise<void> {
  for (const store of _stores) store.dropOwned(userId);
  // A write already on its way would put the row back after the delete.
  await flushStores();
  await _getPool()?.query(
    `DELETE FROM nexus_kv
     WHERE id = $1 OR starts_with(id, $1 || '::') OR data->>'ownerId' = $1 OR data->>'userId' = $1`,
    [userId],
  );
  broadcast("kv.erase", userId);
}

/** Resolves once every write made so far has reached the backing store. */
export async function flushStores(): Promise<void> {
  await Promise.all([..._stores].map((s) => s.flush()));
}

// ── Other replicas ───────────────────────────────────────────────────────────

/** Rows other replicas wrote and this one has not re-read, by collection; null is all of it. */
const _stale = new Map<string, Set<string> | null>();
let _pulling: Promise<void> | null = null;

function markStale(collection: string, id: string | null): void {
  const ids = _stale.get(collection);
  if (id === null) _stale.set(collection, null);
  else if (ids === undefined) _stale.set(collection, new Set([id]));
  else ids?.add(id);
}

/**
 * Resolves once every row another replica has announced is re-read. One pass at a time, so an
 * older read can never land on top of a newer one; hooks wait for the whole pass, so what they
 * act on has the rows it refers to.
 */
export function pullStale(): Promise<void> {
  _pulling ??= (async () => {
    const hooks: (() => void)[] = [];
    while (_stale.size > 0) {
      const batch = [..._stale];
      _stale.clear();
      for (const [collection, ids] of batch)
        for (const store of _stores)
          if (store.name === collection) hooks.push(await store.pull(ids && [...ids]));
    }
    for (const hook of hooks) hook();
  })().finally(() => {
    _pulling = null;
  });
  return _pulling;
}

onBroadcast("kv", (payload) => {
  const { c, id } = payload as { c: string; id: string };
  markStale(c, id);
  void pullStale();
});
onBroadcast("kv.erase", (userId) => {
  for (const store of _stores) store.dropOwned(userId as string);
});
setResync(() => {
  for (const store of _stores) if (store.loaded) markStale(store.name, null);
  return pullStale();
});

export class PersistentStore<T> {
  private _mem = new Map<string, T>();

  private _name: string;
  /** Writes on their way, by id: each waits for the one before it, so they land in order. */
  private _pending = new Map<string, Promise<void>>();
  /** One set per read in flight, collecting the ids written here meanwhile: the read predates them. */
  private _reads = new Set<Set<string>>();
  private _remoteHooks: ((ids: string[]) => void)[] = [];
  /** Whether `load` has been called: only then does a resync have a snapshot to renew. */
  loaded = false;

  get name(): string {
    return this._name;
  }

  constructor(_name: string) {
    this._name = _name;
    _stores.add(this as PersistentStore<unknown>);
  }

  /** Forget the account's records held in memory; the caller clears the table. */
  dropOwned(userId: string): void {
    for (const [key, val] of this._mem) if (ownedBy(userId, key, val)) this._forget(key);
  }

  /** Called with the ids that changed under this process because another replica wrote them. */
  onRemote(hook: (ids: string[]) => void): void {
    this._remoteHooks.push(hook);
  }

  async flush(): Promise<void> {
    await Promise.all(this._pending.values());
  }

  /** Load from backing store. Call once at server startup. */
  async load(): Promise<void> {
    this.loaded = true;
    await _ensureTable();
    const pool = _getPool();
    if (pool) {
      const written = this._startRead();
      try {
        const { rows } = await pool.query<{ id: string; data: T }>(
          "SELECT id, data FROM nexus_kv WHERE collection = $1",
          [this._name],
        );
        for (const r of rows) {
          // Key contract is a string id — skip rows that violate it (e.g. a
          // test pg mock that answers arbitrary row shapes for every query)
          // instead of hydrating garbage entries that crash readers.
          if (typeof r.id !== "string" || r.data === undefined || r.data === null) continue;
          if (!written.has(r.id)) this._mem.set(r.id, r.data);
        }
      } catch {
        /* table not yet created — first boot */
      } finally {
        this._reads.delete(written);
      }
    } else {
      try {
        const file = path.join(_DATA_DIR, `${this._name}.json`);
        const saved = JSON.parse(fs.readFileSync(file, "utf8")) as T[] | Record<string, T>;
        // Older files are a bare array, keyed by each value's id.
        const entries = Array.isArray(saved)
          ? saved.map((item) => [(item as { id: string }).id, item] as const)
          : Object.entries(saved);
        for (const [id, item] of entries) this._mem.set(id, item);
      } catch {
        /* first run — no file yet */
      }
    }
  }

  /**
   * Re-read these rows (null: the whole collection) after another replica wrote or deleted them.
   * Resolves with the call that tells this store's `onRemote` hooks what changed.
   */
  async pull(ids: string[] | null): Promise<() => void> {
    const pool = _getPool();
    if (!pool) return () => {};
    // Our own writes first: a read ahead of one would be stale the moment it lands.
    await Promise.all(ids ? ids.map((id) => this._pending.get(id)) : this._pending.values());
    const written = this._startRead();
    try {
      const { rows } = await pool.query<{ id: string; data: T }>(
        `SELECT id, data FROM nexus_kv WHERE collection = $1${ids ? " AND id = ANY($2)" : ""}`,
        ids ? [this._name, ids] : [this._name],
      );
      const next = new Map<string, T>();
      for (const r of rows)
        if (typeof r.id === "string" && r.data !== undefined && r.data !== null)
          next.set(r.id, r.data);
      const seen = new Set([...(ids ?? this._mem.keys()), ...next.keys()]);
      for (const id of seen) {
        // Written here since the read began. That write may have reached Postgres first, so look again.
        if (written.has(id)) {
          if (isReplicated()) markStale(this._name, id);
          continue;
        }
        const data = next.get(id);
        if (data === undefined) this._mem.delete(id);
        else this._mem.set(id, data);
      }
      const changed = [...seen].filter((id) => !written.has(id));
      return () => {
        for (const hook of this._remoteHooks) hook(changed);
      };
    } catch {
      /* leave existing snapshot intact on transient DB errors */
      return () => {};
    } finally {
      this._reads.delete(written);
    }
  }

  private _startRead(): Set<string> {
    const written = new Set<string>(this._pending.keys());
    this._reads.add(written);
    return written;
  }

  private _touch(id: string): void {
    for (const written of this._reads) written.add(id);
  }

  private _forget(id: string): void {
    this._touch(id);
    this._mem.delete(id);
  }
  /**
   * Re-read one entry from the backing store.
   *
   * The in-memory map is this process's copy, which goes stale the moment
   * another process writes the same collection — the worker running a job the
   * API started, for one. Returns undefined when the entry is unknown to both.
   */
  async refresh(id: string): Promise<T | undefined> {
    const pool = _getPool();
    if (!pool) return this._mem.get(id);
    try {
      const { rows } = await pool.query<{ data: T }>(
        "SELECT data FROM nexus_kv WHERE collection = $1 AND id = $2",
        [this._name, id],
      );
      const data = rows[0]?.data;
      if (data === undefined || data === null) return this._mem.get(id);
      this._mem.set(id, data);
      return data;
    } catch {
      return this._mem.get(id);
    }
  }

  // ── Map-compatible interface ───────────────────────────────────────────────

  get(id: string): T | undefined {
    return this._mem.get(id);
  }
  has(id: string): boolean {
    return this._mem.has(id);
  }
  get size(): number {
    return this._mem.size;
  }
  values(): IterableIterator<T> {
    return this._mem.values();
  }
  entries(): IterableIterator<[string, T]> {
    return this._mem.entries();
  }
  delete(id: string): void {
    this._forget(id);
    void this._write(id, null);
  }

  set(id: string, val: T): void {
    this._touch(id);
    this._mem.set(id, val);
    void this._write(id, val);
  }

  /** `set`, stored only after every write made before it, for a row that refers to those. */
  setLast(id: string, val: T): void {
    this._touch(id);
    this._mem.set(id, val);
    void this._write(id, val, flushStores());
  }

  /** `set`, resolved once the row is stored: for a write another process reads next. */
  async save(id: string, val: T): Promise<void> {
    this._touch(id);
    this._mem.set(id, val);
    await this._write(id, val);
  }

  /**
   * The caller's slice of the store: the same calls, with every key kept under
   * the caller's id, so one account can neither list nor address another's.
   */
  for(req: { nexusUserId?: string }) {
    const prefix = `${req.nexusUserId ?? "anonymous"}::`;
    return {
      get: (id: string) => this.get(prefix + id),
      has: (id: string) => this.has(prefix + id),
      set: (id: string, val: T) => this.set(prefix + id, val),
      delete: (id: string) => this.delete(prefix + id),
      values: () =>
        [...this._mem.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v),
    };
  }

  // ── Private persistence ────────────────────────────────────────────────────

  private _write(id: string, val: T | null, after?: Promise<void>): Promise<void> {
    // The file holds the whole map, so writing it now is always current.
    if (!_getPool()) return this._put(id, val);
    const before = after ?? this._pending.get(id);
    const write = before ? before.then(() => this._put(id, val)) : this._put(id, val);
    this._pending.set(id, write);
    const done = () => {
      if (this._pending.get(id) === write) this._pending.delete(id);
    };
    void write.then(done, done);
    return write;
  }

  private async _put(id: string, val: T | null): Promise<void> {
    const pool = _getPool();
    if (pool) {
      const [sql, args]: [string, unknown[]] =
        val === null
          ? ["DELETE FROM nexus_kv WHERE collection=$1 AND id=$2", [this._name, id]]
          : [
              "INSERT INTO nexus_kv (collection,id,data) VALUES($1,$2,$3) ON CONFLICT (collection,id) DO UPDATE SET data=$3",
              [this._name, id, val],
            ];
      // One statement, so the others hear of the row exactly when it is committed.
      const notify = isReplicated() ? notifyArgs("kv", { c: this._name, id }) : null;
      const n = args.length;
      await (
        notify
          ? pool.query(`WITH w AS (${sql}) SELECT pg_notify($${n + 1}, $${n + 2})`, [
              ...args,
              ...notify,
            ])
          : pool.query(sql, args)
      ).catch(() => {});
    } else {
      // JSON file — write entire collection (small stores, infrequent writes), keyed as in memory
      try {
        fs.mkdirSync(_DATA_DIR, { recursive: true });
        fs.writeFileSync(
          path.join(_DATA_DIR, `${this._name}.json`),
          JSON.stringify(Object.fromEntries(this._mem), null, 2),
        );
      } catch {
        /* ignore write errors (read-only fs) */
      }
    }
  }
}
