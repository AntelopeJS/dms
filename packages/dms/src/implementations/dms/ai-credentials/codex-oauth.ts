import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { AiCredentialRefusal } from "./errors";
import type { CodexPayload } from "./payloads";

const AUTHORIZE_URL = "https://auth.openai.com/oauth/authorize";
const TOKEN_URL = "https://auth.openai.com/oauth/token";
const CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";

/** The page the Codex CLI redirects to: the member's browser fails to load it, and they paste its address back. */
export const CODEX_REDIRECT_URI = "http://localhost:1455/auth/callback";

const SCOPE = "openid profile email offline_access";
const REFRESH_SCOPE = "openid profile email";
const RANDOM_BYTES = 32;
const MS_PER_SECOND = 1000;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const AUTH_CLAIM = "https://api.openai.com/auth";

const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().optional(),
  expires_in: z.number().positive().optional(),
});

/** A Codex sign-in begun: the address the member opens, and what the DMS keeps to finish it. */
export interface CodexAuthorization {
  url: string;
  state: string;
  verifier: string;
}

/** The answer of the token endpoint to a refresh the member must redo, or that failed. */
export type RefreshOutcome =
  | { status: "refreshed"; tokens: CodexPayload }
  | { status: "revoked" }
  | { status: "failed" };

function base64url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

/** The PKCE (S256) authorization address of a sign-in with this verifier and state. */
export function authorizationUrl(state: string, verifier: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: CODEX_REDIRECT_URI,
    scope: SCOPE,
    code_challenge: base64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    id_token_add_organizations: "true",
    codex_cli_simplified_flow: "true",
    state,
  }).toString();
  return url.toString();
}

/** A fresh PKCE (S256) authorization request, with the verifier and state it needs. */
export function createAuthorization(): CodexAuthorization {
  const verifier = base64url(randomBytes(RANDOM_BYTES));
  const state = base64url(randomBytes(RANDOM_BYTES));
  return { url: authorizationUrl(state, verifier), state, verifier };
}

const JwtClaimsSchema = z.looseObject({
  exp: z.number().optional(),
  [AUTH_CLAIM]: z
    .looseObject({ chatgpt_account_id: z.string().optional() })
    .optional(),
});

function claimsOf(jwt: string | undefined) {
  const part = jwt?.split(".")[1];
  if (part === undefined) return undefined;
  try {
    const parsed = JwtClaimsSchema.safeParse(
      JSON.parse(Buffer.from(part, "base64url").toString("utf8")),
    );
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function expiryOf(
  response: z.infer<typeof TokenResponseSchema>,
  now: number,
): number | undefined {
  if (response.expires_in !== undefined) {
    return now + response.expires_in * MS_PER_SECOND;
  }
  const exp = claimsOf(response.access_token)?.exp;
  return exp === undefined ? undefined : exp * MS_PER_SECOND;
}

async function readTokens(
  response: Response,
  previous: CodexPayload | undefined,
): Promise<CodexPayload | undefined> {
  if (!response.ok) return undefined;
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return undefined;
  }
  const parsed = TokenResponseSchema.safeParse(body);
  if (!parsed.success) return undefined;
  const refreshToken = parsed.data.refresh_token ?? previous?.refreshToken;
  const expiresAt = expiryOf(parsed.data, Date.now());
  if (refreshToken === undefined || expiresAt === undefined) return undefined;
  const idToken = parsed.data.id_token ?? previous?.idToken;
  return {
    accessToken: parsed.data.access_token,
    refreshToken,
    idToken,
    expiresAt,
    accountId:
      claimsOf(idToken)?.[AUTH_CLAIM]?.chatgpt_account_id ??
      previous?.accountId,
  };
}

/**
 * Exchanges the authorization code the member pasted back.
 *
 * @throws AiCredentialRefusal when the endpoint refuses the code or answers no usable tokens
 */
export async function exchangeCode(
  fetchImpl: typeof fetch,
  code: string,
  verifier: string,
): Promise<CodexPayload> {
  const refusal = new AiCredentialRefusal(
    "exchange-failed",
    "OpenAI refused the sign-in. Start it again.",
  );
  let response: Response;
  try {
    response = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: CODEX_REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: verifier,
      }),
    });
  } catch {
    throw refusal;
  }
  const tokens = await readTokens(response, undefined);
  if (tokens === undefined) throw refusal;
  return tokens;
}

/** Trades the refresh token for new tokens. A 400 or 401 means the member must sign in again. */
export async function refreshTokens(
  fetchImpl: typeof fetch,
  previous: CodexPayload,
): Promise<RefreshOutcome> {
  let response: Response;
  try {
    response = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: previous.refreshToken,
        scope: REFRESH_SCOPE,
      }),
    });
  } catch {
    return { status: "failed" };
  }
  if (
    response.status === HTTP_BAD_REQUEST ||
    response.status === HTTP_UNAUTHORIZED
  ) {
    return { status: "revoked" };
  }
  const tokens = await readTokens(response, previous);
  return tokens === undefined
    ? { status: "failed" }
    : { status: "refreshed", tokens };
}
