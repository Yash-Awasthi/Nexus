// SPDX-License-Identifier: Apache-2.0
/**
 * The navigation registry: one list, two consumers.
 *
 * The sidebar renders it and the command palette searches it. They were the same list of
 * pages in two places before this file existed, which is how a page ends up in one and not
 * the other — a link you can click but not find, or a command that navigates to a 404.
 *
 * `label` is what both surfaces show; `keywords` is only for the palette, so a page can be
 * found by the words a user would type rather than by the words the sidebar had room for.
 */
import {
  Activity,
  BarChart3,
  BookOpen,
  Code,
  Flag,
  FolderKanban,
  GitFork,
  House,
  Key,
  KeyRound,
  LayoutTemplate,
  ListOrdered,
  MessageSquare,
  MessagesSquare,
  Network,
  Plug,
  Receipt,
  ScrollText,
  Search,
  Server,
  Settings,
  ShieldAlert,
  SquareTerminal,
  ThumbsUp,
  UserPlus,
  Users,
  UsersRound,
  VenetianMask,
  Wrench,
} from "lucide-react";

export interface NavEntry {
  to: string;
  icon: React.ElementType;
  label: string;
  /** Other pages that belong to this one, so it stays marked while they are open. */
  covers?: string[];
  /** Shown only when the server can run it. */
  requires?: "terminal";
  /** Listed under Admin, but the server answers any signed-in user, so its address opens for them. */
  open?: boolean;
  /** Extra words the command palette matches on. Never rendered. */
  keywords?: string[];
}

export interface NavGroup {
  label: "Main" | "More" | "Admin" | "Settings";
  admin?: boolean;
  items: NavEntry[];
}

/**
 * The five pages most people need come first. Everything else is one click away under More, and the
 * four settings pages share one entry and a row of tabs. Admin shows to admins only.
 */
export const navGroups: NavGroup[] = [
  {
    label: "Main",
    items: [
      { to: "/dashboard", icon: House, label: "Home", keywords: ["dashboard", "start"] },
      {
        to: "/chat",
        icon: MessageSquare,
        label: "Chat",
        keywords: ["ask", "question", "models", "council", "answer"],
      },
      { to: "/projects", icon: FolderKanban, label: "Projects", keywords: ["tasks", "project"] },
      {
        to: "/knowledge",
        icon: BookOpen,
        label: "Knowledge",
        covers: ["/knowledge-bases", "/memory"],
        keywords: ["kb", "documents", "files", "rag", "upload"],
      },
      {
        to: "/org",
        icon: UsersRound,
        label: "AI teams",
        keywords: ["org", "company", "companies", "agents", "budget"],
      },
    ],
  },
  {
    label: "More",
    items: [
      {
        to: "/archetypes",
        icon: VenetianMask,
        label: "Roles",
        keywords: ["archetype", "persona", "prompts"],
      },
      {
        to: "/discussion",
        icon: MessagesSquare,
        label: "Group discussion",
        keywords: ["debate", "talk", "rounds"],
      },
      {
        to: "/workflows",
        icon: GitFork,
        label: "Workflows",
        keywords: ["automation", "cron", "run", "steps", "schedule"],
      },
      {
        to: "/templates",
        icon: LayoutTemplate,
        label: "Templates",
        keywords: ["starter", "preset", "gallery", "team setup"],
      },
      { to: "/skills", icon: Wrench, label: "Skills", keywords: ["tools", "skill"] },
      {
        to: "/search",
        icon: Search,
        label: "Search",
        keywords: ["find", "web", "documents"],
      },
      {
        to: "/knowledge-graph",
        icon: Network,
        label: "Knowledge graph",
        keywords: ["entities", "graph", "nodes"],
      },
      {
        to: "/sandbox",
        icon: Code,
        label: "Run code",
        keywords: ["sandbox", "code", "run", "execute"],
      },
      {
        to: "/terminals",
        icon: SquareTerminal,
        label: "Terminals",
        requires: "terminal",
        keywords: ["shell", "pty", "console"],
      },
      {
        to: "/costs",
        icon: Receipt,
        label: "Usage & cost",
        keywords: ["spend", "tokens", "billing"],
      },
      {
        to: "/workspaces",
        icon: UserPlus,
        label: "Workspaces",
        keywords: ["members", "invite", "share"],
      },
    ],
  },
  {
    label: "Admin",
    admin: true,
    items: [
      { to: "/admin/users", icon: Users, label: "Users", keywords: ["accounts", "admin"] },
      {
        to: "/admin/analytics",
        icon: BarChart3,
        label: "Analytics",
        keywords: ["metrics", "usage"],
      },
      {
        to: "/admin/traces",
        icon: Activity,
        label: "Model call log",
        keywords: ["traces", "requests", "latency"],
      },
      {
        to: "/gateway",
        icon: ListOrdered,
        label: "Backup model order",
        open: true,
        keywords: ["gateway", "proxy", "failover", "models", "upstream"],
      },
      {
        to: "/admin/audit",
        icon: ScrollText,
        label: "Audit log",
        keywords: ["events", "security"],
      },
      {
        to: "/moderation",
        icon: ShieldAlert,
        label: "Content filter",
        keywords: ["moderation", "safety"],
      },
      {
        to: "/admin/feedback",
        icon: ThumbsUp,
        label: "Feedback",
        keywords: ["reports", "thumbs", "ratings"],
      },
      {
        to: "/admin/feature-flags",
        icon: Flag,
        label: "Feature switches",
        keywords: ["flags", "rollout"],
      },
      {
        to: "/admin/system",
        icon: Server,
        label: "System",
        keywords: ["health", "status", "diagnostics"],
      },
    ],
  },
  {
    label: "Settings",
    items: [
      {
        to: "/settings",
        icon: Settings,
        label: "Preferences",
        keywords: ["settings", "theme", "options"],
      },
      {
        to: "/provider-keys",
        icon: KeyRound,
        label: "Models & keys",
        keywords: ["api key", "provider", "byok"],
      },
      {
        to: "/mcp-servers",
        icon: Plug,
        label: "Connected tools",
        keywords: ["tools", "mcp", "servers"],
      },
      { to: "/api-tokens", icon: Key, label: "API tokens", keywords: ["token", "programmatic"] },
    ],
  },
];

/** True on the entry's own page, a page below it, or one it covers. "/knowledge" is not "/knowledge-graph". */
export function isEntryActive(entry: Pick<NavEntry, "to" | "covers">, pathname: string): boolean {
  return [entry.to, ...(entry.covers ?? [])].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

/** Every page, flattened, with the group it came from. */
export function allNavItems(): (NavEntry & { group: string; admin: boolean })[] {
  return navGroups.flatMap((group) =>
    group.items.map((item) => ({ ...item, group: group.label, admin: group.admin === true })),
  );
}
