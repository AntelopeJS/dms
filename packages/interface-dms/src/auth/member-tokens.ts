/**
 * What a member token lets its holder do. `read` reaches only tools that
 * change nothing; `read-write` also reaches tools that change data.
 */
export type MemberTokenScope = "read" | "read-write";

/** Whom a member token acts as, for how long, and how far. */
export interface MemberTokenGrant {
  /**
   * The user the token acts as. They must be a member of `tenantId`, unless
   * they are a platform owner.
   */
  userId: string;
  /** The only tenant the token works in. */
  tenantId: string;
  scope: MemberTokenScope;
  /** How long the token lives from now, in milliseconds. At most 365 days. */
  ttlMs: number;
  /**
   * The member's sign-in session the token is bound to: it stops working once
   * that session ends. Every member token is bound to one.
   */
  sessionId: string;
  /**
   * The agent's client the token is issued to, such as `"dashboard-chat"`:
   * the audit trail records it on every write the token's agent makes. It holds
   * 1 to 120 characters once trimmed.
   */
  client?: string;
}

/** A member token as issued: the secret, shown once, and when it stops working. */
export interface IssuedMemberToken {
  /**
   * The bearer token, which starts with `dmsm_`. The DMS stores only its
   * SHA-256, so it cannot be read again.
   */
  token: string;
  expiresAt: Date;
  /** The token's public id, which the audit trail records; never a secret. */
  id?: string;
}
