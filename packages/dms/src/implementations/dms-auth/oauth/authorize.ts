import { randomUUID } from "node:crypto";
import { HTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { getClientBaseUrl } from "../../../config";
import { OAuthAuthorizationModel } from "../../../db/models";
import type { OAuthAuthorization } from "../../../db/tables";
import { type ResolvedClient, resolveClient } from "./client-resolution";
import { namesThisResource, oauthIssuer } from "./endpoints";
import { type OAuthErrorCode, redirectTo } from "./http";
import { isS256Challenge, PKCE_METHOD } from "./pkce";
import { matchesRegisteredRedirectUri, redirectHostOf } from "./redirect-uri";
import { memberScopeOf } from "./scope";

const HTTP_BAD_REQUEST = 400;
const MS_PER_MINUTE = 60 * 1000;
/** How long the member has to answer the consent page. */
export const AUTHORIZATION_REQUEST_TTL_MS = 10 * MS_PER_MINUTE;
/** The dashboard page that asks the member, below the dashboard's origin. */
export const CONSENT_PAGE_PATH = "/settings/user/agent-consent";
export const CONSENT_REQUEST_PARAM = "request";

/** Where the authorization response goes, and what it carries back. */
export interface AuthorizationReply {
  redirectUri: string;
  state?: string | null;
}

/**
 * The authorization response for `reply` (RFC 6749 §4.1.2): the redirect URI
 * with `params`, the client's `state` and the issuer (RFC 9207).
 */
export function authorizationResponseUrl(
  reply: AuthorizationReply,
  params: Record<string, string>,
): string {
  const url = new URL(reply.redirectUri);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  if (isString(reply.state)) url.searchParams.set("state", reply.state);
  url.searchParams.set("iss", oauthIssuer());
  return url.href;
}

function escaped(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/**
 * The authorization error response, on a page whose link sends it to the
 * client. Anyone may register a client with a redirect URI of their own, so
 * the browser goes there only when the user asks (RFC 9700 §4.11.2).
 */
function refusalPage(
  reply: AuthorizationReply,
  error: OAuthErrorCode,
  description: string,
): HTTPResult {
  const response = authorizationResponseUrl(reply, {
    error,
    error_description: description,
  });
  const destination = redirectHostOf(reply.redirectUri);
  const page = new HTTPResult(HTTP_BAD_REQUEST);
  page.setBody(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>This agent cannot connect</title>
</head>
<body>
<h1>This agent cannot connect</h1>
<p>Its request is not valid: ${escaped(description)}.</p>
<p>If you started this connection, go back to the agent to tell it about the error. If you did not, close this page.</p>
<p><a rel="noreferrer" href="${escaped(response)}">Go back to ${escaped(destination)}</a></p>
</body>
</html>
`,
    "text/html; charset=utf-8",
  );
  page.addHeader("Cache-Control", "no-store");
  page.addHeader(
    "Content-Security-Policy",
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  return page;
}

/**
 * An error the browser is shown rather than sent back with: the client or
 * its redirect URI cannot be trusted (RFC 6749 §4.1.2.1).
 */
function errorPage(error: OAuthErrorCode, description: string): HTTPResult {
  return new HTTPResult(HTTP_BAD_REQUEST, {
    error,
    error_description: description,
  });
}

function single(query: URLSearchParams, name: string): string | undefined {
  const values = query.getAll(name);
  return values.length === 1 ? values[0] : undefined;
}

/** The redirect URI the request sent, when the client registered it; one is always required. */
function redirectUriOf(
  client: ResolvedClient,
  presented: string | undefined,
): string | undefined {
  if (presented === undefined) return undefined;
  return matchesRegisteredRedirectUri(presented, client.redirectUris)
    ? presented
    : undefined;
}

/** What the request gets wrong after its client and redirect URI checked out, if anything. */
function refusalOf(
  query: URLSearchParams,
): { error: OAuthErrorCode; description: string } | undefined {
  if (single(query, "response_type") !== "code") {
    return {
      error: "unsupported_response_type",
      description: "response_type must be code",
    };
  }
  const challenge = single(query, "code_challenge");
  if (
    challenge === undefined ||
    single(query, "code_challenge_method") !== PKCE_METHOD
  ) {
    return {
      error: "invalid_request",
      description:
        "PKCE is required: send code_challenge with code_challenge_method S256",
    };
  }
  if (!isS256Challenge(challenge)) {
    return {
      error: "invalid_request",
      description: "code_challenge is not an S256 challenge",
    };
  }
  const resource = query.getAll("resource");
  if (resource.some((value) => !namesThisResource(value))) {
    return {
      error: "invalid_target",
      description: "resource must name this MCP server",
    };
  }
  return undefined;
}

/**
 * Starts an authorization request of the code flow (RFC 6749 §4.1.1): checks
 * the client, registered or named by a metadata document, and its redirect
 * URI, which an error is never sent back to, then
 * the response type, the S256 PKCE challenge and the resource, whose error the
 * user may send back; then keeps the request and sends the browser to the
 * dashboard's consent page.
 */
export async function startAuthorization(
  query: URLSearchParams,
  now = new Date(),
): Promise<HTTPResult> {
  const clientId = single(query, "client_id");
  if (clientId === undefined) {
    return errorPage("invalid_client", "Unknown client_id");
  }
  const resolution = await resolveClient(clientId, now);
  if (!resolution.found) return errorPage("invalid_client", resolution.refusal);
  const client = resolution.client;
  const redirectUri = redirectUriOf(client, single(query, "redirect_uri"));
  if (redirectUri === undefined) {
    return errorPage(
      "invalid_request",
      "redirect_uri is missing, or is not one the client registered",
    );
  }
  const reply = { redirectUri, state: single(query, "state") };
  const refusal = refusalOf(query);
  if (refusal) return refusalPage(reply, refusal.error, refusal.description);
  const authorization: Partial<OAuthAuthorization> = {
    _id: randomUUID(),
    clientId: client._id,
    redirectUri,
    state: reply.state ?? null,
    codeChallenge: single(query, "code_challenge"),
    requestedScope: memberScopeOf(single(query, "scope")),
    createdAt: now,
    expiresAt: new Date(now.getTime() + AUTHORIZATION_REQUEST_TTL_MS),
    answered: false,
    used: false,
  };
  await GetModel(OAuthAuthorizationModel).insert(authorization);
  const consent = new URL(CONSENT_PAGE_PATH, getClientBaseUrl());
  consent.searchParams.set(CONSENT_REQUEST_PARAM, String(authorization._id));
  return redirectTo(consent.href);
}
