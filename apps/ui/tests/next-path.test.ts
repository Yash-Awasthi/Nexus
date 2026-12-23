// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vite-plus/test";

import { nextPath, withNext } from "../app/lib/next-path";

const read = (next: string) => nextPath(new URLSearchParams({ next }));

describe("the page to open after signing in", () => {
  it("keeps a path on this site, with its query", () => {
    expect(read("/org?c=1&tab=tasks")).toBe("/org?c=1&tab=tasks");
  });

  it("refuses anything that leaves the site", () => {
    for (const bad of ["https://example.com", "//example.com", "/\\example.com", "projects", ""])
      expect(read(bad)).toBeNull();
    expect(nextPath(new URLSearchParams())).toBeNull();
  });

  it("round-trips through the sign-in link, and leaves Home out of it", () => {
    const link = withNext("/login", "/org?c=1&tab=tasks");
    expect(nextPath(new URL(link, "http://x").searchParams)).toBe("/org?c=1&tab=tasks");
    expect(withNext("/register", "/dashboard")).toBe("/register");
    expect(withNext("/login", null)).toBe("/login");
  });
});
