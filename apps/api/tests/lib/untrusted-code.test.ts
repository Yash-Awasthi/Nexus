// SPDX-License-Identifier: Apache-2.0
/** Where untrusted code runs: a container when there is one, the locked process otherwise. */
import type { SandboxLanguage } from "@nexus/sandbox";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { runUntrustedCode } from "../../src/lib/untrusted-code.ts";

const IMAGE = process.env.NEXUS_TEST_SANDBOX_IMAGE ?? "";

afterEach(() => vi.unstubAllEnvs());

describe("without a sandbox image", () => {
  it("runs JavaScript locked down and refuses the rest with the reason", async () => {
    vi.stubEnv("NEXUS_SANDBOX_IMAGE", "");
    expect(await runUntrustedCode("javascript", "6 * 7", 5_000)).toMatchObject({
      ok: true,
      stdout: expect.stringContaining("42"),
    });
    const go = await runUntrustedCode("go", "package main", 5_000);
    expect(go.ok).toBe(false);
    expect(go.error).toContain("NEXUS_SANDBOX_IMAGE");
  }, 40_000);
});

const HELLO: Record<SandboxLanguage, string> = {
  javascript: "console.log('hi')",
  typescript: "const s: string = 'hi'; console.log(s)",
  python: "print('hi')",
  bash: "echo hi",
  go: 'package main\nimport "fmt"\nfunc main() { fmt.Println("hi") }',
  rust: 'fn main() { println!("hi"); }',
  ruby: "puts 'hi'",
};

describe.runIf(IMAGE.length > 0)("in the real image", () => {
  it.each(Object.entries(HELLO))(
    "runs %s",
    async (language, code) => {
      vi.stubEnv("NEXUS_SANDBOX_IMAGE", IMAGE);
      const r = await runUntrustedCode(language as SandboxLanguage, code, 30_000);
      expect(r).toMatchObject({ ok: true, stdout: "hi\n" });
    },
    60_000,
  );

  it("has no network", async () => {
    vi.stubEnv("NEXUS_SANDBOX_IMAGE", IMAGE);
    const code = "import urllib.request as u\nu.urlopen('https://example.com', timeout=3)";
    expect((await runUntrustedCode("python", code, 20_000)).ok).toBe(false);
  }, 60_000);
});
