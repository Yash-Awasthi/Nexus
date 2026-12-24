// SPDX-License-Identifier: Apache-2.0
// design-tokens-allow-file: theme-color — the <meta> value is read by the browser chrome before any CSS loads

import {
  ChevronDown,
  ChevronsUpDown,
  LogOut,
  Moon,
  Plus,
  Settings,
  Sun,
  UserCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  NavLink,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useNavigate,
} from "react-router";

import type { Route } from "./+types/root";

import { NotificationBell } from "~/components/NotificationBell";
import { AdminGate } from "~/components/admin-gate";
import { NexusMark } from "~/components/brand";
import { CommandPalette } from "~/components/command-palette";
import { MobileNav } from "~/components/mobile-nav";
import { SETTINGS_PAGES, SettingsTabs } from "~/components/settings-tabs";
import { OfflineBar, ServerTroubleBar } from "~/components/states";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarHeader,
  SidebarTrigger,
  useSidebar,
} from "~/components/ui/sidebar";
import { TooltipProvider } from "~/components/ui/tooltip";
import { AuthProvider, bootstrapSession, useAuth } from "~/context/AuthContext";
import { NotificationsProvider } from "~/context/NotificationsContext";
import { ThemeProvider, useTheme } from "~/context/ThemeContext";
import { hostCan } from "~/lib/host";
import { installAuthFetch } from "~/lib/install-auth-fetch";
import { useLocalPlane } from "~/lib/local-plane";
import { isEntryActive, navGroups, type NavEntry } from "~/lib/nav";
import { withNext } from "~/lib/next-path";
import { isAdminRole } from "~/lib/roles";
import "./app.css";

// Attach the session's token to same-origin /api/* calls made via raw fetch
// (runs once, client-only), and settle that session before any page renders.
// Without this, auth-gated bridge routes 401 and pages render empty.
installAuthFetch();
bootstrapSession();

const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/status",
]);

function isPublicPath(pathname: string) {
  // A watch link carries its own key, so a viewer needs no account.
  return (
    PUBLIC_PATHS.has(pathname) || pathname.startsWith("/api/") || pathname.startsWith("/live/")
  );
}

/** Full-screen pages drawn without the app shell. */
const isBarePath = (pathname: string) => isPublicPath(pathname) || pathname === "/setup";

export const links: Route.LinksFunction = () => [
  { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        {/* Phase 3.15 — PWA manifest */}
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#125fb3" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Nexus" />
        <Meta />
        <Links />
        <script
          dangerouslySetInnerHTML={{
            __html: `
          (function() {
            try {
              var saved = localStorage.getItem('nexus_theme');
              var dark = saved && saved !== 'system'
                ? saved === 'dark' || saved === 'default-dark'
                : window.matchMedia('(prefers-color-scheme: dark)').matches;
              document.documentElement.classList.toggle('dark', dark);
              document.documentElement.dataset.accent = localStorage.getItem('nexus_accent') || 'blue';
            } catch(e) {}
          })();
        `,
          }}
        />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

function NavItem({ item }: { item: NavEntry }) {
  const location = useLocation();
  const isActive = isEntryActive(item, location.pathname);
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
        <NavLink to={item.to} onClick={() => isMobile && setOpenMobile(false)}>
          <item.icon />
          <span>{item.label}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const displayName = user?.username ?? user?.email?.split("@")[0] ?? "Guest";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
            {displayName.slice(0, 1).toUpperCase()}
          </div>
          <div className="grid min-w-0 flex-1 text-left leading-tight">
            <span className="truncate text-sm font-medium">{displayName}</span>
            {user?.email && (
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            )}
          </div>
          <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
      >
        <DropdownMenuItem asChild>
          <NavLink to="/profile">
            <UserCircle /> Profile
          </NavLink>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={toggleTheme}>
          {theme === "dark" ? <Sun /> : <Moon />}
          {theme === "dark" ? "Light theme" : "Dark theme"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AppSidebar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = isAdminRole(user?.role);
  // Terminals spawn host processes, so the API serves them only to a local
  // install. Hide the page on a hosted site instead of linking to a 403.
  const localPlane = useLocalPlane() === true;
  const shows = (item: NavEntry) => (item.requires === "terminal" ? localPlane : true);
  const { pathname } = useLocation();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const group = (label: string) => navGroups.find((g) => g.label === label)!.items.filter(shows);
  const extra = [...group("More"), ...(isAdmin ? group("Admin") : [])];
  // More opens by itself on a page it holds, so the menu always shows where you are.
  const [open, setOpen] = useState(false);
  const inside = extra.some((item) => isEntryActive(item, pathname));
  useEffect(() => {
    if (inside) setOpen(true);
  }, [inside]);
  // The narrow icon rail has no room for a heading to click, so it lists everything.
  const showMore = open || (state === "collapsed" && !isMobile);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3 px-3 pt-4">
        <div className="flex items-center justify-between">
          <NavLink to="/dashboard" className="flex items-center gap-2.5">
            <NexusMark className="size-7 shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
              Nexus
            </span>
          </NavLink>
          <NotificationBell />
        </div>
        <Button
          className="w-full justify-start group-data-[collapsible=icon]:hidden"
          onClick={() => {
            setOpenMobile(false);
            navigate("/chat");
          }}
        >
          <Plus /> New question
        </Button>
      </SidebarHeader>
      <SidebarContent className="gap-0 pb-2">
        <SidebarGroup className="py-1.5">
          <SidebarGroupContent>
            <SidebarMenu>
              {group("Main").map((item) => (
                <NavItem key={item.to} item={item} />
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton
                  aria-expanded={open}
                  aria-controls="more-pages"
                  className="group-data-[collapsible=icon]:hidden"
                  onClick={() => setOpen((was) => !was)}
                >
                  <ChevronDown className={open ? "" : "-rotate-90"} />
                  <span>More</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {showMore && (
          <div id="more-pages">
            {(isAdmin ? (["More", "Admin"] as const) : (["More"] as const)).map((label) => (
              <SidebarGroup key={label} className="pt-0 pb-1.5">
                {label === "Admin" && <SidebarGroupLabel>Admin</SidebarGroupLabel>}
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group(label).map((item) => (
                      <NavItem key={item.to} item={item} />
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </div>
        )}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <NavItem
            item={{
              to: "/settings",
              icon: Settings,
              label: "Settings",
              covers: SETTINGS_PAGES.map((p) => p.to),
            }}
          />
          <SidebarMenuItem>
            <UserMenu />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  // Register PWA service worker — production only. The SW caches Vite's
  // content-hashed dep chunks under immutable keys; in dev a re-optimization
  // invalidates those URLs server-side while the SW keeps serving the old
  // copies, stranding pages on two React copies (recurring cold-load crash).
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const isDev =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1" ||
      import.meta.env.DEV;
    if (isDev) {
      // Unregister any SW a previous dev session installed and clear its caches.
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined);
      void caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => undefined);
      return;
    }
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* non-fatal */
    });
  }, []);

  // A host that owns the session has no marketing landing page to show.
  useEffect(() => {
    if (location.pathname === "/" && hostCan("localAccount")) {
      navigate("/dashboard", { replace: true });
      return;
    }
    // Client-side auth guard: a first visit signs up, a returning one signs in.
    if (isPublicPath(location.pathname)) return;
    const setupDone = localStorage.getItem("nexus_setup_done") === "1";
    // A host-owned session is signed in without a stored profile.
    const signedIn = hostCan("localAccount") || !!localStorage.getItem("nexus_user");
    if (!signedIn)
      navigate(withNext(setupDone ? "/login" : "/register", location.pathname + location.search), {
        replace: true,
      });
  }, [location.pathname]);

  if (isBarePath(location.pathname)) {
    return (
      <AuthProvider>
        <ThemeProvider>
          <Outlet />
        </ThemeProvider>
      </AuthProvider>
    );
  }

  return (
    <AuthProvider>
      <ThemeProvider>
        <NotificationsProvider>
          <TooltipProvider>
            <SidebarProvider>
              <a
                href="#page"
                className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
              >
                Skip the menu
              </a>
              <CommandPalette />
              <AppSidebar />
              {/* Pages fill the area under the phone header with h-full, never h-screen. */}
              <main className="flex h-svh min-w-0 flex-1 flex-col overflow-hidden">
                <div
                  className="flex h-12 shrink-0 items-center gap-2 border-b px-3 md:hidden"
                  // The status bar sits over the top of a standalone window; the inset keeps the
                  // trigger out from under it on a notched phone.
                  style={{ paddingTop: "env(safe-area-inset-top)" }}
                >
                  <SidebarTrigger />
                  <NexusMark className="size-6" />
                  <span className="text-sm font-semibold tracking-tight">Nexus</span>
                </div>
                <div
                  id="page"
                  tabIndex={-1}
                  className="flex min-h-0 flex-1 flex-col overflow-auto outline-none"
                >
                  {/* One offline bar for the whole app: a page cannot forget to render it. */}
                  <OfflineBar />
                  <ServerTroubleBar />
                  <SettingsTabs />
                  <div className="min-h-0 flex-1">
                    <AdminGate>
                      <Outlet />
                    </AdminGate>
                  </div>
                </div>
                <MobileNav />
              </main>
            </SidebarProvider>
          </TooltipProvider>
        </NotificationsProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404 ? "The requested page could not be found." : error.statusText || details;
  } else if (error && error instanceof Error) {
    details = error.message;
    stack = import.meta.env.DEV ? error.stack : undefined;
  }

  const is404 = isRouteErrorResponse(error) && error.status === 404;

  // The document is rendered here, not only the message. In SPA mode the prerendered shell is an
  // <html> element, so a boundary returning <main> alone would swap out the document root and
  // hydrate against a node that is not there — React #418, then a full re-render of the tree.
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>Nexus</title>
        <Meta />
        <Links />
      </head>
      <body className="bg-background text-foreground antialiased">
        <main className="flex min-h-screen items-center justify-center p-6">
          <div className="w-full max-w-md space-y-6 text-center">
            <div className="mx-auto flex size-20 items-center justify-center rounded-2xl bg-destructive/10">
              <span className="text-4xl font-bold text-destructive">{is404 ? "404" : "!"}</span>
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">{message}</h1>
              <p className="text-sm leading-relaxed text-muted-foreground">{details}</p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <a
                href="/dashboard"
                className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Go home
              </a>
              <button
                onClick={() => window.history.back()}
                className="inline-flex items-center justify-center rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Go back
              </button>
            </div>
            {stack && (
              <details className="text-left">
                <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                  Technical details
                </summary>
                <pre className="mt-2 w-full overflow-x-auto rounded-md bg-muted p-3 text-xs">
                  <code className="text-muted-foreground">{stack}</code>
                </pre>
              </details>
            )}
          </div>
        </main>
        <Scripts />
      </body>
    </html>
  );
}
