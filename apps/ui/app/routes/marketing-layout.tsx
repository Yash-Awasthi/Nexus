// SPDX-License-Identifier: Apache-2.0
import { Link, Outlet } from "react-router";

import { NexusMark } from "~/components/brand";
import { Button } from "~/components/ui/button";

export default function MarketingLayout() {
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2">
            <NexusMark className="size-7" />
            <span className="font-semibold tracking-tight">Nexus</span>
          </Link>
          <nav
            aria-label="On this page"
            className="hidden items-center gap-5 text-sm text-muted-foreground md:flex"
          >
            <a href="/#example" className="hover:text-foreground">
              Example
            </a>
            <a href="/#how" className="hover:text-foreground">
              How it works
            </a>
            <a href="/#desktop" className="hover:text-foreground">
              Desktop app
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link to="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/register">Create account</Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-6">
          <span>Nexus is open source.</span>
          <nav aria-label="Footer" className="flex gap-5 sm:ml-auto">
            <Link to="/status" className="hover:text-foreground">
              Status
            </Link>
            <Link to="/login" className="hover:text-foreground">
              Sign in
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
