// SPDX-License-Identifier: Apache-2.0
import { EventEmitter } from "node:events";

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { clients, added } = vi.hoisted(() => ({
  clients: [] as FakeClient[],
  added: [] as { name: string; data: unknown; opts: { jobId?: string } }[],
}));

class FakeClient extends EventEmitter {
  ended = false;
  connect = async (): Promise<void> => {};
  query = async (): Promise<void> => {};
  end = async (): Promise<void> => {
    this.ended = true;
  };
  constructor() {
    super();
    clients.push(this);
  }
}

vi.mock("pg", () => ({ default: { Client: FakeClient }, Client: FakeClient }));
vi.mock("bullmq", () => ({
  Queue: class {
    add = async (name: string, data: unknown, opts: { jobId?: string }) => {
      added.push({ name, data, opts });
    };
    close = async (): Promise<void> => {};
  },
}));

const { SignalNotifyListener } = await import("../../src/workers/signal-notify-listener.ts");

beforeEach(() => {
  clients.length = 0;
  added.length = 0;
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("SignalNotifyListener", () => {
  it("reconnects once when pg reports one drop as both error and end", async () => {
    const listener = new SignalNotifyListener({ host: "x", port: 1 });
    await listener.start();
    expect(clients).toHaveLength(1);

    clients[0]!.emit("error", new Error("connection reset"));
    clients[0]!.emit("end");
    expect(clients[0]!.ended).toBe(true);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(clients).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(clients).toHaveLength(2);
    await listener.stop();
  });

  it("does not reconnect after stop", async () => {
    const listener = new SignalNotifyListener({ host: "x", port: 1 });
    await listener.start();
    clients[0]!.emit("end");
    await listener.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(clients).toHaveLength(1);
  });

  it("enqueues one job id per signal, so replicas and redeliveries collapse", async () => {
    const listener = new SignalNotifyListener({ host: "x", port: 1 });
    await listener.start();
    const payload = JSON.stringify({
      id: "sig-1",
      signal_type: "risk",
      summary: "Supplier outage",
      priority: "critical",
      created_at: new Date().toISOString(),
    });
    clients[0]!.emit("notification", { channel: "nexus_signals", payload });
    clients[0]!.emit("notification", { channel: "nexus_signals", payload });
    await vi.advanceTimersByTimeAsync(0);
    expect(added.map((a) => a.opts.jobId)).toEqual(["council-sig-1", "council-sig-1"]);
    await listener.stop();
  });
});
