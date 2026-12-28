import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import {
  Context,
  Controller,
  Delete,
  Get,
  HTTPResult,
  IsHTTPResult,
  Parameter,
  Post,
  ReadBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { memberMcpServed } from "../config";
import { narrowedAccess } from "./access";
import { mayRead } from "./actions/availability";
import { answerElicitation } from "./actions/elicitation";
import {
  MCP_CLIENT_ACCESS_HEADER,
  MCP_CLIENT_CAPABILITIES_HEADER,
  MCP_CLIENT_HEADER,
  MCP_SESSION_HEADER,
  McpClientSchema,
  declaresCapability,
  ELICITATION_CAPABILITY,
  USER_CONTENT_CAPABILITY,
} from "./bridge";
import {
  DatabaseUnavailable,
  memberTokenAuthenticator,
  touchAgentConnection,
} from "../implementations/dms-auth/services";
import {
  CallLimiter,
  MEMBER_CALL_BURST,
  MEMBER_CALL_KEYS,
  MEMBER_CALLS_PER_SECOND,
} from "./data";
import { acceptsEventStream, streamedAnswer } from "./event-stream";
import { JsonObjectSchema, JsonValueSchema } from "./json";
import type { McpMember } from "./member";
import { receivingOrigin } from "./origin";
import { answerMcpMessage, type McpSession } from "./protocol";
import { sessionCapabilities } from "./session-capabilities";
import { ACTION_TOOLS } from "./tools/actions";
import { DATA_TOOLS } from "./tools/data";
import { unauthorizedWithChallenge } from "./oauth/challenge";

export { receivingOrigin } from "./origin";
const MEMBER_TOOLS = [...DATA_TOOLS, ...ACTION_TOOLS];

const CONTROLLER_LOCATION = "/dms";
const HANDLER_LOCATION = "mcp";

export const MCP_ROUTE_PATH = `${CONTROLLER_LOCATION}/${HANDLER_LOCATION}`;

const MAX_BODY_BYTES = 1024 * 1024;
const TOKEN_BYTES = 32;
const BEARER_SCHEME = /^Bearer\s+(\S+)$/i;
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
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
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
 * A 429 for a member whose `calls` go past their call budget, with when to
 * call again; none for calls within it. An agent connection has a budget of
 * its own.
 */
function throttled(member: McpMember, calls = 1): HTTPResult | undefined {
  const key = callKeyOf(member);
  let waitMs = 0;
  for (let call = 0; call < calls && waitMs === 0; call += 1) {
    waitMs = memberCalls.take(key, Date.now());
  }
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
 * address and whether or not the builder MCP is served, while the Read
 * capability is on and the member holds "Read through an AI agent", within
 * their call budget; else the local process's, from its token, on a direct
 * loopback call only. A request with no bearer is told where to authorize
 * (RFC 9728 §5.1) while members are served.
 */
async function sessionOf(
  request: IncomingMessage,
  authorization: string | undefined,
  requestedAccess: string | undefined,
): Promise<McpSession | HTTPResult> {
  const bearer = bearerOf(authorization);
  if (bearer !== undefined && memberTokenAuthenticator.recognizes(bearer)) {
    if (!memberMcpServed()) {
      return new HTTPResult(HTTP_NOT_FOUND, { error: "not_found" });
    }
    const origin = receivingOrigin(request);
    if (origin === undefined) {
      return new HTTPResult(HTTP_MISDIRECTED, { error: "no_tcp_origin" });
    }
    const member = await memberOf(bearer, origin);
    if (IsHTTPResult(member)) return member;
    if (!(await mayRead(member))) {
      return new HTTPResult(HTTP_FORBIDDEN, { error: "read_not_permitted" });
    }
    if (member.binding.kind === "connection") {
      touchAgentConnection(member.binding.connectionId);
    }
    return throttled(member) ?? { member, tools: MEMBER_TOOLS };
  }
  if (bearer === undefined) {
    return memberMcpServed()
      ? unauthorizedWithChallenge(false)
      : new HTTPResult(HTTP_UNAUTHORIZED, { error: "unauthorized" });
  }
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
  /**
   * Streamable HTTP asks for a 405 from a server that opens no stream of its
   * own and ends no session: a 404 tells the client its session is gone.
   */
  @Get(HANDLER_LOCATION)
  @Delete(HANDLER_LOCATION)
  refuseMethod(): HTTPResult {
    const refusal = new HTTPResult(HTTP_METHOD_NOT_ALLOWED, {
      error: "method_not_allowed",
    });
    refusal.addHeader("Allow", "POST");
    return refusal;
  }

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
    if (Array.isArray(message)) {
      const refusal = throttled(member, message.length - 1);
      if (refusal !== undefined) return refusal;
    }
    if (ClientResponseSchema.safeParse(message).success) {
      return new HTTPResult(await answerElicitation(member, message));
    }
    const assigned =
      sessionId === undefined &&
      InitializeMessageSchema.safeParse(message).success
        ? randomUUID()
        : undefined;
    const memberSessionId = sessionId ?? assigned;
    const declared = ctx.rawRequest.headers[MCP_CLIENT_CAPABILITIES_HEADER];
    const canStream = acceptsEventStream(ctx.rawRequest.headers.accept);
    const canElicit =
      canStream &&
      (declaresCapability(declared, ELICITATION_CAPABILITY) ||
        sessionCapabilities.elicits(member, memberSessionId));
    const showsUserContent = declaresCapability(
      declared,
      USER_CONTENT_CAPABILITY,
    );
    const result = await streamedAnswer(
      (channel) =>
        answerMcpMessage(
          session,
          message,
          memberSessionId,
          McpClientSchema.safeParse(client).data,
          channel,
        ),
      { canElicit, canStream, showsUserContent, signal: closedSignal(ctx) },
    );
    if (assigned !== undefined) {
      result.addHeader(ASSIGNED_SESSION_HEADER, assigned);
    }
    return result;
  }
}
