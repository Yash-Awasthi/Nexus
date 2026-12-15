// SPDX-License-Identifier: Apache-2.0
/** Turns one ingested event into a signal, at most once. */
import { randomUUID } from "node:crypto";

import { db } from "@nexus/db";
import { sql } from "drizzle-orm";

export interface SignalFields {
  signalType: string;
  summary: string;
  priority: "low" | "medium" | "high" | "critical";
  metadata?: Record<string, unknown> | null;
  ownerId?: string | null;
}

/**
 * The queue job and the fallback poller can both see an event as unprocessed. Claiming it and
 * inserting the signal in one statement stays atomic on Neon's HTTP driver, which has no transactions.
 * Returns the new signal's id, or null when someone else already promoted the event.
 */
export async function promoteEvent(eventId: string, fields: SignalFields): Promise<string | null> {
  const metadata = fields.metadata == null ? null : JSON.stringify(fields.metadata);
  const result = await db.execute(sql`
    WITH claimed AS (
      UPDATE ingested_events SET processed_at = now()
      WHERE id = ${eventId} AND processed_at IS NULL
      RETURNING id
    )
    INSERT INTO signals (id, signal_type, source_event_ids, summary, priority, metadata, owner_id)
    SELECT ${randomUUID()}, ${fields.signalType}, ARRAY[claimed.id], ${fields.summary},
      ${fields.priority}, ${metadata}::jsonb, ${fields.ownerId ?? null}
    FROM claimed
    RETURNING id`);
  const rows = (result as unknown as { rows: { id: string }[] }).rows;
  return rows[0]?.id ?? null;
}
