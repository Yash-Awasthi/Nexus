// SPDX-License-Identifier: Apache-2.0
/**
 * Two API processes on one Postgres: each sees the other's writes, one leads, scheduled work
 * runs once, and the survivor takes over. A replica here is a fresh module graph with its own
 * pool and session, which is all two processes would share anyway: the database.
 *
 * Gated on NEXUS_TEST_POSTGRES_URL like the concurrent-migration test; LISTEN and session locks
 * need a server.
 */
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { directUrl } from "../../src/lib/replica-sync.ts";

vi.unmock("pg");

const PG_URL = process.env.NEXUS_TEST_POSTGRES_URL ?? "";
const DB_NAME = `nexus_replicas_${process.pid}`;

describe("directUrl", () => {
  it("prefers the explicit direct URL, and undoes Neon's pooled host", () => {
    const pooled = "postgresql://u:p@ep-x-pooler.eu.neon.tech/db?sslmode=require";
    expect(directUrl({ DATABASE_URL: pooled, DATABASE_URL_DIRECT: "postgresql://d/x" })).toBe(
      "postgresql://d/x",
    );
    expect(directUrl({ DATABASE_URL: pooled })).toBe(
      "postgresql://u:p@ep-x.eu.neon.tech/db?sslmode=require",
    );
    expect(directUrl({ DATABASE_URL: "postgresql://db:5432/x" })).toBe("postgresql://db:5432/x");
    expect(directUrl({})).toBeUndefined();
  });
});

async function startReplica() {
  vi.resetModules();
  const sync = await import("../../src/lib/replica-sync.ts");
  await sync.startReplicaSync();
  const { PersistentStore, flushStores, pullStale } =
    await import("../../src/lib/persistent-store.ts");
  const rt = await import("../../src/lib/org-runtime.ts");
  const work = await import("../../src/lib/org-work.ts");
  const sched = await import("../../src/lib/org-scheduler.ts");
  const org = await import("../../src/lib/org-store.ts");
  const { closePgPools } = await import("../../src/lib/pg-pool.ts");
  await org.loadOrgStore();
  const stop = async () => {
    sched.stopScheduler();
    await flushStores();
    await sync.stopReplicaSync();
    await pullStale();
    await closePgPools();
  };
  return { sync, PersistentStore, flushStores, rt, work, sched, org, stop };
}
type Replica = Awaited<ReturnType<typeof startReplica>>;

describe.runIf(PG_URL.length > 0)("two API replicas on one Postgres", () => {
  const saved = process.env.DATABASE_URL;
  let admin: pg.Client;
  let db: pg.Client;
  let live: Replica[] = [];

  const pair = async () => {
    const a = await startReplica();
    const b = await startReplica();
    live = [a, b];
    return { a, b };
  };

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: PG_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${DB_NAME}`);
    const url = new URL(PG_URL);
    url.pathname = `/${DB_NAME}`;
    process.env.DATABASE_URL = url.toString();
    db = new pg.Client({ connectionString: url.toString() });
    await db.connect();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await Promise.all(live.map((r) => r.stop()));
    live = [];
    await db.query("TRUNCATE nexus_kv");
  });
  afterAll(async () => {
    process.env.DATABASE_URL = saved;
    await db.end();
    await admin.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
    await admin.end();
  });

  it("shows one replica's writes, deletes and erasures to the other", async () => {
    const { a, b } = await pair();
    const inA = new a.PersistentStore<{ v: number; ownerId?: string }>("t");
    const inB = new b.PersistentStore<{ v: number; ownerId?: string }>("t");
    await Promise.all([inA.load(), inB.load()]);
    const changed: string[] = [];
    inB.onRemote((ids) => changed.push(...ids));

    inA.set("x", { v: 1 });
    await vi.waitFor(() => expect(inB.get("x")).toEqual({ v: 1 }));
    expect(changed).toEqual(["x"]);
    inB.set("x", { v: 2 });
    await vi.waitFor(() => expect(inA.get("x")).toEqual({ v: 2 }));
    inA.delete("x");
    await vi.waitFor(() => expect(inB.has("x")).toBe(false));

    inA.set("mine", { v: 3, ownerId: "alice" });
    await vi.waitFor(() => expect(inB.has("mine")).toBe(true));
    const { eraseStoredRecords } = await import("../../src/lib/persistent-store.ts");
    await eraseStoredRecords("alice");
    await vi.waitFor(() => expect(inA.has("mine")).toBe(false));
  });

  it("converges when both write the same row at once", async () => {
    const { a, b } = await pair();
    const inA = new a.PersistentStore<{ v: string }>("race");
    const inB = new b.PersistentStore<{ v: string }>("race");
    await Promise.all([inA.load(), inB.load()]);
    for (let i = 0; i < 200; i++) {
      inA.set("k", { v: `a${i}` });
      inB.set("k", { v: `b${i}` });
      if (i % 7 === 0) await new Promise((r) => setTimeout(r, 1));
    }
    await Promise.all([a.flushStores(), b.flushStores()]);
    await vi.waitFor(async () => {
      const { rows } = await db.query<{ data: { v: string } }>(
        "SELECT data FROM nexus_kv WHERE collection = 'race'",
      );
      expect(rows[0]!.data.v).toMatch(/199$/);
      expect([inA.get("k"), inB.get("k")]).toEqual([rows[0]!.data, rows[0]!.data]);
    });
  });

  it("fires a due routine once, and the leader runs a wake the follower queued", async () => {
    const { a, b } = await pair();
    expect([a.sync.isLeader(), b.sync.isLeader()]).toEqual([true, false]);
    const ran: string[] = [];
    a.rt.registerAdapter("nexus", async () => (ran.push("a"), { ok: true, output: "done" }));
    b.rt.registerAdapter("nexus", async () => (ran.push("b"), { ok: true, output: "done" }));

    // Everything is created on the follower, where a request may land.
    const c = b.org.createCompany("alice", { name: "Two Replicas" });
    const agent = b.org.createAgent("alice", c.id, { name: "Dev" });
    const task = b.work.createTask("alice", c.id, { title: "Once", assigneeAgentId: agent.id });
    const run = b.rt.enqueueWake("alice", agent.id, { source: "manual", taskId: task.id });
    await vi.waitFor(() => expect(b.rt.getRun("alice", run.id).finishedAt).toBeTruthy(), 10_000);
    expect(ran).toEqual(["a"]);

    b.sched.createRoutine("alice", c.id, {
      title: "Every minute",
      cron: "* * * * *",
      assigneeAgentId: agent.id,
    });
    const filed = (r: Replica) =>
      r.work.listTasks("alice", c.id, {}).filter((t) => t.title.includes("Every minute"));
    await a.flushStores();
    await b.flushStores();
    await vi.waitFor(() => expect(a.sched.listRoutines("alice", c.id)).toHaveLength(1));

    // Both clocks pass the same minute; the timers are the real ones, sped up.
    vi.useFakeTimers({ toFake: ["setInterval", "Date"], now: Date.now() });
    a.sched.startScheduler();
    b.sched.startScheduler();
    vi.advanceTimersByTime(60_000);
    vi.useRealTimers();
    await a.flushStores();
    await b.flushStores();
    await vi.waitFor(() => expect(filed(b).length).toBeGreaterThan(0));
    const minutes = new Set(filed(a).map((t) => t.createdAt.slice(0, 16)));
    expect(filed(a)).toHaveLength(minutes.size);
    expect(filed(b)).toHaveLength(filed(a).length);
  }, 30_000);

  it("hands over when the leader leaves, and fails the run it left behind", async () => {
    const { a, b } = await pair();
    a.rt.registerAdapter("nexus", () => new Promise(() => {}));
    const c = a.org.createCompany("alice", { name: "Handover" });
    const agent = a.org.createAgent("alice", c.id, { name: "Dev" });
    const task = a.work.createTask("alice", c.id, { title: "Cut off", assigneeAgentId: agent.id });
    const run = a.rt.enqueueWake("alice", agent.id, { source: "manual", taskId: task.id });
    await vi.waitFor(() => expect(b.rt.getRun("alice", run.id).status).toBe("running"));

    await a.stop();
    live = [b];
    await vi.waitFor(() => expect(b.sync.isLeader()).toBe(true), 12_000);
    expect(b.rt.getRun("alice", run.id)).toMatchObject({
      status: "failed",
      error: expect.stringContaining("Interrupted:"),
    });
    expect(b.work.getTask("alice", task.id).checkoutRunId).toBeNull();
  }, 30_000);

  it("a second replica booting leaves the leader's live run alone, and can cancel it", async () => {
    const a = await startReplica();
    live = [a];
    a.rt.registerAdapter(
      "nexus",
      (ctx) =>
        new Promise((_, reject) =>
          ctx.signal.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    );
    const c = a.org.createCompany("alice", { name: "Rolling deploy" });
    const agent = a.org.createAgent("alice", c.id, { name: "Dev" });
    const task = a.work.createTask("alice", c.id, { title: "Long", assigneeAgentId: agent.id });
    const run = a.rt.enqueueWake("alice", agent.id, { source: "manual", taskId: task.id });
    await vi.waitFor(() => expect(a.rt.getRun("alice", run.id).status).toBe("running"));
    await a.flushStores();

    const b = await startReplica();
    live = [a, b];
    await b.flushStores();
    expect(a.rt.getRun("alice", run.id).status).toBe("running");
    b.rt.cancelRun("alice", run.id);
    await vi.waitFor(() => expect(b.rt.getRun("alice", run.id).status).toBe("cancelled"), 10_000);
  }, 30_000);

  it("re-reads what it missed while its connection was down", async () => {
    const { a, b } = await pair();
    const inB = new b.PersistentStore<{ v: number }>("gap");
    await inB.load();
    const { rows } = await db.query<{ pid: number }>(
      `SELECT a.pid FROM pg_stat_activity a
        WHERE a.datname = $1 AND a.application_name = 'nexus-api-sync'
          AND NOT EXISTS (SELECT 1 FROM pg_locks l WHERE l.pid = a.pid AND l.locktype = 'advisory')`,
      [DB_NAME],
    );
    expect(rows).toHaveLength(1);
    await db.query("SELECT pg_terminate_backend($1)", [rows[0]!.pid]);
    // Written by nobody who notifies, as a message lost to the gap would be.
    await db.query("INSERT INTO nexus_kv VALUES ('gap', 'x', '{\"v\": 9}')");
    await vi.waitFor(() => expect(inB.get("x")).toEqual({ v: 9 }), 12_000);
    expect([a.sync.isLeader(), b.sync.isLeader()]).toEqual([true, false]);
  }, 30_000);
});
