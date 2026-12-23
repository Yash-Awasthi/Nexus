// SPDX-License-Identifier: Apache-2.0
/** The queue job and the fallback poller race for the same event; it must become exactly one signal, owned. */
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, beforeEach, expect, it } from "vite-plus/test";

const DB = "pglite://:memory:promote-event";
process.env.DATABASE_URL = DB;

const { getEmbeddedDb, closeEmbeddedDb } = await import("@nexus/db/embedded");
const { promoteEvent } = await import("../../src/lib/promote-event.ts");
const { handleIngestJob } = await import("../../src/handlers/ingest-handler.ts");
const { DrizzleEventSource, DrizzleSignalSink } =
  await import("../../src/workers/drizzle-adapters.ts");
const { SignalProcessor } = await import("../../src/lib/pipeline-signal/index.ts");

const pg = () => getEmbeddedDb(DB);

beforeAll(async () => {
  const dir = fileURLToPath(new URL("../../../../packages/db/migrations/", import.meta.url));
  const names = (await readdir(dir, { withFileTypes: true }))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  for (const name of names) await pg().exec(await readFile(`${dir}${name}/migration.sql`, "utf8"));
}, 120_000);
afterAll(() => closeEmbeddedDb(DB));
beforeEach(async () => {
  await pg().exec("DELETE FROM signals; DELETE FROM ingested_events;");
});

async function ingest(ownerId: string | null): Promise<string> {
  const { rows } = await pg().query(
    `INSERT INTO ingested_events (source, event_type, payload, owner_id)
     VALUES ('github', 'pr.opened', '{"n":1}', $1) RETURNING id`,
    [ownerId],
  );
  return (rows[0] as { id: string }).id;
}

async function signalRows() {
  const { rows } = await pg().query("SELECT owner_id, source_event_ids FROM signals");
  return rows as { owner_id: string | null; source_event_ids: string[] }[];
}

it("promotes an event once, however many callers race for it", async () => {
  const eventId = await ingest("user-1");
  const fields = { signalType: "t", summary: "s", priority: "low" as const, ownerId: "user-1" };
  const ids = await Promise.all([1, 2, 3].map(() => promoteEvent(eventId, fields)));

  expect(ids.filter(Boolean)).toHaveLength(1);
  expect(await signalRows()).toEqual([{ owner_id: "user-1", source_event_ids: [eventId] }]);
  expect(await promoteEvent(eventId, fields)).toBeNull();
});

it("the poller keeps the event's owner and skips what the queue job already promoted", async () => {
  const viaQueue = await ingest("user-1");
  const viaPoller = await ingest("user-2");
  await handleIngestJob({
    eventId: viaQueue,
    source: "github",
    eventType: "pr.opened",
    payload: {},
    ownerId: "user-1",
  });
  const processor = new SignalProcessor({
    eventSource: new DrizzleEventSource(),
    signalSink: new DrizzleSignalSink(),
  });

  const result = await processor.processOnce();

  expect(result).toMatchObject({ processed: 1, errors: 0 });
  const owners = (await signalRows()).map((r) => r.owner_id).sort();
  expect(owners).toEqual(["user-1", "user-2"]);
  expect(result.signals[0]?.sourceEventIds).toEqual([viaPoller]);
});

it("a retried queue job does not make a second signal", async () => {
  const eventId = await ingest(null);
  const job = { eventId, source: "github", eventType: "pr.opened", payload: {} };
  expect(await handleIngestJob(job)).toMatchObject({ signalId: expect.any(String) });
  expect(await handleIngestJob(job)).toEqual({ skipped: "already-processed", eventId });
  expect(await signalRows()).toHaveLength(1);
});
