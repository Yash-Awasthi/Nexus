// SPDX-License-Identifier: Apache-2.0
import { Search, Loader2 } from "lucide-react";
import { useState, useEffect } from "react";

import { useConfirm } from "~/components/confirm";
import { Page, PageHeader } from "~/components/page";
import { SessionsList } from "~/components/sessions-list";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useAuth } from "~/context/AuthContext";
import { isAdminRole } from "~/lib/roles";

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  initials: string;
}

/** Map a /api/v1/admin/users row (safeUserAdmin shape) onto the view model. */
interface ApiUser {
  id: string;
  email: string;
  name?: string | null;
  role: string;
  active?: boolean;
  deletedAt?: string | null;
}

function toViewUser(u: ApiUser): User {
  const initials = (u.name ?? u.email ?? "?")
    .split(/\s+/)
    .map((p) => p[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return {
    id: u.id,
    name: u.name ?? u.email,
    email: u.email,
    role: u.role,
    status:
      u.active === undefined
        ? u.deletedAt
          ? "deleted"
          : "active"
        : u.active
          ? "active"
          : "deleted",
    initials: initials || "?",
  };
}

const VALID_ROLES = ["owner", "admin", "member", "viewer"];

export default function AdminUsersPage() {
  const [search, setSearch] = useState("");
  // (playtest round 4) This page previously rendered MOCK_USERS whenever the
  // fetch failed — a non-admin saw an imaginary roster as if real. Failures now
  // surface as an explicit error state.
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const { user: me } = useAuth();
  const [confirm, confirmDialog] = useConfirm();
  const [sessionsOf, setSessionsOf] = useState<User | null>(null);

  // ── Fetch users from the guarded v1 admin surface ────────────────────────
  useEffect(() => {
    fetch("/api/v1/admin/users")
      .then(async (r) => {
        if (!r.ok) {
          const body = (await r.json().catch(() => ({}))) as { message?: string; error?: string };
          setErr(
            r.status === 403
              ? "Only admins can see this page."
              : (body.message ??
                  body.error ??
                  `The list could not be loaded (${r.status}). Try again.`),
          );
          return;
        }
        const data = (await r.json()) as { users?: ApiUser[] };
        setUsers((data.users ?? []).map(toViewUser));
      })
      .catch(() => setErr("Could not reach the server."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = users.filter(
    (u) =>
      !search ||
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()),
  );

  // Role update — persists to the guarded v1 surface (PATCH), surfacing
  // failures instead of leaving the row optimistically changed.
  const updateRole = async (userId: string, newRole: string) => {
    if (!VALID_ROLES.includes(newRole)) return;
    setErr("");
    if (userId === me?.id && !isAdminRole(newRole)) {
      const ok = await confirm({
        title: "Give up your own admin access?",
        body: `You will become a ${newRole} and lose the admin pages at once. Only another admin can change it back.`,
        action: "Give up access",
      });
      if (!ok) return;
    }
    const prev = users;
    setUsers((rows) => rows.map((u) => (u.id === userId ? { ...u, role: newRole } : u)));
    const r = await fetch(`/api/v1/admin/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    }).catch(() => null);
    if (!r || !r.ok) {
      setUsers(prev); // roll back the optimistic change
      setErr(
        r && r.status === 403
          ? "Only admins can change roles."
          : (((await r?.json().catch(() => null)) as { message?: string } | null)?.message ??
              `The role was not changed${r ? ` (${r.status})` : ""}. Try again.`),
      );
    }
  };

  return (
    <Page width="wide">
      {confirmDialog}
      <PageHeader
        title="Users"
        description="Everyone with an account on this server, and their role."
      />

      <div className="relative max-w-sm">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search people"
          className="pl-8"
        />
      </div>

      {err && (
        <p className="text-destructive text-sm" role="alert">
          {err}
        </p>
      )}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : users.length === 0 && !err ? (
            <p className="text-center text-muted-foreground py-12 text-sm">Nobody here yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      User
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Role
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Status
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Signed-in devices
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((user) => (
                    <tr key={user.id} className="border-b border-border/50 hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar className="size-7">
                            <AvatarFallback className="text-3xs">{user.initials}</AvatarFallback>
                          </Avatar>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{user.name}</span>
                            <span className="block truncate text-sm text-muted-foreground">
                              {user.email}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Select value={user.role} onValueChange={(v) => updateRole(user.id, v)}>
                          <SelectTrigger className="w-32" aria-label={`Role of ${user.name}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {VALID_ROLES.map((r) => (
                              <SelectItem key={r} value={r} className="capitalize">
                                {r}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={`text-3xs ${
                            user.status === "active" ? "text-success" : "text-muted-foreground"
                          }`}
                        >
                          {user.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Button variant="outline" size="sm" onClick={() => setSessionsOf(user)}>
                          Show devices
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={sessionsOf !== null} onOpenChange={(o) => !o && setSessionsOf(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Signed-in devices</DialogTitle>
            <DialogDescription>{sessionsOf?.email}</DialogDescription>
          </DialogHeader>
          {sessionsOf && <SessionsList userId={sessionsOf.id} />}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
