import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import { applyAiConfig } from "../../config";
import { issueMemberToken } from "../../implementations/dms-auth/services";
import { claimsOf, MCP_ROUTE, mcpPost, type Person } from "./data-tools";
import { getBaseUrl } from "./http";

const TOKEN_TTL_MS = 15 * 60 * 1000;
const HTTP_OK = 200;

/** A member token as a test holds it: the secret and its public id. */
export interface TestToken {
  token: string;
  id: string;
}

/** A member token for the person, issued to `client` when one is named. */
export async function actionTokenOf(
  person: Person,
  scope: MemberTokenScope,
  client?: string,
): Promise<TestToken> {
  const grant = {
    userId: person.userId,
    tenantId: person.tenantId,
    scope,
    ttlMs: TOKEN_TTL_MS,
    sessionId: claimsOf(person.accessToken).sessionId,
  };
  const issued = await issueMemberToken(
    client === undefined ? grant : { ...grant, client },
  );
  return { token: issued.token, id: issued.id ?? "" };
}

/** The AI configuration the harness boots with, and every test file leaves behind. */
export const HARNESS_AI_CONFIG = { analyst: "data", actions: true } as const;

/** Runs the module with `ai.actions` on or off, over analyst "data", as a request reads it. */
export function setAgentActions(enabled: boolean): void {
  applyAiConfig({ analyst: "data", actions: enabled }, false);
}

/** Runs the module with an `ai` configuration other than the harness's. */
export function setAiConfig(raw: Parameters<typeof applyAiConfig>[0]): void {
  applyAiConfig(raw, false);
}

/** Runs `run` with `ai.analyst` set to "structure", then puts the harness's configuration back. */
export async function underStructureOnly<T>(run: () => Promise<T>): Promise<T> {
  applyAiConfig({ analyst: "structure", actions: true }, false);
  try {
    return await run();
  } finally {
    restoreAiConfig();
  }
}

/** Puts the harness's AI configuration back: a file that changed it calls this in `after`. */
export function restoreAiConfig(): void {
  applyAiConfig(HARNESS_AI_CONFIG, false);
}

/** Sends `initialize` in a session, declaring elicitation or not, and answers the session id the server assigned, if any. */
export async function initializeSession(
  bearer: string,
  sessionId: string | undefined,
  elicitation: boolean,
): Promise<string | undefined> {
  const response = await mcpPost(
    bearer,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: elicitation ? { elicitation: {} } : {},
        clientInfo: { name: "test", version: "1" },
      },
    },
    sessionId === undefined ? {} : { "mcp-session-id": sessionId },
  );
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return z.string().optional().parse(response.headers["mcp-session-id"]);
}

const EventSchema = z.looseObject({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string().optional(),
  params: z.looseObject({}).optional(),
  result: z.looseObject({}).optional(),
});

/** One JSON-RPC message an event stream carried. */
export type StreamedMessage = z.infer<typeof EventSchema>;

function eventsOf(text: string) {
  const blocks = text.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events = blocks.flatMap((block) => {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => line.slice("data: ".length))
      .join("\n");
    return data === "" ? [] : [EventSchema.parse(JSON.parse(data))];
  });
  return { events, rest };
}

export function postExecute(
  bearer: string,
  sessionId: string,
  proposalId: string,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(`${getBaseUrl()}${MCP_ROUTE}`, {
    method: "POST",
    signal,
    headers: {
      authorization: `Bearer ${bearer}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-session-id": sessionId,
      "x-antelopejs-namespace": "default",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "execute_action", arguments: { proposalId } },
    }),
  });
}

const StreamResultSchema = z.object({
  content: z.array(z.object({ text: z.string() })),
});

/** The JSON body of the tool result carried as the last message of an event stream. */
export function streamResultBody<T>(
  messages: StreamedMessage[],
  schema: z.ZodType<T>,
): T {
  const text = StreamResultSchema.parse(messages.at(-1)?.result).content[0]
    ?.text;
  return schema.parse(JSON.parse(text ?? "{}"));
}

async function readStream(
  response: Response,
  onRequest: (request: StreamedMessage) => Promise<void>,
): Promise<StreamedMessage[]> {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  const messages: StreamedMessage[] = [];
  let buffered = "";
  for (;;) {
    const chunk = await reader?.read();
    if (chunk === undefined || chunk.done) break;
    buffered += decoder.decode(chunk.value, { stream: true });
    const { events, rest } = eventsOf(buffered);
    buffered = rest;
    for (const event of events) {
      messages.push(event);
      if (event.method !== undefined) await onRequest(event);
    }
  }
  return messages;
}

async function runExecute(
  bearer: string,
  sessionId: string,
  proposalId: string,
  headers: Record<string, string>,
  onStream: (response: Response) => Promise<StreamedMessage[]>,
): Promise<{ contentType: string; messages: StreamedMessage[] }> {
  const response = await postExecute(bearer, sessionId, proposalId, headers);
  const contentType = response.headers.get("content-type") ?? "";
  const messages = contentType.startsWith("text/event-stream")
    ? await onStream(response)
    : [EventSchema.parse(await response.json())];
  return { contentType, messages };
}

/**
 * Calls `execute_action` accepting an event stream, with `headers` added,
 * hands each server request the stream carries to `onRequest`, and answers
 * every message the stream carried, the result last.
 */
export function streamedExecute(
  bearer: string,
  sessionId: string,
  proposalId: string,
  onRequest: (request: StreamedMessage) => Promise<void>,
  headers: Record<string, string> = {},
): Promise<{ contentType: string; messages: StreamedMessage[] }> {
  return runExecute(bearer, sessionId, proposalId, headers, (response) =>
    readStream(response, onRequest),
  );
}

/**
 * Calls `execute_action` from a client that accepts an event stream but
 * declares no elicitation, runs `onStreamOpen` once the response has opened
 * its stream, which is when the call has started to wait, and answers every
 * message the stream carried, the result last.
 */
export function waitedExecute(
  bearer: string,
  sessionId: string,
  proposalId: string,
  onStreamOpen: () => Promise<void>,
): Promise<{ contentType: string; messages: StreamedMessage[] }> {
  return runExecute(bearer, sessionId, proposalId, {}, async (response) => {
    await onStreamOpen();
    return readStream(response, () => Promise.resolve());
  });
}

/** Posts a client's JSON-RPC answer to a server request, as a member. */
export async function answerRequest(
  bearer: string,
  sessionId: string,
  id: string,
  result: { [key: string]: JsonValue },
): Promise<number> {
  const response = await fetch(`${getBaseUrl()}${MCP_ROUTE}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${bearer}`,
      "content-type": "application/json",
      "mcp-session-id": sessionId,
      "x-antelopejs-namespace": "default",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, result }),
  });
  return response.status;
}
