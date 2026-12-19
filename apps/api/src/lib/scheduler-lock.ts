// SPDX-License-Identifier: Apache-2.0
/**
 * Postgres advisory-lock leader guard for periodic schedulers.
 *
 * Keeps multi-replica API deployments from firing the same due routine or
 * workflow tick twice. When no Postgres pool is configured (single-process
 * local dev / desktop), runs `fn()` directly.
 */

import { getPgPool } from "./pg-pool.ts";

interface LockClient {
  query: (text: string, values?: unknown[]) => Promise<{ rows: { locked?: boolean }[] }>;
  release: () => void;
}

export interface LockPool {
  connect: () => Promise<LockClient>;
}

/**
 * Execute `fn` only while holding the session-level Postgres advisory lock
 * derived from `name`. Returns `{ ran: true, result }` when acquired, or
 * `{ ran: false }` when another replica already holds the lock.
 */
export async function withSchedulerLock<T>(
  name: string,
  fn: () => T | Promise<T>,
  poolOverride?: LockPool | null,
): Promise<{ ran: true; result: T } | { ran: false }> {
  const pool =
    poolOverride === undefined ? (getPgPool() as unknown as LockPool | null) : poolOverride;
  if (!pool) {
    return { ran: true, result: await fn() };
  }

  let client: LockClient | null = null;
  let acquired = false;
  try {
    client = await pool.connect();
    const { rows } = await client.query("SELECT pg_try_advisory_lock(hashtext($1)) AS locked", [
      name,
    ]);
    acquired = rows[0]?.locked === true;
    if (!acquired) return { ran: false };
    return { ran: true, result: await fn() };
  } finally {
    if (client) {
      if (acquired) {
        await client
          .query("SELECT pg_advisory_unlock(hashtext($1))", [name])
          .catch(() => undefined);
      }
      client.release();
    }
  }
}
