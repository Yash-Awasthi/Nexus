// SPDX-License-Identifier: Apache-2.0
import { UsersRound } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import { Button } from "~/components/ui/button";
import { canManage, orgApi, type Company } from "~/lib/org";

/** Hand a final answer to one of your AI teams; its top agent turns it into work. */
export function SendToCompany({ question, verdict }: { question: string; verdict: string }) {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [filed, setFiled] = useState<{ companyId: string; identifier: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = () =>
    orgApi<{ companies: Company[] }>("/companies")
      .then((b) => setCompanies(b.companies.filter(canManage)))
      .catch((e: Error) => setError(e.message));

  const send = (companyId: string) =>
    orgApi<{ identifier: string }>(`/companies/${companyId}/verdicts`, {
      method: "POST",
      json: { question, verdict },
    })
      .then((t) => setFiled({ companyId, identifier: t.identifier }))
      .catch((e: Error) => setError(e.message));

  if (filed)
    return (
      <Link
        to={`/org?c=${filed.companyId}&tab=tasks`}
        className="px-1 text-xs text-primary underline-offset-4 hover:underline"
        data-testid="verdict-filed"
      >
        Added as task {filed.identifier}
      </Link>
    );
  if (error) return <span className="text-xs text-destructive">{error}</span>;
  if (companies)
    return companies.length ? (
      <select
        aria-label="Choose an AI team"
        className="h-8 max-w-52 rounded-md border bg-background px-2 text-xs"
        defaultValue=""
        onChange={(e) => e.target.value && void send(e.target.value)}
      >
        <option value="">Choose an AI team</option>
        {companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    ) : (
      <Link to="/org" className="px-1 text-xs text-primary underline-offset-4 hover:underline">
        Create an AI team to act on this
      </Link>
    );
  return (
    <Button variant="outline" size="sm" onClick={() => void open()}>
      <UsersRound /> Give to an AI team
    </Button>
  );
}
