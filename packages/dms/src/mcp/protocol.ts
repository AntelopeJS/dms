import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import {
  isToolAllowed,
  isToolAllowedForMember,
  type McpAccess,
} from "./access";
import type { McpClient } from "./bridge";
import type { McpChannel } from "./channel";
import { JsonObjectSchema, JsonValueSchema } from "./json";
import type { McpMember } from "./member";
import { sessionCapabilities } from "./session-capabilities";
import {
  type McpInputSchema,
  type McpImageContent,
  type McpTextContent,
  type McpTool,
  type McpToolResult,
  ThrownReasonSchema,
  thrownResult,
} from "./tool";

export type { McpMember } from "./member";

/** The protocol revisions this server speaks, newest first. */
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
const SERVER_INFO = { name: "dms", title: "AntelopeJS DMS", version: "1" };

const JSON_RPC_INVALID_REQUEST = -32600;
const JSON_RPC_METHOD_NOT_FOUND = -32601;
const JSON_RPC_INVALID_PARAMS = -32602;

const JsonRpcIdSchema = z.union([z.string(), z.number()]);

const JsonRpcMessageSchema = z.object({
  jsonrpc: z.literal("2.0"),
  method: z.string(),
  id: JsonRpcIdSchema.optional(),
  params: JsonObjectSchema.optional(),
});

const JsonRpcResponseSchema = z.union([
  z.object({ id: JsonRpcIdSchema.nullable(), result: JsonValueSchema }),
  z.object({ id: JsonRpcIdSchema.nullable(), error: JsonObjectSchema }),
]);

const RequestIdSchema = z.object({ id: JsonRpcIdSchema });

const InitializeParamsSchema = z.object({ protocolVersion: z.string() });
const ArgumentsSchema = z.record(z.string(), z.json()).catch({});
const MockupNameSchema = z.string();

function mockupNamed(
  args: JsonValue | undefined,
  argument = "mockup",
): string | undefined {
  const named = MockupNameSchema.safeParse(
    ArgumentsSchema.parse(args)[argument],
  );
  return named.success ? named.data : undefined;
}

const DeclaredCapabilitiesSchema = z.object({
  capabilities: z.object({ elicitation: JsonObjectSchema.optional() }),
});
const CallParamsSchema = z.object({
  name: z.string(),
  arguments: JsonObjectSchema.optional(),
});

type JsonRpcId = z.infer<typeof JsonRpcIdSchema>;

/**
 * One MCP session's view: the tools it may list and call. A local session,
 * holding the process token, has an access level; a member session acts as
 * the member its token names.
 */
export type McpSession =
  | { access: McpAccess; tools: readonly McpTool[] }
  | { member: McpMember; tools: readonly McpTool[] };

function memberOf(session: McpSession): McpMember | undefined {
  return "member" in session ? session.member : undefined;
}

function allowsByScope(session: McpSession, tool: McpTool): boolean {
  return "member" in session
    ? isToolAllowedForMember(tool, session.member.scope)
    : isToolAllowed(tool, session.access);
}

async function isAvailable(
  session: McpSession,
  tool: McpTool,
): Promise<boolean> {
  if (tool.available === undefined) return true;
  return "member" in session ? tool.available(session.member) : false;
}

function refusalOf(session: McpSession, tool: McpTool): string {
  if ("member" in session) {
    return tool.effect === "data"
      ? `${tool.name} changes data, and this member token is read-only.`
      : `${tool.name} is not available to a member token: it serves only the data tools.`;
  }
  return tool.effect === "data"
    ? `${tool.name} is served only to a member token: it acts as a member of the project.`
    : `${tool.name} is not available in MCP mode: it changes the project past what the builder edits.`;
}

class MethodError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

function negotiatedVersion(params: JsonValue | undefined): string {
  const requested =
    InitializeParamsSchema.safeParse(params).data?.protocolVersion;
  const known = PROTOCOL_VERSIONS.find((version) => version === requested);
  return known ?? PROTOCOL_VERSIONS[0];
}

/** One tool as `tools/list` hands it out. */
type ListedTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: McpInputSchema;
  annotations: { title: string; readOnlyHint: boolean };
  _meta?: { "anthropic/alwaysLoad": true };
};

async function listTools(session: McpSession): Promise<JsonValue> {
  const scoped = session.tools.filter((tool) => allowsByScope(session, tool));
  const available = await Promise.all(
    scoped.map((tool) => isAvailable(session, tool)),
  );
  return {
    tools: scoped
      .filter((_tool, index) => available[index] === true)
      .map((tool) => {
        const listed: ListedTool = {
          name: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: {
            title: tool.title,
            readOnlyHint:
              tool.effect === "read" ||
              (tool.effect === "data" && tool.readOnly === true),
          },
        };
        if (tool.alwaysLoad === true) {
          listed._meta = { "anthropic/alwaysLoad": true };
        }
        return listed;
      }),
  };
}

interface McpCaller {
  sessionId: string | undefined;
  client: McpClient | undefined;
  member?: McpMember;
  channel?: McpChannel;
}

/** One text block as `tools/call` answers it, its annotations kept: they say who the block is for. */
function contentBlock({ type, text, annotations }: McpTextContent): JsonValue {
  return annotations === undefined
    ? { type, text }
    : { type, text, annotations };
}

/** One image block as `tools/call` answers it. */
function imageBlock({ type, data, mimeType }: McpImageContent): JsonValue {
  return { type, data, mimeType };
}

async function callTool(
  session: McpSession,
  params: JsonValue | undefined,
  caller: McpCaller,
): Promise<JsonValue> {
  const parsed = CallParamsSchema.safeParse(params);
  if (!parsed.success) {
    throw new MethodError(JSON_RPC_INVALID_PARAMS, "tools/call needs a name");
  }
  const tool = session.tools.find(({ name }) => name === parsed.data.name);
  if (tool === undefined) {
    throw new MethodError(
      JSON_RPC_INVALID_PARAMS,
      `Unknown tool: ${parsed.data.name}`,
    );
  }
  if (!allowsByScope(session, tool)) {
    throw new MethodError(JSON_RPC_INVALID_PARAMS, refusalOf(session, tool));
  }
  if (!(await isAvailable(session, tool))) {
    throw new MethodError(
      JSON_RPC_INVALID_PARAMS,
      `${tool.name} is not available to this member now.`,
    );
  }
  const ran = await runTool(tool, parsed.data.arguments ?? {}, {
    ...caller,
    member: memberOf(session),
  });
  const result =
    tool.designContext === true && ran.isError !== true
      ? await (
          await import("./design-context")
        ).withDesignContext(
          ran,
          caller.sessionId,
          mockupNamed(parsed.data.arguments, tool.mockupArgument),
        )
      : ran;
  const content = [
    ...result.content.map(contentBlock),
    ...(result.images ?? []).map(imageBlock),
  ];
  return result.isError === true ? { content, isError: true } : { content };
}

/** A tool that throws answers its failure as a result the agent reads, as MCP asks. */
async function runTool(
  tool: McpTool,
  args: JsonValue,
  caller: McpCaller,
): Promise<McpToolResult> {
  try {
    return await tool.call(
      args,
      caller.sessionId,
      caller.client,
      caller.member,
      caller.channel,
    );
  } catch (error) {
    return thrownResult(tool.name, ThrownReasonSchema.parse(error));
  }
}

async function dispatch(
  session: McpSession,
  method: string,
  params: JsonValue | undefined,
  caller: McpCaller,
): Promise<JsonValue> {
  switch (method) {
    case "initialize":
      if (caller.member !== undefined && caller.sessionId !== undefined) {
        sessionCapabilities.record(
          caller.member,
          caller.sessionId,
          DeclaredCapabilitiesSchema.safeParse(params).data?.capabilities
            .elicitation !== undefined,
        );
      }
      return {
        protocolVersion: negotiatedVersion(params),
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
      };
    case "ping":
      return {};
    case "tools/list":
      return await listTools(session);
    case "tools/call":
      return callTool(session, params, caller);
    default:
      throw new MethodError(
        JSON_RPC_METHOD_NOT_FOUND,
        `Method not found: ${method}`,
      );
  }
}

function errorAnswer(
  id: JsonRpcId | null,
  code: number,
  message: string,
): JsonValue {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/**
 * Answers one JSON-RPC message of the MCP protocol, stateless: initialize,
 * ping, tools/list and tools/call. A notification (no id) and a response the
 * client sends get no answer. A batch, which revision 2025-03-26 has a server
 * take, is answered the array of its messages' answers, run in order. The
 * session's access is enforced here, on the server, so it holds for every
 * client whatever its own permission settings.
 *
 * @param sessionId The MCP session the message came from, as its bridge
 * names it; `undefined` when the caller named none.
 * @param client The client the bridge was started for, such as the dashboard
 * chat; `undefined` for a coding agent's own session.
 * @param channel The way back to the client while a tool call runs, when the
 * transport has one.
 */
export async function answerMcpMessage(
  session: McpSession,
  message: JsonValue,
  sessionId: string | undefined,
  client?: McpClient,
  channel?: McpChannel,
): Promise<JsonValue | undefined> {
  const caller = { sessionId, client, member: memberOf(session), channel };
  if (!Array.isArray(message)) return answerMessage(session, message, caller);
  if (message.length === 0) {
    return errorAnswer(null, JSON_RPC_INVALID_REQUEST, "Invalid request");
  }
  const answers: JsonValue[] = [];
  for (const entry of message) {
    const answer = await answerMessage(session, entry, caller);
    if (answer !== undefined) answers.push(answer);
  }
  return answers.length === 0 ? undefined : answers;
}

async function answerMessage(
  session: McpSession,
  message: JsonValue,
  caller: McpCaller,
): Promise<JsonValue | undefined> {
  const parsed = JsonRpcMessageSchema.safeParse(message);
  if (!parsed.success) {
    if (JsonRpcResponseSchema.safeParse(message).success) return undefined;
    const id = RequestIdSchema.safeParse(message).data?.id ?? null;
    return errorAnswer(id, JSON_RPC_INVALID_REQUEST, "Invalid request");
  }
  const { id, method } = parsed.data;
  if (id === undefined) return undefined;
  const { params } = parsed.data;
  try {
    return {
      jsonrpc: "2.0",
      id,
      result: await dispatch(session, method, params, caller),
    };
  } catch (error) {
    if (error instanceof MethodError) {
      return errorAnswer(id, error.code, error.message);
    }
    throw error;
  }
}
