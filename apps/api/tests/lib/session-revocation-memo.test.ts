// SPDX-License-Identifier: Apache-2.0
/** The revocation memo is read on every authenticated request, so it has to forget. */
import { describe, expect, it } from "vite-plus/test";

const { _memoSizeForTests, isRevoked, revokeSession } =
  await import("../../src/lib/session-revocation.ts");

describe("revocation memo", () => {
  it("stays bounded across many distinct sessions", async () => {
    for (let i = 0; i < 12_000; i++) await isRevoked({ sid: `session-${i}`, iat: 1 });
    expect(_memoSizeForTests()).toBeLessThanOrEqual(10_000);
  });

  it("still answers for a session revoked after the memo filled up", async () => {
    await revokeSession("late-session");
    expect(await isRevoked({ sid: "late-session", iat: 1 })).toBe(true);
    expect(await isRevoked({ sid: "other-session", iat: 1 })).toBe(false);
  });
});
