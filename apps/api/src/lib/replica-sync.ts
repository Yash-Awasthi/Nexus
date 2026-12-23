// SPDX-License-Identifier: Apache-2.0
/**
 * What lets several API processes share one Postgres: a message channel between them, and one
 * leader for the work that must happen once.
 *
 * Both live on a single dedicated session, because `LISTEN` and a session advisory lock end with
 * the connection that took them. That is also why a transaction pooler cannot carry it
 * (`DATABASE_URL_DIRECT`). The leader holds the lock for as long as it lives; a lock taken per
 * tick would not do, since two replicas tick at different moments and each would find it free.
 *
 * Until `startReplicaSync` runs (tests, the desktop app, file-backed development) the process is
 * alone: it leads, and `broadcast` goes nowhere.
 */

import { randomUUID } from "node:crypto";

import type { Client as PgClient } from "pg";

import { getPgPool, isEmbeddedUrl } from "./pg-pool.ts";

const CHANNEL = "nexus_api";
const LEADER_LOCK = "nexus-api-leader";
const ELECTION_MS = 5_000;
const MAX_BACKOFF_MS = 30_000;
/** Postgres refuses a NOTIFY payload of 8000 bytes or more. */
const MAX_PAYLOAD_BYTES = 7_900;

const REPLICA_ID = randomUUID();

type Handler = (payload: unknown) => void;
const handlers = new Map<string, Handler>();
const gainedHooks: (() => void)[] = [];
const lostHooks: (() => void)[] = [];
let resync: () => Promise<void> = async () => {};

let started = false;
let leader = false;
/** Leading when the connection dropped; settled by the next election. */
let wasLeader = false;
let client: PgClient | null = null;
let timer: NodeJS.Timeout | null = null;
let backoffMs = 1_000;

/** Whether other processes may be writing the same rows. */
export const isReplicated = (): boolean => started;
/** Whether this process does the once-only work: schedules, org runs, webhook delivery. */
export const isLeader = (): boolean => !started || leader;

/** Run `hook` now if this process leads, and again each time it takes over from another. */
export function onLeading(hook: () => void): void {
  onTakeover(hook);
  if (isLeader()) hook();
}

export function onTakeover(hook: () => void): void {
  gainedHooks.push(hook);
}

/** Another replica took over while this one was cut off. */
export function onLeadershipLost(hook: () => void): void {
  lostHooks.push(hook);
}

/** How to re-read everything that may have changed while this process was not listening. */
export function setResync(fn: () => Promise<void>): void {
  resync = fn;
}

export function onBroadcast(topic: string, handler: Handler): void {
  handlers.set(topic, handler);
}

/** The message as `pg_notify` arguments, for a write that announces itself in the same statement. */
export function notifyArgs(topic: string, payload: unknown): [string, string] | null {
  const message = JSON.stringify({ from: REPLICA_ID, topic, payload });
  return Buffer.byteLength(message) < MAX_PAYLOAD_BYTES ? [CHANNEL, message] : null;
}

/** Tell the other replicas. Best effort: one that is reconnecting misses it and resyncs instead. */
export function broadcast(topic: string, payload: unknown): void {
  const args = started ? notifyArgs(topic, payload) : null;
  if (args) void getPgPool()?.query("SELECT pg_notify($1, $2)", args).catch(warn("notify"));
}

const warn = (what: string) => (err: unknown) =>
  console.warn(`[replica-sync] ${what} failed: ${err instanceof Error ? err.message : err}`);

function runAll(hooks: (() => void)[]): void {
  for (const hook of hooks) {
    try {
      hook();
    } catch (err) {
      warn("leadership hook")(err);
    }
  }
}

/** The endpoint that keeps a session: Neon's `-pooler` host does not. */
export function directUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.DATABASE_URL_DIRECT) return env.DATABASE_URL_DIRECT;
  if (!env.DATABASE_URL) return undefined;
  try {
    const url = new URL(env.DATABASE_URL);
    if (!url.hostname.includes("-pooler")) return env.DATABASE_URL;
    url.hostname = url.hostname.replace("-pooler", "");
    return url.toString();
  } catch {
    return env.DATABASE_URL;
  }
}

function receive(raw: string | undefined): void {
  try {
    const message = JSON.parse(raw ?? "") as { from: string; topic: string; payload: unknown };
    if (message.from !== REPLICA_ID) handlers.get(message.topic)?.(message.payload);
  } catch (err) {
    warn("message")(err);
  }
}

/** Take the lock if it is free. For the leader this is the check that its session still lives. */
async function elect(session: PgClient): Promise<void> {
  if (leader) {
    await session.query("SELECT 1");
    return;
  }
  const { rows } = await session.query<{ locked: boolean }>(
    "SELECT pg_try_advisory_lock(hashtext($1)) AS locked",
    [LEADER_LOCK],
  );
  if (session !== client) return;
  if (!rows[0]?.locked) {
    if (wasLeader) runAll(lostHooks);
    wasLeader = false;
    return;
  }
  if (wasLeader) {
    leader = true;
    return;
  }
  await resync();
  if (session !== client) return;
  leader = wasLeader = true;
  console.info("[replica-sync] this replica leads");
  runAll(gainedHooks);
}

function schedule(ms: number): void {
  if (!started) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void beat(), ms);
  timer.unref();
}

async function beat(): Promise<void> {
  try {
    if (!client) await connect();
    if (client) await elect(client);
    backoffMs = 1_000;
    schedule(ELECTION_MS);
  } catch (err) {
    warn("connection")(err);
    drop(client);
    schedule(backoffMs);
    backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
  }
}

function drop(session: PgClient | null): void {
  if (!session || session !== client) return;
  client = null;
  // Stop leading at once: the lock went with the session, so another replica may hold it already.
  leader = false;
  void session.end().catch(() => {});
}

async function connect(): Promise<void> {
  const { Client } = await import("pg");
  const session = new Client({
    connectionString: directUrl(),
    application_name: "nexus-api-sync",
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
    keepAlive: true,
  });
  const lost = () => {
    if (session !== client) return;
    drop(session);
    schedule(backoffMs);
  };
  session.on("error", lost);
  session.on("end", lost);
  session.on("notification", (msg) => receive(msg.payload));
  try {
    await session.connect();
    await session.query(`LISTEN ${CHANNEL}`);
  } catch (err) {
    void session.end().catch(() => {});
    throw err;
  }
  if (!started) return void session.end().catch(() => {});
  client = session;
  await resync();
}

/**
 * Join the other replicas on this database. A no-op without a server database. Resolves after the
 * first election, so a store loaded next knows whether this process may repair what it finds.
 */
export async function startReplicaSync(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (started || !url || isEmbeddedUrl(url)) return;
  started = true;
  await beat();
}

/** Leave: the lock frees with the session, and another replica leads within one election. */
export async function stopReplicaSync(): Promise<void> {
  started = leader = wasLeader = false;
  if (timer) clearTimeout(timer);
  timer = null;
  const session = client;
  client = null;
  await session?.end().catch(() => {});
}
