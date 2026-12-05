import {
  type HTTPBody,
  HTTPResult,
  ReadBody,
  type RequestContext,
} from "@antelopejs/interface-api";

const MAX_BODY_BYTES = 64 * 1024;
const HTTP_FOUND = 302;
const NO_STORE_HEADERS = { "Cache-Control": "no-store", Pragma: "no-cache" };

/** The OAuth error codes the DMS answers (RFC 6749 §4.1.2.1, §5.2; RFC 7591 §3.2.2; RFC 8707 §2). */
export type OAuthErrorCode =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "invalid_scope"
  | "invalid_target"
  | "unauthorized_client"
  | "unsupported_grant_type"
  | "unsupported_response_type"
  | "access_denied"
  | "invalid_redirect_uri"
  | "invalid_client_metadata"
  | "temporarily_unavailable";

/** A JSON answer no cache keeps: every OAuth answer that carries a credential or an error. */
export function noStore(status: number, body: HTTPBody): HTTPResult {
  return HTTPResult.withHeaders(new HTTPResult(status, body), NO_STORE_HEADERS);
}

/** An OAuth error, as the token, registration and revocation endpoints answer it. */
export function oauthError(
  status: number,
  error: OAuthErrorCode,
  description: string,
): HTTPResult {
  return noStore(status, { error, error_description: description });
}

/** A redirect of the browser to `location`. */
export function redirectTo(location: string): HTTPResult {
  const result = new HTTPResult(HTTP_FOUND);
  result.addHeader("Location", location);
  result.addHeader("Cache-Control", "no-store");
  return result;
}

/**
 * The request's form fields, from the `application/x-www-form-urlencoded`
 * body OAuth sends them in (RFC 6749 §3.2). A field sent twice is dropped.
 */
export async function readForm(
  ctx: RequestContext,
): Promise<Map<string, string>> {
  const params = new URLSearchParams(
    (await ReadBody(ctx, MAX_BODY_BYTES)).toString("utf8"),
  );
  const fields = new Map<string, string>();
  for (const key of new Set(params.keys())) {
    const [value, ...others] = params.getAll(key);
    if (value !== undefined && others.length === 0) fields.set(key, value);
  }
  return fields;
}
