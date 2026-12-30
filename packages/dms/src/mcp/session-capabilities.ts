import type { McpMember } from "./member";

const IDLE_MS = 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 10_000;
const KEY_SEPARATOR = "\u0000";

interface Declared {
  elicitation: boolean;
  seenAt: number;
}

const sessions = new Map<string, Declared>();

function keyOf(member: McpMember, sessionId: string): string {
  return [
    String(member.user._id),
    member.tenantId,
    member.tokenId ?? "",
    sessionId,
  ].join(KEY_SEPARATOR);
}

function evict(at: number): void {
  for (const [key, declared] of sessions) {
    if (at - declared.seenAt > IDLE_MS) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (oldest === undefined) return;
    sessions.delete(oldest);
  }
}

/** What each member session declared at `initialize`, kept in this process only. */
export const sessionCapabilities = {
  record(member: McpMember, sessionId: string, elicitation: boolean): void {
    const at = Date.now();
    evict(at);
    sessions.set(keyOf(member, sessionId), { elicitation, seenAt: at });
  },
  /** Whether the session declared `elicitation`; a session never seen declared nothing. */
  elicits(member: McpMember, sessionId: string | undefined): boolean {
    if (sessionId === undefined) return false;
    const declared = sessions.get(keyOf(member, sessionId));
    if (declared === undefined) return false;
    declared.seenAt = Date.now();
    return declared.elicitation;
  },
};
