import { HTTPResult } from "@antelopejs/interface-api";
import {
  protectedResourceMetadataUrl,
  READ_SCOPE,
} from "../../implementations/dms-auth/services";

const HTTP_UNAUTHORIZED = 401;

/**
 * The `WWW-Authenticate` challenge of `/dms/mcp` (RFC 6750 §3, RFC 9728 §5.1):
 * where its protected resource metadata is, and the least scope that serves
 * it, with `invalid_token` when a token was presented and refused.
 */
export function bearerChallenge(invalidToken: boolean): string {
  const parameters = [
    `resource_metadata="${protectedResourceMetadataUrl()}"`,
    `scope="${READ_SCOPE}"`,
  ];
  if (invalidToken) parameters.push(`error="invalid_token"`);
  return `Bearer ${parameters.join(", ")}`;
}

/** A 401 of `/dms/mcp` that tells an MCP client where to authorize. */
export function unauthorizedWithChallenge(invalidToken: boolean): HTTPResult {
  const refusal = new HTTPResult(HTTP_UNAUTHORIZED, { error: "unauthorized" });
  refusal.addHeader("WWW-Authenticate", bearerChallenge(invalidToken));
  return refusal;
}
