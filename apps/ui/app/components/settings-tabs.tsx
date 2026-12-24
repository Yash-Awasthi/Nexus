// SPDX-License-Identifier: Apache-2.0
import { NavLink, useLocation } from "react-router";

import { navGroups } from "~/lib/nav";
import { cn } from "~/lib/utils";

export const SETTINGS_PAGES = navGroups.find((g) => g.label === "Settings")!.items;

/** One row of tabs over the four settings pages; nothing anywhere else. */
export function SettingsTabs() {
  const { pathname } = useLocation();
  if (!SETTINGS_PAGES.some((p) => p.to === pathname)) return null;
  return (
    <nav aria-label="Settings" className="mx-auto w-full max-w-3xl px-4 pt-4 sm:px-6">
      <ul className="no-scrollbar flex gap-5 overflow-x-auto border-b">
        {SETTINGS_PAGES.map((page) => (
          <li key={page.to} className="shrink-0">
            <NavLink
              to={page.to}
              className={({ isActive }) =>
                cn(
                  "block border-b-2 border-transparent px-0.5 py-2.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  isActive && "border-primary text-foreground",
                )
              }
            >
              {page.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
