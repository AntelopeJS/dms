import { createHash, randomBytes } from "node:crypto";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import { clientOf, type Person } from "./data-tools";
import { createClient } from "./http";

export const REDIRECT_URI = "http://127.0.0.1:43123/callback";
export const OAUTH_REGISTER = "/dms/oauth/register";
export const OAUTH_AUTHORIZE = "/dms/oauth/authorize";
export const OAUTH_TOKEN = "/dms/oauth/token";
export const OAUTH_REVOKE = "/dms/oauth/revoke";
export const CONSENT_ROUTE = pageRoutePath("/settings/user/agent-consent");
export const MY_CONNECTIONS = pageRoutePath(
  "/settings/user/connected-agents",
  "/connections",
);
export const WORKSPACE_CONNECTIONS = pageRoutePath(
  "/settings/workspace/agent-connections",
  "/connections",
);

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_FOUND = 302;

const RegisteredSchema = z.object({ client_id: z.string() });
const TokensSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  token_type: z.literal("Bearer"),
  expires_in: z.number(),
  scope: z.string(),
});
const AnswerSchema = z.object({ redirectTo: z.string() });

export type IssuedTokens = z.infer<typeof TokensSchema>;

/** A PKCE pair: the verifier the client keeps, the S256 challenge it sends. */
export function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

/** Registers a client as Claude Code does, and answers its `client_id`. */
export async function registerAgent(
  clientName = "Claude Code (dms)",
  redirectUris: string[] = [REDIRECT_URI],
): Promise<string> {
  const response = await createClient().post(OAUTH_REGISTER, {
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  });
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_CREATED);
  return RegisteredSchema.parse(response.data).client_id;
}

/** What an authorization request sends, every field overridable. */
export function authorizationQuery(
  clientId: string,
  challenge: string,
  overrides: Record<string, string | undefined> = {},
): Record<string, string> {
  const query = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "state-1",
    scope: "read",
    ...overrides,
  };
  return Object.fromEntries(
    Object.entries(query).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

/** Sends the authorization request, following no redirect. */
export function authorize(query: Record<string, string>) {
  return createClient().get(OAUTH_AUTHORIZE, {
    params: query,
    maxRedirects: 0,
  });
}

/** Sends the authorization request of `clientId` with a fresh PKCE challenge. */
export function authorizeClient(
  clientId: string,
  overrides: Record<string, string | undefined> = {},
) {
  return authorize(
    authorizationQuery(clientId, pkcePair().challenge, overrides),
  );
}

/** The consent request id the authorization endpoint sent the browser to. */
export async function consentRequestOf(
  query: Record<string, string>,
): Promise<string> {
  const response = await authorize(query);
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_FOUND);
  const location = new URL(z.string().parse(response.headers.location));
  expect(location.pathname).to.equal("/settings/user/agent-consent");
  return z.string().parse(location.searchParams.get("request"));
}

/** The member approves the request in a workspace at a scope; answers where the browser goes. */
export function approveAs(
  person: Person,
  requestId: string,
  approval: { tenantId: string; scope: "read" | "read-write" },
) {
  return clientOf(person).post(
    `${CONSENT_ROUTE}/requests/${requestId}/approve`,
    approval,
  );
}

/** The authorization response's parameters, from the URL the browser is sent to. */
export function responseParams(answer: unknown): URLSearchParams {
  return new URL(AnswerSchema.parse(answer).redirectTo).searchParams;
}

/** Sends a form to the token endpoint. */
export function tokenRequest(form: Record<string, string> | URLSearchParams) {
  return createClient().post(OAUTH_TOKEN, new URLSearchParams(form), {
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
}

export function parseTokens(data: unknown): IssuedTokens {
  return TokensSchema.parse(data);
}

/**
 * Runs the code flow of the client `clientId` for `person` in their tenant:
 * authorization, consent at `scope`, code exchange. Answers its tokens.
 */
export async function connectAs(
  person: Person,
  clientId: string,
  scope: "read" | "read-write" = "read",
  requested = "read",
): Promise<IssuedTokens> {
  const { verifier, challenge } = pkcePair();
  const requestId = await consentRequestOf(
    authorizationQuery(clientId, challenge, { scope: requested }),
  );
  const approved = await approveAs(person, requestId, {
    tenantId: person.tenantId,
    scope,
  });
  expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
  const exchanged = await tokenRequest({
    grant_type: "authorization_code",
    code: z.string().parse(responseParams(approved.data).get("code")),
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
  });
  expect(exchanged.status, JSON.stringify(exchanged.data)).to.equal(HTTP_OK);
  return parseTokens(exchanged.data);
}

/**
 * Runs the whole code flow for `person` in their tenant: registration,
 * authorization, consent at `scope`, code exchange. Answers the client and
 * its tokens.
 */
export async function connectAgent(
  person: Person,
  scope: "read" | "read-write" = "read",
  requested = "read",
): Promise<{ clientId: string; tokens: IssuedTokens }> {
  const clientId = await registerAgent();
  return {
    clientId,
    tokens: await connectAs(person, clientId, scope, requested),
  };
}

/** Refreshes the client's tokens. */
export function refreshTokens(
  clientId: string,
  refreshToken: string,
  scope?: string,
) {
  const form = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId,
  });
  if (scope !== undefined) form.set("scope", scope);
  return tokenRequest(form);
}
