import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import {
  Context,
  Controller,
  HTTPResult,
  Parameter,
  Post,
  ReadBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { narrowedAccess } from "./access";
import {
  MCP_CLIENT_ACCESS_HEADER,
  MCP_CLIENT_HEADER,
  MCP_SESSION_HEADER,
  McpClientSchema,
} from "./bridge";
import {
  MEMBER_TOKEN_PREFIX,
  memberTokenAuthenticator,
} from "../implementations/dms-auth/member-tokens";
import { JsonValueSchema } from "./json";
import type { McpMember } from "./member";
import { answerMcpMessage, type McpSession } from "./protocol";
import { DATA_TOOLS } from "./tools/data";

const CONTROLLER_LOCATION = "/dms";
const HANDLER_LOCATION = "mcp";

export const MCP_ROUTE_PATH = `${CONTROLLER_LOCATION}/${HANDLER_LOCATION}`;

const MAX_BODY_BYTES = 1024 * 1024;
const TOKEN_BYTES = 32;
const BEARER_PREFIX = "Bearer ";
const MEMBER_BEARER_PREFIX = `${BEARER_PREFIX}${MEMBER_TOKEN_PREFIX}`;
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
const JSON_RPC_PARSE_ERROR = -32700;

type LocalSession = Extract<McpSession, { access: unknown }>;

interface ServedSession {
  session: LocalSession;
  token: Buffer;
}

let served: ServedSession | undefined;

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

function holdsToken(authorization: string | undefined, token: Buffer): boolean {
  if (authorization?.startsWith(BEARER_PREFIX) !== true) return false;
  const presented = Buffer.from(authorization.slice(BEARER_PREFIX.length));
  return presented.length === token.length && timingSafeEqual(presented, token);
}

/**
 * The origin of the backend that received the request, read off its own
 * socket: where a member's tools call the DMS's routes, so the member's
 * credential never leaves this server. None for a request that arrived on no
 * TCP address, such as a unix socket.
 */
export function receivingOrigin(request: IncomingMessage): string | undefined {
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

async function memberOf(
  authorization: string,
  origin: string,
): Promise<McpMember | undefined> {
  try {
    const principal = await memberTokenAuthenticator.authenticate(
      authorization.slice(BEARER_PREFIX.length),
    );
    return { ...principal, origin };
  } catch {
    return undefined;
  }
}

/**
 * The session a request runs as: a member's, from a member token, from any
 * address and whether or not the builder MCP is served; else the local
 * process's, from its token, on a direct loopback call only.
 */
async function sessionOf(
  request: IncomingMessage,
  authorization: string | undefined,
  requestedAccess: string | undefined,
): Promise<McpSession | HTTPResult> {
  if (authorization?.startsWith(MEMBER_BEARER_PREFIX) === true) {
    const origin = receivingOrigin(request);
    if (origin === undefined) {
      return new HTTPResult(HTTP_MISDIRECTED, { error: "no_tcp_origin" });
    }
    const member = await memberOf(authorization, origin);
    return member === undefined
      ? new HTTPResult(HTTP_UNAUTHORIZED, { error: "unauthorized" })
      : { member, tools: DATA_TOOLS };
  }
  if (!isDirectLocalCall(request)) {
    return new HTTPResult(HTTP_FORBIDDEN, { error: "forbidden" });
  }
  const current = served;
  if (current === undefined || !holdsToken(authorization, current.token)) {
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
    if (session instanceof HTTPResult) return session;
    const message = parseMessage(await ReadBody(ctx, MAX_BODY_BYTES));
    if (message === undefined) {
      return new HTTPResult(HTTP_BAD_REQUEST, PARSE_ERROR);
    }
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
}
