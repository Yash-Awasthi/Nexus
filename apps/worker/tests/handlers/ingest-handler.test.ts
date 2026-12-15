// SPDX-License-Identifier: Apache-2.0
import { describe, it, expect, vi, beforeEach } from "vite-plus/test";

// vi.mock() is hoisted to the top of the file by Vitest's transform, so any
// variables it references must also be hoisted via vi.hoisted() — otherwise
// they sit in the temporal dead zone when the factory executes.
const { mockPromote } = vi.hoisted(() => ({ mockPromote: vi.fn() }));

vi.mock("../../src/lib/promote-event.ts", () => ({ promoteEvent: mockPromote }));

import { handleIngestJob, type IngestJobPayload } from "../../src/handlers/ingest-handler.ts";

describe("handleIngestJob — classifyEvent routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: insert returns a signal row
    mockPromote.mockResolvedValue("sig-001");
  });

  function makePayload(source: string, eventType: string): IngestJobPayload {
    return { eventId: "evt-1", source, eventType, payload: { foo: "bar" } };
  }

  it("classifies security events as critical", async () => {
    const result = (await handleIngestJob(makePayload("github", "security_alert"))) as {
      signalType: string;
      priority: string;
    };
    expect(result.priority).toBe("critical");
    expect(result.signalType).toMatch(/security-alert/);
  });

  it("classifies breach events as critical", async () => {
    const result = (await handleIngestJob(makePayload("siem", "data_breach"))) as {
      priority: string;
    };
    expect(result.priority).toBe("critical");
  });

  it("classifies deploy events as high", async () => {
    const result = (await handleIngestJob(makePayload("ci", "deploy_success"))) as {
      signalType: string;
      priority: string;
    };
    expect(result.priority).toBe("high");
    expect(result.signalType).toMatch(/deployment/);
  });

  it("classifies release events as high", async () => {
    const result = (await handleIngestJob(makePayload("github", "release_published"))) as {
      priority: string;
    };
    expect(result.priority).toBe("high");
  });

  it("classifies PR events as medium", async () => {
    const result = (await handleIngestJob(makePayload("github", "pull_request_opened"))) as {
      signalType: string;
      priority: string;
    };
    expect(result.priority).toBe("medium");
    expect(result.signalType).toMatch(/pr-event/);
  });

  it("classifies email events as medium", async () => {
    const result = (await handleIngestJob(makePayload("gmail", "email_received"))) as {
      priority: string;
    };
    expect(result.priority).toBe("medium");
  });

  it("classifies financial events as high", async () => {
    const result = (await handleIngestJob(makePayload("bloomberg", "market_update"))) as {
      priority: string;
    };
    expect(result.priority).toBe("high");
  });

  it("falls back to low priority for unknown event types", async () => {
    const result = (await handleIngestJob(makePayload("custom", "some_unknown_event"))) as {
      signalType: string;
      priority: string;
    };
    expect(result.priority).toBe("low");
    expect(result.signalType).toBe("custom.some_unknown_event");
  });

  it("returns the promoted signal's id and passes the owner through", async () => {
    const result = (await handleIngestJob({ ...makePayload("gh", "push"), ownerId: "u1" })) as {
      signalId: string;
    };
    expect(result.signalId).toBe("sig-001");
    expect(mockPromote).toHaveBeenCalledWith("evt-1", expect.objectContaining({ ownerId: "u1" }));
  });

  it("reports a skip when the event was already promoted", async () => {
    mockPromote.mockResolvedValue(null);
    expect(await handleIngestJob(makePayload("gh", "push"))).toEqual({
      skipped: "already-processed",
      eventId: "evt-1",
    });
  });
});
