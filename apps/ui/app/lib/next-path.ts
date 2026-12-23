// SPDX-License-Identifier: Apache-2.0
/** Where to go after signing in: the page the visitor asked for, if it is one of ours. */
export function nextPath(params: URLSearchParams): string | null {
  const next = params.get("next");
  // "//host" and "/\\host" leave the site, so only a plain path counts.
  return next && /^\/(?![/\\])/.test(next) ? next : null;
}

export function withNext(page: "/login" | "/register", next: string | null): string {
  return next && next !== "/dashboard" ? `${page}?next=${encodeURIComponent(next)}` : page;
}
