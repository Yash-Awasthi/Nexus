// SPDX-License-Identifier: Apache-2.0
/**
 * The navigation offers every page that earns its place and nothing else.
 *
 * These assertions read the real source rather than rendering, because what
 * they pin is structural: removed pages stay removed, every page has a way in,
 * and the sidebar links nothing that is not registered.
 */
import fs from "node:fs";
import path from "node:path";

import { describe, it, expect } from "vite-plus/test";

import { allNavItems, isEntryActive, navGroups } from "../app/lib/nav";

const appDir = path.resolve(__dirname, "../app");
const read = (p: string) => fs.readFileSync(path.join(appDir, p), "utf8");

/** Toy, duplicate or one-off pages. Techniques that matter live inside /chat now. */
const REMOVED = [
  "/god-mode",
  "/gauntlet",
  "/blind-council",
  "/echo-chamber",
  "/council-checkpoints",
  "/member-evolution",
  "/negation",
  "/simulation",
  "/what-if",
  "/honesty",
  "/verifiable",
  "/reasoning",
  "/prompt-filter",
  "/redteam",
  "/drift",
  "/token-conservation",
  "/verbosity",
  "/specialisation",
  "/skill-selection",
  "/cross-memory",
  "/codegen",
  "/craft",
  "/sop",
  "/interrupt-resume",
  "/agents",
  "/ab-compare",
  "/prediction-markets",
  "/rlhf",
  "/phantom",
  "/playground",
  "/conductor",
  "/task-routing",
  "/rss",
  "/evals",
  "/evaluation",
  "/image-gen",
  "/image-transform",
  "/video-transcript",
  "/voice",
  "/extraction",
  "/usage",
  "/billing",
  "/build",
  "/contacts",
  "/fine-tune",
  "/session-graph",
  "/stm",
  "/intel",
  "/repos",
  "/rooms",
  "/scrape",
  "/web-search",
  "/quality",
  "/semantic-cache",
  "/fallback-chains",
  "/language-models",
  "/about",
  "/careers",
  "/contact",
  "/pricing",
  "/llm-leaderboard",
  "/infra-calculator",
  "/product/council",
];

/** Reached from inside another page rather than the sidebar. */
const SUBROUTES = [
  "/chat/:id",
  "/live/:id",
  "/invitations/:token",
  "/connectors/onboarding",
  "/profile",
  "/setup",
  // Linked from the sandbox page and its pairing dialog.
  "/sandbox/connect",
  // The /knowledge tab shell renders these four; the standalone routes are deep links.
  "/knowledge-bases",
  "/knowledge-graph",
  "/memory",
  "/search",
];
const PUBLIC = [
  "/",
  // The catch-all route for a URL that names nothing: it is reached by typing, not by a link.
  "/*",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/status",
];

/**
 * Paths the sidebar links to, read out of the shared nav registry.
 *
 * The registry lives in `lib/nav.ts` because two surfaces read it — the sidebar and the
 * command palette. This test reads it from wherever it is, so a page that gains a link in one
 * surface and not the other still fails here.
 */
function sidebarPaths(): string[] {
  const nav = read("lib/nav.ts");
  // Entries are single-line when short and wrap when they carry keywords, so match the
  // `to:` field rather than an object shape.
  return [...nav.matchAll(/\bto: "([^"]+)",/g)].map((m) => m[1] as string);
}

/** Every path registered in routes.ts, including the index. */
function registeredPaths(): string[] {
  const src = read("routes.ts");
  const routes = [...src.matchAll(/route\(\s*"([^"]*)"/g)].map((m) => `/${m[1] as string}`);
  return ["/", ...routes];
}

describe("sidebar", () => {
  it("leads with the five pages most people need", () => {
    expect(navGroups[0]!.items.map((i) => i.to)).toEqual([
      "/dashboard",
      "/chat",
      "/projects",
      "/knowledge",
      "/org",
    ]);
  });

  it("marks one entry at a time, and the parent of a page that has no entry", () => {
    const active = (path: string) =>
      allNavItems()
        .filter((i) => isEntryActive(i, path))
        .map((i) => i.to);
    expect(active("/knowledge-graph")).toEqual(["/knowledge-graph"]);
    expect(active("/memory")).toEqual(["/knowledge"]);
    expect(active("/chat/abc")).toEqual(["/chat"]);
    for (const item of allNavItems()) expect(active(item.to)).toEqual([item.to]);
  });

  it("links every registered page that has no other way in", () => {
    const linked = new Set([...sidebarPaths(), ...SUBROUTES, ...PUBLIC]);
    expect(registeredPaths().filter((p) => !linked.has(p))).toEqual([]);
  });

  it("links every sidebar entry to a registered route", () => {
    const registered = new Set(registeredPaths());
    expect(sidebarPaths().filter((p) => !registered.has(p))).toEqual([]);
  });
});

describe("removed pages", () => {
  it("are neither registered, linked nor left on disk", () => {
    const registered = new Set(registeredPaths());
    const linked = new Set(sidebarPaths());
    for (const gone of REMOVED) {
      expect(registered.has(gone), gone).toBe(false);
      expect(linked.has(gone), gone).toBe(false);
      const file = `routes/${gone.slice(1).replace(/\//g, ".")}.tsx`;
      expect(fs.existsSync(path.join(appDir, file)), file).toBe(false);
    }
  });
});

describe("discussion", () => {
  it("is registered and drives the discussion endpoint", () => {
    expect(registeredPaths()).toContain("/discussion");
    expect(read("routes/discussion.tsx")).toContain("/api/v1/discussion/stream");
  });

  it("takes its participants from the same models as chat", () => {
    expect(read("routes/discussion.tsx")).toContain("syncCouncilFromServer");
  });
});

describe("removed features", () => {
  it("leave no route, nav link, store or old product name behind", () => {
    const routes = read("routes.ts");
    const nav = read("root.tsx");
    for (const gone of ["autopilot", "blog", "api.auth", "api.deliberate", "api.evaluate"])
      expect(routes.toLowerCase()).not.toContain(gone);
    expect(nav.toLowerCase()).not.toContain("autopilot");
    expect(fs.existsSync(path.join(appDir, "lib/autopilot.ts"))).toBe(false);
    const sources = fs
      .readdirSync(appDir, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(tsx?|css)$/.test(f))
      .map((f) => read(f));
    expect(sources.filter((s) => /autopilot|JUDICA|intelligence-hub/i.test(s))).toEqual([]);
  });
});

describe("internal links", () => {
  it("point only at registered pages", () => {
    const registered = registeredPaths().map(
      (p) => new RegExp(`^${p.replace(/:[a-z]+/gi, "[^/]+")}$`),
    );
    const bad: string[] = [];
    for (const f of fs.readdirSync(appDir, { recursive: true, encoding: "utf8" })) {
      if (!f.endsWith(".tsx")) continue;
      const src = read(f);
      const links = src.matchAll(
        /(?:\b(?:to|href)=\{?["`]|navigate\(["`]|\b(?:to|href|link): ["`])(\/[a-z][a-z0-9/.-]*)/g,
      );
      for (const m of links) {
        const link = (m[1] as string).replace(/\/$/, "/x");
        if (link.startsWith("/api/") || link.includes(".") || registered.some((r) => r.test(link)))
          continue;
        bad.push(`${f}: ${link}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
