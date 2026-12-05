/**
 * What a member token lets its holder do. `read` reaches only tools that
 * change nothing; `read-write` also reaches tools that change data.
 */
export type MemberTokenScope = "read" | "read-write";

/** Whom a member token acts as, for how long, and how far. */
export interface MemberTokenGrant {
  userId: string;
  tenantId: string;
  scope: MemberTokenScope;
  /** How long the token lives from now, in milliseconds. */
  ttlMs: number;
  /**
   * The member's sign-in session the token is bound to: it stops working once
   * that session ends. Every member token is bound to one.
   */
  sessionId: string;
  /**
   * The agent's client the token is issued to, such as `"dashboard-chat"`:
   * the audit trail records it on every write the token's agent makes.
   */
  client?: string;
}

/** A member token as issued: the secret, shown once, and when it stops working. */
export interface IssuedMemberToken {
  token: string;
  expiresAt: Date;
  /** The token's public id, which the audit trail records; never a secret. */
  id?: string;
}
