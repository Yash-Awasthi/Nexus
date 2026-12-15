// SPDX-License-Identifier: Apache-2.0
import { isEmbeddedUrl } from "@nexus/db/embedded";

/**
 * Why the worker should not run, or null. The embedded database is single-writer and the API
 * already holds it, so a second process on the same directory would corrupt it.
 */
export function workerSkipReason(env: NodeJS.ProcessEnv): string | null {
  const url = env.DATABASE_URL || "pglite://.nexus/db";
  if (isEmbeddedUrl(url)) {
    return "the embedded database (pglite://) is single-process; the API runs jobs itself. Set DATABASE_URL to a Postgres server to run the worker.";
  }
  return null;
}
