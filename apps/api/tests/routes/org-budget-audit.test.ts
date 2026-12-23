// SPDX-License-Identifier: Apache-2.0
/** The audit log records budget changes that happened, not ones that were refused. */
import Fastify from "fastify";
import { beforeEach, expect, it, vi } from "vite-plus/test";

const emitted = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/audit-emitter.ts", () => ({ emitAuditEvent: emitted }));

const { createCompany } = await import("../../src/lib/org-store.ts");
const { orgGovernanceRoutes } = await import("../../src/routes/org-governance.ts");

beforeEach(() => emitted.mockClear());

it("audits an accepted budget and stays silent on a refused one", async () => {
  const app = Fastify();
  app.addHook("onRequest", async (request) => {
    request.nexusUserId = "u1";
  });
  await app.register(orgGovernanceRoutes);
  const company = createCompany("u1", { name: "Co" });
  const put = (id: string) =>
    app.inject({
      method: "PUT",
      url: `/org/companies/${id}/budgets`,
      payload: { scope: "company", amountUsd: 5 },
    });

  expect((await put("missing")).statusCode).toBeGreaterThanOrEqual(400);
  expect((await app.inject({ method: "DELETE", url: "/org/budgets/missing" })).statusCode).toBe(
    404,
  );
  expect(emitted).not.toHaveBeenCalled();

  expect((await put(company.id)).statusCode).toBe(200);
  expect(emitted).toHaveBeenCalledOnce();
  await app.close();
});
