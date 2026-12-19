// SPDX-License-Identifier: Apache-2.0
/**
 * Single owner of "may this federated identity have a Nexus account".
 *
 * Used by the two enterprise SSO paths — `routes/oidc.ts` and `routes/saml.ts`
 * — because they share one risk: an assertion proves the identity provider
 * *believes* a claim, and nothing more. Creating an account on any address the
 * provider is willing to assert means that at a provider where anyone can sign
 * up, or one where a user edits their own profile email, a stranger mints Nexus
 * accounts; and if the address they assert matches an existing user, they take
 * that account over instead of creating one.
 *
 * So the default is to link only to an account that already exists. Creation
 * needs the operator to turn it on *and* to name the domains the IdP is
 * actually authoritative for — both, never either, since auto-provisioning with
 * no domain list is the same unconditional trust with an extra step.
 *
 * `mayProvision` is not used by `routes/oauth.ts` (consumer Google/GitHub sign-in is the public
 * sign-up path, where creating an account is the point) or by `routes/scim.ts`
 * (an administrator provisioning deliberately).
 */

import { db } from "@nexus/db";
import { users } from "@nexus/db/schema";
import { and, eq, isNotNull } from "drizzle-orm";

/** Refusal carrying the status the route should answer with. */
export class SsoPolicyError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.name = "SsoPolicyError";
  }
}

/**
 * Refuse a sign-in whose address belongs to a deactivated account. It stays closed, and a new
 * account cannot take the address either: without this the insert hit the unique email and 500'd.
 */
export async function refuseDeactivated(email: string): Promise<void> {
  const [gone] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), isNotNull(users.deletedAt)))
    .limit(1);
  if (gone) {
    throw new SsoPolicyError(
      403,
      "account_disabled",
      "This account has been deactivated. Ask an administrator to restore it.",
    );
  }
}

/** Whether public self-service account creation (`/auth/register`, consumer OAuth) is open. */
export function isPublicSignupOpen(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.NEXUS_SIGNUP_MODE ?? "open").trim().toLowerCase() !== "invite";
}

/** Throw 403 when the instance is configured as invite-only (`NEXUS_SIGNUP_MODE=invite`). */
export function assertPublicSignupOpen(env: NodeJS.ProcessEnv = process.env): void {
  if (isPublicSignupOpen(env)) return;
  throw new SsoPolicyError(
    403,
    "signup_disabled",
    "Registration is disabled on this instance. Ask an administrator for an account.",
  );
}

/** Whether `email` may have an account created for it. */
export function mayProvision(email: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NEXUS_SSO_AUTO_PROVISION !== "1" && env.NEXUS_OIDC_AUTO_PROVISION !== "1") return false;
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (!domain) return false;
  const allowed = (env.NEXUS_SSO_ALLOWED_DOMAINS ?? env.NEXUS_OIDC_ALLOWED_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(domain);
}

/** Throw the standard refusal when `email` has no account and may not get one. */
export function assertMayProvision(email: string, env: NodeJS.ProcessEnv = process.env): void {
  if (mayProvision(email, env)) return;
  throw new SsoPolicyError(
    403,
    "no_account",
    `No Nexus account for ${email}. Ask an administrator to create one, or allow this ` +
      `domain with NEXUS_SSO_AUTO_PROVISION=1 and NEXUS_SSO_ALLOWED_DOMAINS.`,
  );
}
