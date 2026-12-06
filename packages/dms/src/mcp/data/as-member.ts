import type { JsonValue } from "@antelopejs/interface-dms/json";
import type { z } from "zod";
import { JsonValueSchema } from "../json";
import { generateMemberAccessToken } from "../../implementations/dms-auth";
import type { McpMember } from "../member";
import { DATA_FETCH_TIMEOUT_MS } from "./constants";
import { type ExcludedFields, readExcludedFields } from "./exclusions";
import { DataRefusal } from "./refusal";

const HTTP_BAD_REQUEST = 400;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;

/** A DMS route's answer to a request sent as the member, whatever its status. */
export interface MemberAnswer {
  status: number;
  /** The JSON body, or `undefined` when the body is empty or not JSON. */
  body: JsonValue | undefined;
}

/** Reads the DMS's own routes as one member, with one credential for every read. */
export interface MemberReader {
  /** Reads one route as the member, with `headers` added. */
  get<T>(
    pathAndQuery: string,
    schema: z.ZodType<T>,
    headers?: Readonly<Record<string, string>>,
  ): Promise<T>;
  /**
   * The fields the member's workspace keeps from AI, read once per reader.
   *
   * @throws DataRefusal when they cannot be read.
   */
  excludedFields(): Promise<ExcludedFields>;
}

/** Calls the DMS's own routes as one member, reads and writes alike. */
export interface MemberClient extends MemberReader {
  /** Sends one request as the member, with `headers` added, and answers whatever the route answered. */
  send(
    method: string,
    pathAndQuery: string,
    body?: JsonValue,
    headers?: Readonly<Record<string, string>>,
  ): Promise<MemberAnswer>;
}

/**
 * The access token the member's data tools call the DMS's routes with: bound
 * to what the member token lives with, their sign-in session or their agent
 * connection, and signed as the agent's, with the member token's id and
 * client, so every write it makes is recorded as the agent's.
 */
function memberAccessToken(member: McpMember): string {
  return generateMemberAccessToken(member).token;
}

function parseBody<T>(text: string, schema: z.ZodType<T>): T | undefined {
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function parseJson(text: string): JsonValue | undefined {
  try {
    return JsonValueSchema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

async function fetchAs(
  url: URL,
  token: string,
  init: {
    method?: string;
    body?: JsonValue;
    headers?: Readonly<Record<string, string>>;
  } = {},
): Promise<{ status: number; text: string }> {
  const authorization = `Bearer ${token}`;
  const headers: HeadersInit =
    init.body === undefined
      ? { ...init.headers, authorization }
      : {
          ...init.headers,
          authorization,
          "content-type": "application/json",
        };
  try {
    const response = await fetch(url, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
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
 * for their tenant and bound to what their member token lives with, their
 * sign-in session or their agent connection: each route authenticates,
 * authorizes and scopes the request exactly as it would the member's browser,
 * and a signed-out session or a revoked connection stops it. The credential only
 * ever goes to the origin of the backend that received the member's call.
 */
export function memberReader(member: McpMember): MemberClient {
  let token: string | undefined;
  let excluded: Promise<ExcludedFields> | undefined;
  const base = new URL(member.origin);
  const urlOf = (pathAndQuery: string): URL => {
    const url = new URL(pathAndQuery, base);
    if (url.origin !== base.origin) {
      throw new DataRefusal(
        HTTP_BAD_REQUEST,
        `dms_refused:${HTTP_BAD_REQUEST}`,
      );
    }
    return url;
  };
  return {
    excludedFields() {
      excluded ??= readExcludedFields(member.tenantId);
      return excluded;
    },
    async send(method, pathAndQuery, body, headers) {
      const url = urlOf(pathAndQuery);
      token ??= memberAccessToken(member);
      const answer = await fetchAs(url, token, { method, body, headers });
      return { status: answer.status, body: parseJson(answer.text) };
    },
    async get(pathAndQuery, schema, headers) {
      const url = urlOf(pathAndQuery);
      token ??= memberAccessToken(member);
      const answer = await fetchAs(url, token, { headers });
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
