import { createHash, timingSafeEqual } from "node:crypto";

/** The only PKCE method the DMS accepts, as MCP and OAuth 2.1 ask. */
export const PKCE_METHOD = "S256";

/** RFC 7636 §4.1: 43 to 128 unreserved characters. */
const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;
/** A base64url SHA-256: 43 characters. */
const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Whether `challenge` is an S256 challenge in its form. */
export function isS256Challenge(challenge: string): boolean {
  return CHALLENGE_PATTERN.test(challenge);
}

/** Whether `verifier` is the one `challenge` was derived from with S256 (RFC 7636 §4.6). */
export function verifiesChallenge(
  verifier: string,
  challenge: string,
): boolean {
  if (!VERIFIER_PATTERN.test(verifier)) return false;
  const derived = Buffer.from(
    createHash("sha256").update(verifier).digest("base64url"),
  );
  const expected = Buffer.from(challenge);
  return (
    derived.length === expected.length && timingSafeEqual(derived, expected)
  );
}
