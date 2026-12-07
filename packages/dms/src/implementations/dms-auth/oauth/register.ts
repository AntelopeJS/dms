import { randomUUID } from "node:crypto";
import type { HTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { OAuthClientModel } from "../../../db/models";
import type { OAuthClient } from "../../../db/tables";
import { noStore, oauthError } from "./http";
import { isAllowedRedirectUri } from "./redirect-uri";

const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
/** The most redirect URIs a client may register. */
export const MAX_REDIRECT_URIS = 10;
const MAX_CLIENT_NAME_LENGTH = 100;
/** The name a client that sent none is shown under. */
export const UNNAMED_CLIENT = "Unnamed agent";
const SUPPORTED_GRANTS = ["authorization_code", "refresh_token"];
const CONTROL_CHARACTERS = /[\p{Cc}\p{Cf}]/gu;

const RegistrationSchema = z.object({
  redirect_uris: z.array(z.string()).min(1).max(MAX_REDIRECT_URIS),
  client_name: z.string().optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
});

/** The name the member is shown: the client's, without control characters, trimmed and capped. */
export function displayedClientName(name: string | undefined): string {
  const cleaned = (name ?? "")
    .replace(CONTROL_CHARACTERS, "")
    .trim()
    .slice(0, MAX_CLIENT_NAME_LENGTH);
  return cleaned === "" ? UNNAMED_CLIENT : cleaned;
}

function refusedMetadata(
  request: z.infer<typeof RegistrationSchema>,
): string | undefined {
  if (request.grant_types?.some((grant) => !SUPPORTED_GRANTS.includes(grant))) {
    return `grant_types may only hold ${SUPPORTED_GRANTS.join(" and ")}`;
  }
  if (request.response_types?.some((type) => type !== "code")) {
    return "response_types may only hold code";
  }
  return undefined;
}

/**
 * Registers a public client (RFC 7591 §3): whatever authentication method it
 * asks for, it gets `none` and no secret, and PKCE protects its codes. Its
 * redirect URIs must be `https`, loopback `http` or a private-use scheme.
 */
export async function registerClient(
  body: JsonValue | undefined,
  now = new Date(),
): Promise<HTTPResult> {
  const parsed = RegistrationSchema.safeParse(body);
  if (!parsed.success) {
    return oauthError(
      HTTP_BAD_REQUEST,
      "invalid_client_metadata",
      "redirect_uris must list 1 to 10 URIs",
    );
  }
  const refused = refusedMetadata(parsed.data);
  if (refused !== undefined) {
    return oauthError(HTTP_BAD_REQUEST, "invalid_client_metadata", refused);
  }
  const redirectUris = parsed.data.redirect_uris;
  const invalid = redirectUris.find((uri) => !isAllowedRedirectUri(uri));
  if (invalid !== undefined) {
    return oauthError(
      HTTP_BAD_REQUEST,
      "invalid_redirect_uri",
      "A redirect URI must be https, http on localhost, or a private-use scheme, without a fragment",
    );
  }
  const clientId = randomUUID();
  const clientName = displayedClientName(parsed.data.client_name);
  const client: Partial<OAuthClient> = {
    _id: clientId,
    clientName,
    redirectUris,
    createdAt: now,
    lastUsedAt: now,
  };
  await GetModel(OAuthClientModel).insert(client);
  return noStore(HTTP_CREATED, {
    client_id: clientId,
    client_id_issued_at: Math.floor(now.getTime() / 1000),
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: SUPPORTED_GRANTS,
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  });
}
