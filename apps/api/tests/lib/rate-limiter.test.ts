// SPDX-License-Identifier: Apache-2.0
import { describe, it, expect, beforeEach, vi } from "vite-plus/test";
import type { FastifyRequest, FastifyReply } from "fastify";
import { MemoryKVStore } from "../../src/lib/kv/index.ts";

// We need to control which KV the rate limiter uses.
// Patch shared-kv before importing the module under test.
const _mockKV = new MemoryKVStore();
const kv = { current: _mockKV };

vi.mock("../../src/lib/shared-kv.ts", () => ({
  getSharedKV: () => kv.current,
}));

// Import AFTER mock is registered
const { makeRateLimitPreHandler, makeUserRateLimitPreHandler, peerIsLoopback } =
  await import("../../src/lib/rate-limiter.ts");

function makeUserRequest(opts: {
  ip?: string;
  auth?: string;
  nexusUserId?: string;
}): FastifyRequest {
  return {
    headers: { authorization: opts.auth },
    socket: { remoteAddress: opts.ip ?? "127.0.0.1" },
    nexusUserId: opts.nexusUserId,
  } as unknown as FastifyRequest;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeRequest(ip?: string, auth?: string): FastifyRequest {
  return {
    headers: { authorization: auth },
    socket: { remoteAddress: ip ?? "127.0.0.1" },
  } as unknown as FastifyRequest;
}

type MockReply = FastifyReply & {
  _code: number;
  _body: unknown;
  _headers: Record<string, string>;
  _sent: boolean;
};

function makeReply(): MockReply {
  const r: MockReply = {
    _code: 200,
    _body: undefined,
    _headers: {},
    _sent: false,
    code(c: number) {
      r._code = c;
      return r as unknown as FastifyReply;
    },
    header(k: string, v: string) {
      r._headers[k] = v;
      return r as unknown as FastifyReply;
    },
    send(b: unknown) {
      r._body = b;
      r._sent = true;
      return r as unknown as FastifyReply;
    },
    sent: false,
  } as unknown as MockReply;
  Object.defineProperty(r, "sent", { get: () => r._sent });
  return r;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("makeRateLimitPreHandler", () => {
  beforeEach(async () => {
    await _mockKV.clear();
  });

  it("passes through under the limit", async () => {
    const handler = makeRateLimitPreHandler({ limit: 3, windowMs: 60_000, keyPrefix: "test" });
    const req = makeRequest("1.2.3.4");
    const reply = makeReply();
    await handler(req, reply);
    expect(reply._sent).toBe(false);
    expect(reply._code).toBe(200); // untouched
  });

  it("sets X-RateLimit-Limit and X-RateLimit-Remaining headers", async () => {
    const handler = makeRateLimitPreHandler({ limit: 5, windowMs: 60_000, keyPrefix: "hdr" });
    const req = makeRequest("1.2.3.5");
    const reply = makeReply();
    await handler(req, reply);
    expect(reply._headers["X-RateLimit-Limit"]).toBe(5);
    expect(reply._headers["X-RateLimit-Remaining"]).toBe(4);
  });

  it("remaining decrements with each call", async () => {
    const handler = makeRateLimitPreHandler({ limit: 3, windowMs: 60_000, keyPrefix: "dec" });
    for (let i = 3; i >= 1; i--) {
      const req = makeRequest("10.0.0.1");
      const reply = makeReply();
      await handler(req, reply);
      expect(reply._headers["X-RateLimit-Remaining"]).toBe(i - 1);
    }
  });

  it("returns 429 when limit exceeded", async () => {
    const handler = makeRateLimitPreHandler({ limit: 2, windowMs: 60_000, keyPrefix: "lim" });
    const ip = "9.9.9.9";
    // Use up the limit
    for (let i = 0; i < 2; i++) {
      await handler(makeRequest(ip), makeReply());
    }
    const req = makeRequest(ip);
    const reply = makeReply();
    await handler(req, reply);
    expect(reply._code).toBe(429);
    expect(reply._sent).toBe(true);
    expect(reply._headers["Retry-After"]).toBeDefined();
  });

  it("different IPs have independent counters", async () => {
    const handler = makeRateLimitPreHandler({ limit: 1, windowMs: 60_000, keyPrefix: "iso" });
    // Exhaust limit for ip A
    await handler(makeRequest("11.0.0.1"), makeReply());
    // ip B should still pass
    const replyB = makeReply();
    await handler(makeRequest("11.0.0.2"), replyB);
    expect(replyB._sent).toBe(false);
  });

  it("keyBy override uses custom key", async () => {
    const handler = makeRateLimitPreHandler({
      limit: 1,
      windowMs: 60_000,
      keyPrefix: "kb",
      keyBy: () => "shared-key",
    });
    // First request passes
    await handler(makeRequest("1.1.1.1"), makeReply());
    // Second request (different IP but same keyBy) should 429
    const r2 = makeReply();
    await handler(makeRequest("2.2.2.2"), r2);
    expect(r2._code).toBe(429);
  });

  it("keeps limiting in this process when the shared store is down", async () => {
    const broken = new MemoryKVStore();
    broken.incr = async () => {
      throw new Error("KV down");
    };
    kv.current = broken;
    try {
      const handler = makeRateLimitPreHandler({ limit: 1, windowMs: 60_000, keyPrefix: "broken" });
      const first = makeReply();
      await handler(makeRequest("5.5.5.5"), first);
      expect(first._code).toBe(200);
      const second = makeReply();
      await handler(makeRequest("5.5.5.5"), second);
      expect(second._code).toBe(429);
    } finally {
      kv.current = _mockKV;
    }
  });
});

describe("makeUserRateLimitPreHandler — per-identity keying", () => {
  beforeEach(async () => {
    await _mockKV.clear();
  });

  it("buckets by nexusUserId across different IPs", async () => {
    const h = makeUserRateLimitPreHandler({ limit: 1, windowMs: 60_000, keyPrefix: "u" });
    await h(makeUserRequest({ ip: "1.1.1.1", nexusUserId: "alice" }), makeReply());
    const r = makeReply();
    await h(makeUserRequest({ ip: "2.2.2.2", nexusUserId: "alice" }), r); // same user, new IP
    expect(r._code).toBe(429);
    expect(r._headers["X-RateLimit-User"]).toBe("alice");
  });

  it("buckets by API key when no nexusUserId (BYOK behind shared IP)", async () => {
    const h = makeUserRateLimitPreHandler({ limit: 1, windowMs: 60_000, keyPrefix: "k" });
    const auth = "Bearer sk-secret-123";
    await h(makeUserRequest({ ip: "10.0.0.9", auth }), makeReply());
    const r = makeReply();
    await h(makeUserRequest({ ip: "10.0.0.9", auth }), r); // same key
    expect(r._code).toBe(429);
    expect(r._headers["X-RateLimit-User"]).toBe("key");
  });

  it("keeps different API keys on the same IP independent", async () => {
    const h = makeUserRateLimitPreHandler({ limit: 1, windowMs: 60_000, keyPrefix: "k2" });
    await h(makeUserRequest({ ip: "10.0.0.9", auth: "Bearer key-A" }), makeReply());
    const r = makeReply();
    await h(makeUserRequest({ ip: "10.0.0.9", auth: "Bearer key-B" }), r); // different key
    expect(r._sent).toBe(false); // independent bucket
  });

  it("never puts the raw token in the bucket header", async () => {
    const h = makeUserRateLimitPreHandler({ limit: 5, windowMs: 60_000, keyPrefix: "k3" });
    const r = makeReply();
    await h(makeUserRequest({ auth: "Bearer sk-super-secret" }), r);
    expect(r._headers["X-RateLimit-User"]).toBe("key");
    expect(JSON.stringify(r._headers)).not.toContain("sk-super-secret");
  });

  it("falls back to IP when neither user nor key is present", async () => {
    const h = makeUserRateLimitPreHandler({ limit: 1, windowMs: 60_000, keyPrefix: "ipf" });
    await h(makeUserRequest({ ip: "3.3.3.3" }), makeReply());
    const r = makeReply();
    await h(makeUserRequest({ ip: "3.3.3.3" }), r);
    expect(r._code).toBe(429);
    expect(r._headers["X-RateLimit-User"]).toBe("ip");
  });

  it("counts a request once when layered over the IP limiter of the same group", async () => {
    const ip = makeRateLimitPreHandler({ limit: 2, windowMs: 60_000, keyPrefix: "layer" });
    const user = makeUserRateLimitPreHandler({ limit: 2, windowMs: 60_000, keyPrefix: "layer" });
    for (let i = 0; i < 2; i++) {
      const r = makeReply();
      await ip(makeUserRequest({ ip: "4.4.4.4" }), r);
      await user(makeUserRequest({ ip: "4.4.4.4" }), r);
      expect(r._sent).toBe(false);
    }
  });

  it("ignores a client-sent X-Forwarded-For", async () => {
    const h = makeRateLimitPreHandler({ limit: 1, windowMs: 60_000, keyPrefix: "xff" });
    const req = (spoof: string) =>
      ({
        headers: { "x-forwarded-for": spoof },
        socket: { remoteAddress: "5.5.5.5" },
      }) as unknown as FastifyRequest;
    await h(req("1.1.1.1"), makeReply());
    const r = makeReply();
    await h(req("2.2.2.2"), r);
    expect(r._code).toBe(429);
  });
});

describe("the desktop app on loopback", () => {
  beforeEach(async () => {
    await _mockKV.clear();
  });

  it("is never limited, while any other caller still is", async () => {
    process.env.NEXUS_DESKTOP = "1";
    try {
      const handler = makeRateLimitPreHandler({ limit: 1, windowMs: 60_000, keyPrefix: "desk" });
      const local = { ...makeRequest("127.0.0.1"), ip: "127.0.0.1" } as FastifyRequest;
      for (let i = 0; i < 3; i++) {
        const reply = makeReply();
        await handler(local, reply);
        expect(reply._code).toBe(200);
      }
      const remote = { ...makeRequest("10.0.0.9"), ip: "10.0.0.9" } as FastifyRequest;
      await handler(remote, makeReply());
      const second = makeReply();
      await handler(remote, second);
      expect(second._code).toBe(429);
    } finally {
      delete process.env.NEXUS_DESKTOP;
    }
  });
});

describe("peerIsLoopback", () => {
  const req = (remoteAddress: string, headers: Record<string, string> = {}) =>
    ({ socket: { remoteAddress }, headers, raw: { socket: { remoteAddress } } }) as never;

  it("trusts a direct local connection", () => {
    expect(peerIsLoopback(req("127.0.0.1"))).toBe(true);
    expect(peerIsLoopback(req("::ffff:127.0.0.1"))).toBe(true);
  });

  it("refuses a remote caller relayed by a proxy on the same machine", () => {
    // Render's sleep proxy runs beside the app, so every remote request arrives from 127.0.0.1.
    expect(peerIsLoopback(req("127.0.0.1", { "x-forwarded-for": "182.77.87.183" }))).toBe(false);
  });
});
