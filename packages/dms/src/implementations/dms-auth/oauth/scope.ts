import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";

/** The OAuth scopes of `/dms/mcp`: `write` implies `read`. */
export const READ_SCOPE = "read";
export const WRITE_SCOPE = "write";
export const OAUTH_SCOPES = [READ_SCOPE, WRITE_SCOPE] as const;

const SCOPE_SEPARATOR = /\s+/;

/**
 * The member token scope an OAuth `scope` asks for: `read-write` when it
 * names `write`, else `read`. Scopes the DMS does not know, such as
 * `offline_access`, ask for nothing more; no scope asks for `read`.
 */
export function memberScopeOf(scope: string | undefined): MemberTokenScope {
  const names = (scope ?? "").split(SCOPE_SEPARATOR);
  return names.includes(WRITE_SCOPE) ? "read-write" : "read";
}

/** The OAuth `scope` a member token scope is answered as. */
export function oauthScopeOf(scope: MemberTokenScope): string {
  return scope === "read-write" ? `${READ_SCOPE} ${WRITE_SCOPE}` : READ_SCOPE;
}
