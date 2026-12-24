// SPDX-License-Identifier: Apache-2.0
import { type MemberCheck, checkMessage } from "~/components/chat/council-dialog";
import { saveCouncilMembers, type CouncilMember } from "~/lib/council";
import { hostCan, hostInvoke } from "~/lib/host";

/**
 * Saves the models here and on the server. `setCouncil` gets the list, then again with the key each one
 * will use; the result is a warning per model that will not run as set up.
 */
export async function saveCouncil(
  c: CouncilMember[],
  setCouncil: (c: CouncilMember[]) => void,
): Promise<Record<string, string>> {
  setCouncil(c);
  saveCouncilMembers(c);
  if (hostCan("councilSync")) void hostInvoke("councilSync", "setCouncilMembers", c);
  const d = (await fetch("/api/settings/council", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ members: c }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)) as {
    keySources?: { index: number; source?: string }[];
    validations?: MemberCheck[];
  } | null;
  if (d?.keySources) {
    const withKeys = c.map((m, i) => ({
      ...m,
      keySource: d.keySources?.[i]?.source as CouncilMember["keySource"],
    }));
    setCouncil(withKeys);
    saveCouncilMembers(withKeys);
  }
  const found: Record<string, string> = {};
  for (const v of d?.validations ?? []) {
    const text = checkMessage(v);
    const id = c[v.index]?.id;
    if (text && id) found[id] = text;
  }
  return found;
}
