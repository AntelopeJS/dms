import { textDigest } from "../../utils/textDigest";

/** The part of the session the data scope follows. */
export interface ScopedSession {
  accountId?: string;
  activeTenantId?: string;
}

/**
 * The scope the async data of a session is kept under: a digest of its
 * account and workspace, or none when signed out. The same key read by
 * another account, or in another workspace, is another entry.
 */
export function asyncDataScopeOf(
  session: ScopedSession | null | undefined,
): string | undefined {
  if (!session?.accountId) return undefined;
  return textDigest(`${session.accountId}\n${session.activeTenantId ?? ""}`);
}
