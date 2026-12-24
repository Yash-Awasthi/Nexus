// SPDX-License-Identifier: Apache-2.0
/** Admin pages used to show their controls to everyone and fail one request at a time. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { AdminGate } from "../../app/components/admin-gate";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let auth: { user: { role?: string } | null; isLoading: boolean };
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => auth }));

let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function open(path: string, role?: string) {
  auth = { user: { role }, isLoading: false };
  const container = document.createElement("div");
  root = createRoot(container);
  act(() =>
    root!.render(
      <MemoryRouter initialEntries={[path]}>
        <AdminGate>
          <button>Change a setting</button>
        </AdminGate>
      </MemoryRouter>,
    ),
  );
  return container.textContent;
}

describe("AdminGate", () => {
  it("explains an admin page to a normal user instead of showing its controls", () => {
    for (const path of ["/admin/users", "/admin/audit", "/moderation"]) {
      const text = open(path, "member");
      expect(text).toContain("Only admins can see this page");
      expect(text).not.toContain("Change a setting");
    }
  });

  it("opens admin pages for admins and owners, and every other page for anyone", () => {
    expect(open("/admin/users", "admin")).toBe("Change a setting");
    expect(open("/admin/users", "owner")).toBe("Change a setting");
    expect(open("/costs", "member")).toBe("Change a setting");
    // Listed under Admin, but the server answers any signed-in user.
    expect(open("/gateway", "member")).toBe("Change a setting");
  });
});
