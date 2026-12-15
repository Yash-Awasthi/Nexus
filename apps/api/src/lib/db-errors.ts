// SPDX-License-Identifier: Apache-2.0
/** Postgres errors a route answers with a 4xx rather than a 500. */

/**
 * True for a unique-constraint violation (SQLSTATE 23505). Drizzle wraps the driver's error in a
 * "Failed query" error, so the code sits somewhere down the `cause` chain, not on the error caught.
 */
export function isUniqueViolation(err: unknown): boolean {
  for (let e = err, depth = 0; e && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    if ((e as { code?: unknown }).code === "23505") return true;
  }
  return false;
}
