import {
  Context,
  Controller,
  Get,
  HTTPResult,
  Post,
  ReadBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import {
  answerTokenRequest,
  AUTHORIZATION_SERVER_METADATA_PATH,
  AUTHORIZE_PATH,
  authorizationServerMetadata,
  isClientIdUrl,
  MCP_RESOURCE_PATH,
  noStore,
  OAUTH_ROUTE_PREFIX,
  oauthError,
  PROTECTED_RESOURCE_METADATA_PATH,
  protectedResourceMetadata,
  readForm,
  REGISTER_PATH,
  registerClient,
  REVOKE_PATH,
  revokeAgentCredential,
  startAuthorization,
  TOKEN_PATH,
} from "../../implementations/dms-auth/services";
import { getAuthConfig } from "../../config";
import { clientNetwork, resolveRequestClientIp } from "../../utils";
import { CallLimiter } from "../data";
import { JsonValueSchema } from "../json";

const HTTP_OK = 200;
const HTTP_TOO_MANY_REQUESTS = 429;
const MAX_REGISTRATION_BYTES = 16 * 1024;
const SECONDS_PER_HOUR = 3600;
const WELL_KNOWN = "/.well-known";

/** Registrations one address may make: 60 at once, then 60 an hour. */
const registrations = new CallLimiter({
  burst: 60,
  perSecond: 60 / SECONDS_PER_HOUR,
  maxKeys: 10_000,
});

/**
 * Authorizations naming a metadata document one address may start: 120 at
 * once, then 60 an hour, as registrations earn them back. Each may fetch a
 * document and keep its client.
 */
const documentAuthorizations = new CallLimiter({
  burst: 120,
  perSecond: 60 / SECONDS_PER_HOUR,
  maxKeys: 10_000,
});

/**
 * Authorizations of registered clients one address may start: 120 at once,
 * then 1 a second. Each keeps a request until its member answers or it expires.
 */
const registeredAuthorizations = new CallLimiter({
  burst: 120,
  perSecond: 1,
  maxKeys: 10_000,
});

const OAUTH_CALL_LIMIT = { burst: 60, perSecond: 1, maxKeys: 10_000 };
/** Token and revocation calls one address may make: 60 at once, then 1 a second. */
const tokenCalls = new CallLimiter(OAUTH_CALL_LIMIT);

function jsonOf(text: string): JsonValue | undefined {
  try {
    return JsonValueSchema.parse(JSON.parse(text));
  } catch {
    return undefined;
  }
}

function wellKnownPath(path: string): string {
  return path.slice(WELL_KNOWN.length + 1);
}

/**
 * What a call is counted under, as the sign-in throttle counts it: the
 * {@link clientNetwork} of the address `auth.clientIpHeader` gives, else of the
 * `trustedProxies` hops of `X-Forwarded-For`, else of the socket peer. Behind
 * the dashboard's server, each agent keeps a budget of its own.
 */
function addressOf(ctx: RequestContext): string {
  const { headers, socket } = ctx.rawRequest;
  return clientNetwork(
    resolveRequestClientIp(
      {
        socketAddress: socket.remoteAddress,
        forwardedFor: [headers["x-forwarded-for"]].flat().join(","),
        headers,
      },
      getAuthConfig(),
    ),
  );
}

function throttledBy(
  limiter: CallLimiter,
  ctx: RequestContext,
): HTTPResult | undefined {
  const waitMs = limiter.take(addressOf(ctx), Date.now());
  if (waitMs === 0) return undefined;
  const refusal = oauthError(
    HTTP_TOO_MANY_REQUESTS,
    "temporarily_unavailable",
    "Too many requests from this address",
  );
  refusal.addHeader("Retry-After", String(Math.ceil(waitMs / 1000)));
  return refusal;
}

/**
 * The discovery documents of `/dms/mcp`: its protected resource metadata
 * (RFC 9728), at the path-inserted URI and at the root, and the DMS's
 * authorization server metadata (RFC 8414).
 */
export class OAuthDiscoveryController extends Controller(WELL_KNOWN) {
  @Get(wellKnownPath(`${PROTECTED_RESOURCE_METADATA_PATH}${MCP_RESOURCE_PATH}`))
  resourceMetadata(): HTTPResult {
    return new HTTPResult(HTTP_OK, protectedResourceMetadata());
  }

  @Get(wellKnownPath(PROTECTED_RESOURCE_METADATA_PATH))
  rootResourceMetadata(): HTTPResult {
    return new HTTPResult(HTTP_OK, protectedResourceMetadata());
  }

  @Get(wellKnownPath(AUTHORIZATION_SERVER_METADATA_PATH))
  authorizationServerMetadata(): HTTPResult {
    return new HTTPResult(HTTP_OK, authorizationServerMetadata());
  }
}

/**
 * The OAuth endpoints MCP clients use to connect to `/dms/mcp` as a member:
 * dynamic registration, authorization, token and revocation.
 */
export class OAuthController extends Controller(OAUTH_ROUTE_PREFIX) {
  @Post(REGISTER_PATH)
  async register(@Context() ctx: RequestContext): Promise<HTTPResult> {
    const throttled = throttledBy(registrations, ctx);
    if (throttled) return throttled;
    const body = await ReadBody(ctx, MAX_REGISTRATION_BYTES);
    return registerClient(jsonOf(body.toString("utf8")));
  }

  /**
   * Starts an authorization, counted per address. One that names a metadata
   * document has a smaller budget of its own, because it may fetch the document
   * and keep its client as a registration does.
   */
  @Get(AUTHORIZE_PATH)
  async authorize(@Context() ctx: RequestContext): Promise<HTTPResult> {
    const clientIds = ctx.url.searchParams.getAll("client_id");
    const limiter = clientIds.some(isClientIdUrl)
      ? documentAuthorizations
      : registeredAuthorizations;
    const throttled = throttledBy(limiter, ctx);
    if (throttled) return throttled;
    return startAuthorization(ctx.url.searchParams);
  }

  @Post(TOKEN_PATH)
  async token(@Context() ctx: RequestContext): Promise<HTTPResult> {
    const throttled = throttledBy(tokenCalls, ctx);
    if (throttled) return throttled;
    return answerTokenRequest(await readForm(ctx));
  }

  /**
   * Revokes a token of the client (RFC 7009): a refresh token revokes its
   * whole connection. Answers 200 whatever the token was, as RFC 7009 §2.2 asks.
   */
  @Post(REVOKE_PATH)
  async revoke(@Context() ctx: RequestContext): Promise<HTTPResult> {
    const throttled = throttledBy(tokenCalls, ctx);
    if (throttled) return throttled;
    const form = await readForm(ctx);
    const token = form.get("token");
    const clientId = form.get("client_id");
    if (token !== undefined && clientId !== undefined) {
      await revokeAgentCredential(token, clientId);
    }
    return noStore(HTTP_OK, {});
  }
}
