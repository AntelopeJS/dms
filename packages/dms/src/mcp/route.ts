import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  Context,
  Controller,
  HTTPResult,
  IsHTTPResult,
  Parameter,
  Post,
  ReadBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { narrowedAccess } from "./access";
import { answerElicitation } from "./actions/elicitation";
import {
  MCP_CLIENT_ACCESS_HEADER,
  MCP_CLIENT_CAPABILITIES_HEADER,
  MCP_CLIENT_HEADER,
  MCP_SESSION_HEADER,
  McpClientSchema,
  declaresElicitation,
} from "./bridge";
import { getConfig } from "../config";
import {
  DatabaseUnavailable,
  memberTokenAuthenticator,
  touchAgentConnection,
} from "../implementations/dms-auth/services";
import { isLoopbackUrl } from "./backend-url";
import {
  CallLimiter,
  MEMBER_CALL_BURST,
  MEMBER_CALL_KEYS,
  MEMBER_CALLS_PER_SECOND,
} from "./data";
import { acceptsEventStream, streamedAnswer } from "./event-stream";
import { JsonObjectSchema, JsonValueSchema } from "./json";
import type { McpMember } from "./member";
import { answerMcpMessage, type McpSession } from "./protocol";
import { sessionCapabilities } from "./session-capabilities";
import { ACTION_TOOLS } from "./tools/actions";
import { DATA_TOOLS } from "./tools/data";
import { unauthorizedWithChallenge } from "./oauth/challenge";

const MEMBER_TOOLS = [...DATA_TOOLS, ...ACTION_TOOLS];

const CONTROLLER_LOCATION = "/dms";
const HANDLER_LOCATION = "mcp";

export const MCP_ROUTE_PATH = `${CONTROLLER_LOCATION}/${HANDLER_LOCATION}`;

const MAX_BODY_BYTES = 1024 * 1024;
const TOKEN_BYTES = 32;
const BEARER_SCHEME = /^Bearer\s+(\S+)$/i;
const IPV4_MAPPED_PREFIX = "::ffff:";
const LOOPBACK_IPV6 = "::1";
/** The whole `127.0.0.0/8` range, plain or IPv4-mapped (Debian names the host `127.0.1.1`). */
const LOOPBACK_IPV4_PREFIXES = ["127.", "::ffff:127."];
const FORWARDING_HEADERS = [
  "x-forwarded-for",
  "forwarded",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "via",
  "true-client-ip",
  "cf-connecting-ip",
];

const HTTP_OK = 200;
const HTTP_ACCEPTED = 202;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
/** A member call that arrived on no TCP address: its tools would have no origin to read from. */
const HTTP_MISDIRECTED = 421;
const HTTP_TOO_MANY_REQUESTS = 429;
const MS_PER_SECOND = 1000;
const MEMBER_KEY_SEPARATOR = "\u0000";
const JSON_RPC_PARSE_ERROR = -32700;
/** The header a server names the session it assigned in, as Streamable HTTP defines it. */
const ASSIGNED_SESSION_HEADER = "Mcp-Session-Id";

const InitializeMessageSchema = z.object({ method: z.literal("initialize") });
const ClientResponseSchema = z.union([
  z
    .object({
      jsonrpc: z.literal("2.0"),
      id: z.union([z.string(), z.number()]),
      result: JsonObjectSchema,
    })
    .strict(),
  z
    .object({
      jsonrpc: z.literal("2.0"),
      id: z.union([z.string(), z.number()]),
      error: JsonObjectSchema,
    })
    .strict(),
]);

type LocalSession = Extract<McpSession, { access: unknown }>;

interface ServedSession {
  session: LocalSession;
  token: Buffer;
}

let served: ServedSession | undefined;
let warnedBackendUrl: string | undefined;

const memberCalls = new CallLimiter({
  burst: MEMBER_CALL_BURST,
  perSecond: MEMBER_CALLS_PER_SECOND,
  maxKeys: MEMBER_CALL_KEYS,
});

export function serveMcpSession(session: LocalSession): string {
  const token = randomBytes(TOKEN_BYTES).toString("hex");
  served = { session, token: Buffer.from(token) };
  return token;
}

/**
 * Stops serving the local process's session: its token is refused from now
 * on, while member tokens keep being served.
 */
export function stopServingMcpSession(): void {
  served = undefined;
}

function isDirectLocalCall(request: IncomingMessage): boolean {
  if (FORWARDING_HEADERS.some((name) => request.headers[name] !== undefined)) {
    return false;
  }
  const address = request.socket.remoteAddress ?? "";
  return (
    address === LOOPBACK_IPV6 ||
    LOOPBACK_IPV4_PREFIXES.some((prefix) => address.startsWith(prefix))
  );
}

function bearerOf(authorization: string | undefined): string | undefined {
  return authorization?.match(BEARER_SCHEME)?.[1];
}

function holdsToken(bearer: string | undefined, token: Buffer): boolean {
  if (bearer === undefined) return false;
  const presented = Buffer.from(bearer);
  return presented.length === token.length && timingSafeEqual(presented, token);
}

function warnIgnoredBackendUrl(backendUrl: string): void {
  if (warnedBackendUrl === backendUrl) return;
  warnedBackendUrl = backendUrl;
  Logging.Warn(
    `[DMS] mcp.backendUrl (${backendUrl}) is not on this machine, so the MCP data tools ignore it and call the DMS on the address each member call arrives on: they send a member's credential only to this machine. Set it to a loopback URL, or remove it.`,
  );
}

function configuredBackendOrigin(): string | undefined {
  const backendUrl = getConfig().mcp?.backendUrl;
  if (backendUrl === undefined) return undefined;
  if (isLoopbackUrl(backendUrl)) return new URL(backendUrl).origin;
  warnIgnoredBackendUrl(backendUrl);
  return undefined;
}

/**
 * The origin of the backend a member's tools call the DMS's routes on, and the
 * only one the member's credential is sent to: `mcp.backendUrl` when it is set
 * on this machine, else the address of the socket that received the request,
 * with one warning per value that names a `mcp.backendUrl` it ignores. None
 * for a request that arrived on no TCP address, such as a unix socket,
 * without `mcp.backendUrl`.
 */
export function receivingOrigin(request: IncomingMessage): string | undefined {
  const configured = configuredBackendOrigin();
  if (configured !== undefined) return configured;
  const { localAddress, localPort } = request.socket;
  if (localAddress === undefined || localPort === undefined) return undefined;
  const protocol =
    "encrypted" in request.socket && request.socket.encrypted === true
      ? "https"
      : "http";
  const address = localAddress.replace(IPV4_MAPPED_PREFIX, "");
  const host = address.includes(":") ? `[${address}]` : address;
  return `${protocol}://${host}:${localPort}`;
}

/**
 * The member a token names, a 401 for a token that does not hold, or the 503
 * the database answers when it cannot be read to verify it.
 */
async function memberOf(
  token: string,
  origin: string,
): Promise<McpMember | HTTPResult> {
  try {
    const principal = await memberTokenAuthenticator.authenticate(token);
    return { ...principal, origin };
  } catch (error: unknown) {
    if (error instanceof DatabaseUnavailable) return error;
    return unauthorizedWithChallenge(true);
  }
}

/** The key a member's calls are counted under: their agent connection, else the member in the tenant. */
function callKeyOf(member: McpMember): string {
  const { binding } = member;
  if (binding.kind === "connection") return binding.connectionId;
  return [String(member.user._id), member.tenantId].join(MEMBER_KEY_SEPARATOR);
}

/**
 * A 429 for a member past their call budget, with when to call again; none
 * for a call within it. An agent connection has a budget of its own.
 */
function throttled(member: McpMember): HTTPResult | undefined {
  const waitMs = memberCalls.take(callKeyOf(member), Date.now());
  if (waitMs === 0) return undefined;
  const retryAfterSeconds = Math.ceil(waitMs / MS_PER_SECOND);
  const refusal = new HTTPResult(HTTP_TOO_MANY_REQUESTS, {
    error: "rate_limited",
    retryAfterSeconds,
  });
  refusal.addHeader("Retry-After", String(retryAfterSeconds));
  return refusal;
}

/**
 * The session a request runs as: a member's, from a member token, from any
 * address and whether or not the builder MCP is served, within their call
 * budget; else the local process's, from its token, on a direct loopback call
 * only. A request with no bearer is told where to authorize (RFC 9728 §5.1).
 */
async function sessionOf(
  request: IncomingMessage,
  authorization: string | undefined,
  requestedAccess: string | undefined,
): Promise<McpSession | HTTPResult> {
  const bearer = bearerOf(authorization);
  if (bearer !== undefined && memberTokenAuthenticator.recognizes(bearer)) {
    const origin = receivingOrigin(request);
    if (origin === undefined) {
      return new HTTPResult(HTTP_MISDIRECTED, { error: "no_tcp_origin" });
    }
    const member = await memberOf(bearer, origin);
    if (IsHTTPResult(member)) return member;
    if (member.binding.kind === "connection") {
      touchAgentConnection(member.binding.connectionId);
    }
    return throttled(member) ?? { member, tools: MEMBER_TOOLS };
  }
  if (bearer === undefined) return unauthorizedWithChallenge(false);
  if (!isDirectLocalCall(request)) {
    return new HTTPResult(HTTP_FORBIDDEN, { error: "forbidden" });
  }
  const current = served;
  if (current === undefined || !holdsToken(bearer, current.token)) {
    return new HTTPResult(HTTP_UNAUTHORIZED, { error: "unauthorized" });
  }
  return {
    ...current.session,
    access: narrowedAccess(current.session.access, requestedAccess),
  };
}

function parseMessage(body: Buffer): JsonValue | undefined {
  try {
    return JsonValueSchema.parse(JSON.parse(body.toString("utf8")));
  } catch {
    return undefined;
  }
}

const PARSE_ERROR = {
  jsonrpc: "2.0",
  id: null,
  error: { code: JSON_RPC_PARSE_ERROR, message: "Parse error" },
};

function closedSignal(ctx: RequestContext): AbortSignal {
  const closed = new AbortController();
  ctx.rawResponse.once("close", () => closed.abort());
  return closed.signal;
}

export class McpController extends Controller(CONTROLLER_LOCATION) {
  @Post(HANDLER_LOCATION)
  async answer(
    @Context() ctx: RequestContext,
    @Parameter("authorization", "header") authorization: string | undefined,
    @Parameter(MCP_SESSION_HEADER, "header") sessionId: string | undefined,
    @Parameter(MCP_CLIENT_HEADER, "header") client: string | undefined,
    @Parameter(MCP_CLIENT_ACCESS_HEADER, "header")
    requestedAccess: string | undefined,
  ): Promise<HTTPResult> {
    const session = await sessionOf(
      ctx.rawRequest,
      authorization,
      requestedAccess,
    );
    if (IsHTTPResult(session)) return session;
    const message = parseMessage(await ReadBody(ctx, MAX_BODY_BYTES));
    if (message === undefined) {
      return new HTTPResult(HTTP_BAD_REQUEST, PARSE_ERROR);
    }
    if (!("member" in session)) {
      const answer = await answerMcpMessage(
        session,
        message,
        sessionId,
        McpClientSchema.safeParse(client).data,
      );
      return answer === undefined
        ? new HTTPResult(HTTP_ACCEPTED)
        : new HTTPResult(HTTP_OK, answer);
    }
    const { member } = session;
    if (ClientResponseSchema.safeParse(message).success) {
      return new HTTPResult(await answerElicitation(member, message));
    }
    const assigned =
      sessionId === undefined &&
      InitializeMessageSchema.safeParse(message).success
        ? randomUUID()
        : undefined;
    const memberSessionId = sessionId ?? assigned;
    const canElicit =
      acceptsEventStream(ctx.rawRequest.headers.accept) &&
      (declaresElicitation(
        ctx.rawRequest.headers[MCP_CLIENT_CAPABILITIES_HEADER],
      ) ||
        sessionCapabilities.elicits(member, memberSessionId));
    const result = await streamedAnswer(
      (channel) =>
        answerMcpMessage(
          session,
          message,
          memberSessionId,
          McpClientSchema.safeParse(client).data,
          channel,
        ),
      { canElicit, signal: closedSignal(ctx) },
    );
    if (assigned !== undefined) {
      result.addHeader(ASSIGNED_SESSION_HEADER, assigned);
    }
    return result;
  }
}
