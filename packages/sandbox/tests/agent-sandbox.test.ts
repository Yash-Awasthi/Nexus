// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vite-plus/test";

import { agentSandbox, buildDockerArgs, hostExecutionAllowed } from "../src/index.ts";

describe("hostExecutionAllowed", () => {
  it("is refused only in production, and never in the desktop app", () => {
    expect(hostExecutionAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(hostExecutionAllowed({ NODE_ENV: "production", ALLOW_UNSANDBOXED_EXEC: "1" })).toBe(
      false,
    );
    expect(hostExecutionAllowed({ NODE_ENV: "production", ALLOW_UNSANDBOXED_EXEC: "true" })).toBe(
      true,
    );
    expect(hostExecutionAllowed({ NODE_ENV: "production", NEXUS_DESKTOP: "1" })).toBe(true);
    expect(hostExecutionAllowed({})).toBe(true);
  });
});

describe("agentSandbox", () => {
  it("is null without an image, and mounts just the workspace with one", () => {
    expect(agentSandbox("/ws", {})).toBeNull();
    const args = buildDockerArgs(agentSandbox("/ws", { NEXUS_SANDBOX_IMAGE: "img" })!);
    expect(args.filter((a) => a === "-v")).toHaveLength(1);
    expect(args).toContain("/ws:/workspace:rw");
    expect(args).toContain("--network=none");
    expect(args).toContain("--read-only");
  });

  it("names a passed variable and writes a fixed one", () => {
    const args = buildDockerArgs({ env: { TOKEN: true, HOME: "/workspace" }, network: "bridge" });
    expect(args).toContain("--env=TOKEN");
    expect(args).toContain("--env=HOME=/workspace");
    expect(args).toContain("--network=bridge");
  });
});
