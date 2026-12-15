// SPDX-License-Identifier: Apache-2.0
import { spawnSync } from "node:child_process";

import { describe, expect, it } from "vite-plus/test";

import { shellInvocation } from "../../src/lib/shell.ts";

describe("shellInvocation", () => {
  it("hands cmd.exe the command verbatim, wrapped once for /s", () => {
    const si = shellInvocation('"node" -e "console.log(1)"', "win32");
    expect(si.args).toEqual(["/d", "/s", "/c", '""node" -e "console.log(1)""']);
    expect(si.verbatim).toBe(true);
  });

  it("uses /bin/sh for a Linux sandbox whatever the host is", () => {
    expect(shellInvocation("ls -la", "linux")).toEqual({
      file: "/bin/sh",
      args: ["-c", "ls -la"],
      verbatim: false,
    });
  });

  it("runs a command with quotes and shell metacharacters exactly", () => {
    const si = shellInvocation(
      `"${process.execPath}" -e "console.log([1,2].map((x)=>x*2).join('|'))"`,
    );
    const out = spawnSync(si.file, si.args, {
      encoding: "utf8",
      windowsVerbatimArguments: si.verbatim,
    });
    expect(out.stdout.trim()).toBe("2|4");
  });
});
