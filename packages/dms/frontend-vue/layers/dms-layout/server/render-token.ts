import { isObject, isString } from "../../dms-core/app/utils/type-check";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const RENDER_TOKEN_LIFETIME_SECONDS = 5 * 60;
const RENDER_REPLAY_LIMIT = 10_000;

interface RenderTokenClaims {
  namespace?: unknown;
  purpose?: unknown;
  aud?: unknown;
  jti?: unknown;
  iat?: unknown;
  exp?: unknown;
  bodyHash?: unknown;
}

/** The claims of a token that `readRenderToken` accepted. */
export interface RenderToken {
  jti: string;
  exp: number;
  bodyHash?: unknown;
}

/**
 * jti -> exp, for tokens this process has seen spent. Pruned on every accepted
 * token. Another frontend server, or this one after a restart, has not seen them.
 */
const usedRenderTokens = new Map<string, number>();

/**
 * Constant-time check of the token's HMAC. The length comparison guards
 * timingSafeEqual, which throws on mismatched lengths; it is not itself a
 * timing leak, since the length of a base64url HMAC is fixed.
 */
function signatureValid(parts: string[], secret: string): boolean {
  const expected = createHmac("sha256", secret)
    .update(`${parts[0]}.${parts[1]}`)
    .digest("base64url");
  if (expected.length !== parts[2].length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(parts[2]));
}

function isSafeInteger(value: RenderTokenClaims["iat"]): value is number {
  return Number.isSafeInteger(value);
}

/**
 * The claims this service accepts. `exp - iat` is bounded so a token minted
 * with a far-future expiry cannot outlive the intended window.
 */
function claimsValid(
  payload: RenderTokenClaims,
  now: number,
): payload is RenderTokenClaims & RenderToken {
  return (
    payload.namespace === "html-render-service" &&
    payload.purpose === "html-render" &&
    payload.aud === "dms-frontend" &&
    isString(payload.jti) &&
    payload.jti.length >= 16 &&
    isSafeInteger(payload.iat) &&
    isSafeInteger(payload.exp) &&
    payload.exp > now &&
    payload.exp - payload.iat <= RENDER_TOKEN_LIFETIME_SECONDS &&
    payload.iat <= now
  );
}

/**
 * Records a token as spent, dropping expired entries first and evicting the
 * oldest if the map is at its cap, so a flood of tokens cannot grow it without
 * bound.
 */
function rememberToken(jti: string, exp: number, now: number) {
  for (const [spent, expiresAt] of usedRenderTokens)
    if (expiresAt <= now) usedRenderTokens.delete(spent);
  while (usedRenderTokens.size >= RENDER_REPLAY_LIMIT) {
    const [oldest] = usedRenderTokens.keys();
    if (oldest === undefined) break;
    usedRenderTokens.delete(oldest);
  }
  usedRenderTokens.set(jti, exp);
}

/**
 * The claims of a token that is well-formed, signed with `secret` and
 * unexpired. `spendRenderToken` then says whether it may render a body.
 */
export function readRenderToken(
  token: string | null,
  secret: string | undefined,
): RenderToken | undefined {
  if (!token || !secret) return undefined;
  const parts = token.split(".");
  if (parts.length !== 3) return undefined;
  if (!signatureValid(parts, secret)) return undefined;
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    if (payload === null || !isObject(payload)) return undefined;
    return claimsValid(payload, Math.floor(Date.now() / 1000))
      ? payload
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether `token` may render `body`, the request's bytes: it was signed for
 * them, and this process has not accepted it before. A token accepted here is
 * immediately marked as spent. A token that names no body comes from a backend
 * older than the claim, and may render any.
 */
export function spendRenderToken(token: RenderToken, body: Buffer): boolean {
  if (
    token.bodyHash !== undefined &&
    token.bodyHash !== createHash("sha256").update(body).digest("base64url")
  )
    return false;
  if (usedRenderTokens.has(token.jti)) return false;
  rememberToken(token.jti, token.exp, Math.floor(Date.now() / 1000));
  return true;
}
