import type { z } from "zod";
import { generateAccessToken } from "../../implementations/dms-auth";
import type { McpMember } from "../member";
import { DATA_FETCH_TIMEOUT_MS } from "./constants";
import { type ExcludedFields, readExcludedFields } from "./exclusions";
import { DataRefusal } from "./refusal";

const HTTP_BAD_REQUEST = 400;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;

/** Reads the DMS's own routes as one member, with one credential for every read. */
export interface MemberReader {
  get<T>(pathAndQuery: string, schema: z.ZodType<T>): Promise<T>;
  /**
   * The fields the member's workspace keeps from AI, read once per reader.
   *
   * @throws DataRefusal when they cannot be read.
   */
  excludedFields(): Promise<ExcludedFields>;
}

function accessTokenOf(member: McpMember): string {
  return generateAccessToken(member.tenantId, member.user, member.sessionId)
    .token;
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
  let excluded: Promise<ExcludedFields> | undefined;
  const base = new URL(member.origin);
  return {
    excludedFields() {
      excluded ??= readExcludedFields(member.tenantId);
      return excluded;
    },
    async get(pathAndQuery, schema) {
      const url = new URL(pathAndQuery, base);
      if (url.origin !== base.origin) {
        throw new DataRefusal(
          HTTP_BAD_REQUEST,
          `dms_refused:${HTTP_BAD_REQUEST}`,
        );
      }
      token ??= accessTokenOf(member);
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
