import type { z } from "zod";
import type { AgentTokenClaim } from "@antelopejs/interface-dms/auth/internal/agent-claim";
import { generateAgentAccessToken } from "../../implementations/dms-auth";
import type { McpMember } from "../member";
import { DATA_FETCH_TIMEOUT_MS } from "./constants";
import { DataRefusal } from "./refusal";

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;

/** Reads the DMS's own routes as one member, with one credential for every read. */
export interface MemberReader {
  get<T>(pathAndQuery: string, schema: z.ZodType<T>): Promise<T>;
}

/**
 * The access token the member's data tools call the DMS's routes with: the
 * member's, bound to their sign-in session, and signed as the agent's, with
 * the member token's id and client, so every write it makes is recorded as
 * the agent's.
 *
 * @throws DataRefusal 401 when the member token is bound to no session
 */
export function memberAccessToken(member: McpMember): string {
  if (member.sessionId === undefined) {
    throw new DataRefusal(
      HTTP_UNAUTHORIZED,
      "no_session",
      "This member token is bound to no sign-in session, so it cannot read data as the member.",
    );
  }
  const agent: AgentTokenClaim = {};
  if (member.tokenId !== undefined) agent.tokenId = member.tokenId;
  if (member.client !== undefined) agent.client = member.client;
  return generateAgentAccessToken(
    member.tenantId,
    member.user,
    member.sessionId,
    agent,
  ).token;
}

function parseBody<T>(text: string, schema: z.ZodType<T>): T | undefined {
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function fetchAs(
  url: URL,
  token: string,
): Promise<{ status: number; text: string }> {
  try {
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(DATA_FETCH_TIMEOUT_MS),
    });
    return { status: response.status, text: await response.text() };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new DataRefusal(HTTP_GATEWAY_TIMEOUT, "request_failed", reason);
  }
}

/**
 * Calls the DMS's own HTTP routes as the member, with an access token minted
 * for their tenant and bound to their sign-in session: each route
 * authenticates, authorizes and scopes the request exactly as it would the
 * member's browser, and a signed-out session stops it. The credential only
 * ever goes to the origin of the backend that received the member's call.
 */
export function memberReader(member: McpMember): MemberReader {
  let token: string | undefined;
  const base = new URL(member.origin);
  return {
    async get(pathAndQuery, schema) {
      const url = new URL(pathAndQuery, base);
      if (url.origin !== base.origin) {
        throw new DataRefusal(
          HTTP_BAD_REQUEST,
          `dms_refused:${HTTP_BAD_REQUEST}`,
        );
      }
      token ??= memberAccessToken(member);
      const answer = await fetchAs(url, token);
      if (answer.status < 200 || answer.status >= 300) {
        throw new DataRefusal(answer.status, `dms_refused:${answer.status}`);
      }
      const body = parseBody(answer.text, schema);
      if (body === undefined) {
        throw new DataRefusal(
          HTTP_BAD_GATEWAY,
          `dms_refused:${HTTP_BAD_GATEWAY}`,
        );
      }
      return body;
    },
  };
}
