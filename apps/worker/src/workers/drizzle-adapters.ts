// SPDX-License-Identifier: Apache-2.0
/**
 * Drizzle-backed adapters for the SignalProcessor pipeline.
 *
 * DrizzleEventSource  — reads unprocessed rows from `ingested_events`
 * DrizzleSignalSink   — inserts rows into `signals`
 *
 * Both implement the interfaces defined in lib/pipeline-signal so that
 * SignalProcessor can run without knowing anything about the DB layer.
 */

import { randomUUID } from "node:crypto";

import { db } from "@nexus/db";
import { ingestedEvents, signals } from "@nexus/db/schema";
import { asc, eq, isNull } from "drizzle-orm";

import type {
  IEventSource,
  ISignalSink,
  RawEvent,
  CreatedSignal,
} from "../lib/pipeline-signal/index.ts";
import { promoteEvent } from "../lib/promote-event.ts";

// ── DrizzleEventSource ────────────────────────────────────────────────────────

export class DrizzleEventSource implements IEventSource {
  async getUnprocessed(limit: number): Promise<RawEvent[]> {
    const rows = await db
      .select()
      .from(ingestedEvents)
      .where(isNull(ingestedEvents.processedAt))
      .orderBy(asc(ingestedEvents.createdAt))
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      eventType: row.eventType,
      payload: row.payload as Record<string, unknown>,
      ...(row.metadata != null ? { metadata: row.metadata as Record<string, unknown> } : {}),
      ownerId: row.ownerId ?? null,
      createdAt: row.createdAt,
    }));
  }

  async markProcessed(eventId: string): Promise<void> {
    await db
      .update(ingestedEvents)
      .set({ processedAt: new Date() })
      .where(eq(ingestedEvents.id, eventId));
  }
}

// ── DrizzleSignalSink ─────────────────────────────────────────────────────────

export class DrizzleSignalSink implements ISignalSink {
  async create(signal: Omit<CreatedSignal, "id" | "createdAt">): Promise<CreatedSignal | null> {
    const createdAt = new Date();
    const [eventId, ...rest] = signal.sourceEventIds;
    if (eventId !== undefined) {
      if (rest.length > 0) throw new Error("a polled signal comes from exactly one event");
      const id = await promoteEvent(eventId, signal);
      return id ? { ...signal, id, createdAt } : null;
    }

    const id = randomUUID();
    await db.insert(signals).values({
      id,
      signalType: signal.signalType,
      sourceEventIds: [],
      summary: signal.summary,
      priority: signal.priority,
      metadata: signal.metadata ?? null,
      ownerId: signal.ownerId ?? null,
    });
    return { ...signal, id, createdAt };
  }
}
