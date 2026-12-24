// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vite-plus/test";

import { opinionParts, plainVerdict, verdictParts } from "~/lib/opinion";

describe("opinionParts", () => {
  it("splits a member's stream at each debate round and pulls out the final answer", () => {
    const text =
      "Opening view.\n\n――― round 2 (sees other members' answers) ―――\nRevised view.\n\nFINAL: Ship it.";
    expect(opinionParts(text)).toEqual([
      { body: "Opening view." },
      { body: "Revised view.", final: "Ship it." },
    ]);
  });

  it("reads a bold final marker", () => {
    expect(opinionParts("Reasoning.\n**FINAL:** Wait a quarter.")).toEqual([
      { body: "Reasoning.", final: "Wait a quarter." },
    ]);
  });

  it("leaves plain text whole", () => {
    expect(opinionParts("Just an answer.")).toEqual([{ body: "Just an answer." }]);
  });
});

const LINE = "Debate complete (2 rounds): ";

describe("verdictParts", () => {
  it("says how many models agree and keeps the final answer", () => {
    expect(
      verdictParts(`${LINE}2/3 members converged (agree: A, B) — Ship it.\n\n**Answer:** Ship.`),
    ).toEqual({ status: "2 of 3 models agree", body: "**Answer:** Ship." });
    expect(verdictParts(`${LINE}2/2 members converged (agree: A, B) — Ship it.`).status).toBe(
      "All 2 models agree",
    );
  });

  it("names who disagrees, and reads an early stop", () => {
    expect(
      verdictParts(
        "Debate complete (stopped after 1 of 2 rounds): 2/3 members converged (agree: A, B; disagree: C says wait; by word overlap) — Ship.\n\nShip.",
      ),
    ).toEqual({ status: "2 of 3 models agree", disagree: "C says wait", body: "Ship." });
  });

  it("says plainly when the models did not agree", () => {
    expect(
      verdictParts(
        `${LINE}no majority position (A: adopt; B: do not adopt) — the 2 member(s) that answered did not converge.`,
      ),
    ).toEqual({
      status: "The models did not agree",
      disagree: "A: adopt. B: do not adopt",
      body: "",
    });
  });

  it("does not call one model on its own an agreement", () => {
    expect(
      verdictParts(`${LINE}1/2 members converged (agree: A; disagree: B says wait) — Go.`),
    ).toEqual({ status: "The models did not agree", disagree: "B says wait", body: "" });
  });

  it("counts models that failed", () => {
    expect(
      verdictParts(
        `${LINE}2/3 members converged (1 member(s) failed — see member errors) (agree: A, B) — Ship.`,
      ).status,
    ).toBe("2 of 3 models agree. 1 model did not answer");
  });

  it("passes a final answer without an agreement line through", () => {
    expect(verdictParts("**Answer:** Yes.")).toEqual({ body: "**Answer:** Yes." });
  });
});

describe("plainVerdict", () => {
  it("leaves the machine line out of what is copied", () => {
    expect(
      plainVerdict(
        `${LINE}2/3 members converged (agree: A, B; disagree: C says wait) — x\n\nShip.`,
      ),
    ).toBe("Ship.\n\n2 of 3 models agree.\n\nWhere they disagree: C says wait");
  });
});
