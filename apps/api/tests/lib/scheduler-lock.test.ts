// SPDX-License-Identifier: Apache-2.0
import { describe, it, expect, vi } from "vite-plus/test";

import { withSchedulerLock, type LockPool } from "../../src/lib/scheduler-lock.ts";

function makePool(locked: boolean): {
  pool: LockPool;
  queries: string[];
  released: () => boolean;
} {
  const queries: string[] = [];
  let isReleased = false;
  const pool: LockPool = {
    async connect() {
      return {
        async query(text: string) {
          queries.push(text);
          if (text.includes("pg_try_advisory_lock")) return { rows: [{ locked }] };
          return { rows: [] };
        },
        release() {
          isReleased = true;
        },
      };
    },
  };
  return { pool, queries, released: () => isReleased };
}

describe("withSchedulerLock", () => {
  it("runs directly when no Postgres pool is configured", async () => {
    const res = await withSchedulerLock("org-scheduler", () => 42, null);
    expect(res).toEqual({ ran: true, result: 42 });
  });

  it("acquires the advisory lock, runs fn, unlocks, and releases the client", async () => {
    const { pool, queries, released } = makePool(true);
    const res = await withSchedulerLock("org-scheduler", async () => "ok", pool);
    expect(res).toEqual({ ran: true, result: "ok" });
    expect(queries[0]).toContain("pg_try_advisory_lock");
    expect(queries[1]).toContain("pg_advisory_unlock");
    expect(released()).toBe(true);
  });

  it("skips fn and releases without unlocking when another replica holds the lock", async () => {
    const { pool, queries, released } = makePool(false);
    const fn = vi.fn(() => "should-not-run");
    const res = await withSchedulerLock("org-scheduler", fn, pool);
    expect(res).toEqual({ ran: false });
    expect(fn).not.toHaveBeenCalled();
    expect(queries).toHaveLength(1);
    expect(released()).toBe(true);
  });

  it("still unlocks and releases if fn throws", async () => {
    const { pool, queries, released } = makePool(true);
    await expect(
      withSchedulerLock(
        "org-scheduler",
        () => {
          throw new Error("boom");
        },
        pool,
      ),
    ).rejects.toThrow("boom");
    expect(queries[1]).toContain("pg_advisory_unlock");
    expect(released()).toBe(true);
  });
});
