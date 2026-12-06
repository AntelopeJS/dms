import { z } from "zod";
import { displayedClientName, MAX_REDIRECT_URIS } from "./register";
import { isAllowedRedirectUri } from "./redirect-uri";

/** What a client metadata document says about the client, once it passed every rule. */
export interface DocumentMetadata {
  clientName: string;
  redirectUris: string[];
}

/** A valid document's metadata, or the rule a document broke. */
export type DocumentValidation =
  | { valid: true; metadata: DocumentMetadata }
  | { valid: false; refusal: string };

/** The refusal of a document served with a body that is not JSON. */
export const NOT_JSON = "The client's metadata document is not JSON";
const SECRET_MEMBERS = ["client_secret", "client_secret_expires_at"];
const NO_AUTHENTICATION = "none";

const DocumentSchema = z.looseObject({
  client_id: z.string(),
  client_name: z.string().optional(),
  redirect_uris: z.array(z.string()).optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
  token_endpoint_auth_method: z.string().optional(),
  token_endpoint_auth_methods_supported: z.array(z.string()).optional(),
});

type Document = z.infer<typeof DocumentSchema>;

function refused(refusal: string): DocumentValidation {
  return { valid: false, refusal };
}

/** The body read as client metadata, or undefined when it is not JSON. */
function documentOf(body: string) {
  try {
    return DocumentSchema.safeParse(JSON.parse(body));
  } catch {
    return undefined;
  }
}

/**
 * The authentication methods the document allows (CIMD §5):
 * `token_endpoint_auth_methods_supported`, else `token_endpoint_auth_method`,
 * else `none`.
 */
function authenticationMethodsOf(document: Document): string[] {
  const supported = document.token_endpoint_auth_methods_supported;
  if (supported !== undefined) return supported;
  const method = document.token_endpoint_auth_method;
  return [method ?? NO_AUTHENTICATION];
}

/** What the document gets wrong about the code flow the DMS serves, if anything. */
function flowRefusal(document: Document): string | undefined {
  if (!authenticationMethodsOf(document).includes(NO_AUTHENTICATION)) {
    return "The client's metadata document must allow token_endpoint_auth_method none: the DMS serves public clients only";
  }
  if (
    document.grant_types !== undefined &&
    !document.grant_types.includes("authorization_code")
  ) {
    return "The client's metadata document must list authorization_code in grant_types";
  }
  if (
    document.response_types !== undefined &&
    !document.response_types.includes("code")
  ) {
    return "The client's metadata document must list code in response_types";
  }
  return undefined;
}

/**
 * Checks a fetched document's body (CIMD §4, §5, §6): a JSON object whose
 * `client_id` is exactly the URL it was fetched from, with no client secret,
 * which allows `none` as its authentication, the code flow, and at least one
 * redirect URI a client may register. The redirect URIs the DMS would refuse
 * at registration are dropped.
 */
export function validateMetadataDocument(
  clientId: string,
  body: string,
): DocumentValidation {
  const parsed = documentOf(body);
  if (parsed === undefined) {
    return refused(NOT_JSON);
  }
  if (!parsed.success) {
    const member = parsed.error.issues[0]?.path.join(".") ?? "";
    return refused(
      `The client's metadata document is not valid client metadata: check ${member === "" ? "that it is a JSON object" : member}`,
    );
  }
  if (parsed.data.client_id !== clientId) {
    return refused(
      "The client's metadata document must hold a client_id equal to the URL it is served from",
    );
  }
  if (SECRET_MEMBERS.some((name) => Object.hasOwn(parsed.data, name))) {
    return refused(
      "The client's metadata document must not contain client_secret or client_secret_expires_at",
    );
  }
  const flow = flowRefusal(parsed.data);
  if (flow !== undefined) return refused(flow);
  const redirectUris = (parsed.data.redirect_uris ?? [])
    .filter(isAllowedRedirectUri)
    .slice(0, MAX_REDIRECT_URIS);
  if (redirectUris.length === 0) {
    return refused(
      "The client's metadata document must list in redirect_uris at least one https URI, loopback http URI or private-use scheme URI, without a fragment",
    );
  }
  return {
    valid: true,
    metadata: {
      clientName: displayedClientName(parsed.data.client_name),
      redirectUris,
    },
  };
}
