import type { KeyObject } from "node:crypto";
import { type JwtPayload, type SignOptions, sign, verify } from "jsonwebtoken";

export type { JwtPayload };

/** The only algorithm any token of this module is signed or accepted with. */
const TOKEN_ALGORITHM = "HS256";

/**
 * Signs `claims` with HS256. Every token of the module is minted here, so no
 * caller picks an algorithm.
 */
export function signToken(
  claims: JwtPayload,
  secret: string | KeyObject,
  options: Omit<SignOptions, "algorithm"> = {},
): string {
  return sign(claims, secret, { ...options, algorithm: TOKEN_ALGORITHM });
}

/** `verify` returns a text payload for a token whose body is not JSON. */
function isClaims(payload: string | JwtPayload): payload is JwtPayload {
  return payload instanceof Object;
}

/**
 * The claims of `token` when it is an HS256 token signed with `secret` and
 * not expired, or `null`. An unsigned (`alg: none`) token, another algorithm
 * and a text payload are all refused. This is the one place a token is
 * verified.
 */
export function verifyToken(
  token: string,
  secret: string | KeyObject,
): JwtPayload | null {
  try {
    const payload = verify(token, secret, { algorithms: [TOKEN_ALGORITHM] });
    return isClaims(payload) ? payload : null;
  } catch {
    return null;
  }
}
