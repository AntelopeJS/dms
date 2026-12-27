import type { HTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { OAuthAuthorizationModel, OAuthClientModel } from "../../../db/models";
import type { OAuthAuthorization } from "../../../db/tables";
import { belongsToTenant } from "../member-tokens";
import {
  grantableScope,
  type IssuedAgentTokens,
  openAgentConnection,
  refreshAgentConnection,
  revokeAgentConnection,
} from "../agent-connections";
import { CODE_SEPARATOR, codeHashOf } from "./consent";
import { namesThisResource } from "./endpoints";
import { noStore, oauthError } from "./http";
import { verifiesChallenge } from "./pkce";
import { memberScopeOf, oauthScopeOf } from "./scope";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;

const INVALID_GRANT =
  "The grant is invalid, expired, revoked, or was issued to another client";

function tokenAnswer(tokens: IssuedAgentTokens): HTTPResult {
  return noStore(HTTP_OK, {
    access_token: tokens.accessToken,
    token_type: "Bearer",
    expires_in: tokens.expiresIn,
    refresh_token: tokens.refreshToken,
    scope: oauthScopeOf(tokens.scope),
  });
}

function invalidGrant(): HTTPResult {
  return oauthError(HTTP_BAD_REQUEST, "invalid_grant", INVALID_GRANT);
}

/** The authorization a code names, when the code is its current one, answered and unexpired. */
async function authorizationOfCode(
  code: string,
  now: Date,
): Promise<OAuthAuthorization | undefined> {
  const [authorizationId] = code.split(CODE_SEPARATOR);
  if (authorizationId === undefined || authorizationId === "") return undefined;
  const authorization = await GetModel(OAuthAuthorizationModel).get(
    authorizationId,
  );
  if (
    !authorization?.answered ||
    authorization.codeHash !== codeHashOf(code) ||
    authorization.expiresAt.getTime() <= now.getTime()
  ) {
    return undefined;
  }
  return authorization;
}

/**
 * Spends the code once: a code presented again revokes the connection its
 * first exchange opened (RFC 6749 §4.1.2).
 */
async function spend(authorization: OAuthAuthorization): Promise<boolean> {
  const authorizations = GetModel(OAuthAuthorizationModel);
  if (
    await authorizations.spendCode(
      authorization._id,
      authorization.codeHash ?? "",
    )
  ) {
    return true;
  }
  const spent = await authorizations.get(authorization._id);
  const connectionId = spent?.connectionId;
  if (isString(connectionId)) await revokeAgentConnection(connectionId);
  await authorizations.delete(authorization._id);
  return false;
}

/**
 * Exchanges an authorization code (RFC 6749 §4.1.3): the client, the redirect
 * URI and the resource must be those of the request, the PKCE verifier must
 * match its S256 challenge, and the member must still belong to the
 * workspace. Opens the agent connection at the scope the member may still
 * grant.
 */
async function exchangeCode(
  form: Map<string, string>,
  now: Date,
): Promise<HTTPResult> {
  const code = form.get("code");
  const verifier = form.get("code_verifier");
  if (code === undefined || verifier === undefined) {
    return oauthError(
      HTTP_BAD_REQUEST,
      "invalid_request",
      "code and code_verifier are required",
    );
  }
  const authorization = await authorizationOfCode(code, now);
  if (
    !authorization ||
    authorization.clientId !== form.get("client_id") ||
    authorization.redirectUri !== form.get("redirect_uri") ||
    !verifiesChallenge(verifier, authorization.codeChallenge)
  ) {
    return invalidGrant();
  }
  const { userId, tenantId, scope } = authorization;
  if (!userId || !tenantId || !scope) return invalidGrant();
  if (!(await spend(authorization))) return invalidGrant();
  const user = await GetModel(UserModel).get(userId);
  const client = await GetModel(OAuthClientModel).get(authorization.clientId);
  if (!user || !client || !(await belongsToTenant(user, tenantId))) {
    return invalidGrant();
  }
  const tokens = await openAgentConnection(
    {
      userId,
      tenantId,
      clientId: client._id,
      clientName: client.clientName,
      scope: await grantableScope(user, tenantId, scope),
    },
    now,
  );
  const stands = await GetModel(OAuthAuthorizationModel).linkConnection(
    authorization._id,
    tokens.connectionId,
  );
  if (!stands) {
    await revokeAgentConnection(tokens.connectionId);
    return invalidGrant();
  }
  return tokenAnswer(tokens);
}

async function exchangeRefreshToken(
  form: Map<string, string>,
  now: Date,
): Promise<HTTPResult> {
  const refreshToken = form.get("refresh_token");
  const clientId = form.get("client_id");
  if (refreshToken === undefined || clientId === undefined) {
    return oauthError(
      HTTP_BAD_REQUEST,
      "invalid_request",
      "refresh_token and client_id are required",
    );
  }
  const asked = form.get("scope");
  const tokens = await refreshAgentConnection(
    {
      refreshToken,
      clientId,
      scope: asked === undefined ? undefined : memberScopeOf(asked),
    },
    now,
  );
  return tokens ? tokenAnswer(tokens) : invalidGrant();
}

/**
 * The token endpoint (RFC 6749 §3.2): the authorization code and refresh
 * token grants of public clients, which identify themselves by `client_id`
 * alone. A `resource` must name this MCP server (RFC 8707).
 */
export async function answerTokenRequest(
  form: Map<string, string>,
  now = new Date(),
): Promise<HTTPResult> {
  const clientId = form.get("client_id");
  if (
    clientId === undefined ||
    !(await GetModel(OAuthClientModel).get(clientId))
  ) {
    return oauthError(HTTP_UNAUTHORIZED, "invalid_client", "Unknown client_id");
  }
  const resource = form.get("resource");
  if (resource !== undefined && !namesThisResource(resource)) {
    return oauthError(
      HTTP_BAD_REQUEST,
      "invalid_target",
      "resource must name this MCP server",
    );
  }
  switch (form.get("grant_type")) {
    case "authorization_code":
      return exchangeCode(form, now);
    case "refresh_token":
      return exchangeRefreshToken(form, now);
    default:
      return oauthError(
        HTTP_BAD_REQUEST,
        "unsupported_grant_type",
        "grant_type must be authorization_code or refresh_token",
      );
  }
}
