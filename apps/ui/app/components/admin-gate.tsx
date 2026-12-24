// SPDX-License-Identifier: Apache-2.0
import { Lock } from "lucide-react";
import { Link, useLocation } from "react-router";

import { EmptyState, Page, PageHeader } from "~/components/page";
import { Button } from "~/components/ui/button";
import { useAuth } from "~/context/AuthContext";
import { isEntryActive, navGroups } from "~/lib/nav";
import { isAdminRole } from "~/lib/roles";

const ADMIN_PAGES = navGroups.filter((g) => g.admin).flatMap((g) => g.items.filter((p) => !p.open));

/** Shows an admin page to admins, and tells anyone else plainly why it is empty. */
export function AdminGate({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const { pathname } = useLocation();
  const page = ADMIN_PAGES.find((p) => isEntryActive(p, pathname));
  if (!page || isAdminRole(user?.role)) return children;
  if (isLoading || !user) return null;
  return (
    <Page>
      <PageHeader title={page.label} />
      <EmptyState
        icon={Lock}
        title="Only admins can see this page"
        description="Ask an admin of this server if you need something changed here."
        action={
          <Button asChild size="sm">
            <Link to="/dashboard">Go home</Link>
          </Button>
        }
      />
    </Page>
  );
}
