import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { isToolAllowed, type McpAccess } from "./access";
import type { McpClient } from "./bridge";
import { withDesignContext } from "./design-context";
import { JsonObjectSchema, JsonValueSchema } from "./json";
import {
  type McpInputSchema,
  type McpTool,
  type McpToolResult,
  ThrownReasonSchema,
  thrownResult,
} from "./tool";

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

/** The mockup a tool call names in `argument`, whose draft its design context reads. */
function mockupNamed(
  args: JsonValue | undefined,
  argument = "mockup",
): string | undefined {
  const named = MockupNameSchema.safeParse(
    ArgumentsSchema.parse(args)[argument],
  );
  return named.success ? named.data : undefined;
}

const CallParamsSchema = z.object({
  name: z.string(),
  arguments: JsonObjectSchema.optional(),
});

type JsonRpcId = z.infer<typeof JsonRpcIdSchema>;

/** One MCP session's view: the tools it may list and call. */
export interface McpSession {
  access: McpAccess;
  tools: readonly McpTool[];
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

function listTools(session: McpSession): JsonValue {
  return {
    tools: session.tools
      .filter((tool) => isToolAllowed(tool, session.access))
      .map((tool) => {
        const listed: ListedTool = {
          name: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: {
            title: tool.title,
            readOnlyHint: tool.effect === "read",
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
  if (!isToolAllowed(tool, session.access)) {
    throw new MethodError(
      JSON_RPC_INVALID_PARAMS,
      `${tool.name} is not available in Safe mode: it changes the project past what the builder edits.`,
    );
  }
  const ran = await runTool(tool, parsed.data.arguments ?? {}, caller);
  const result =
    tool.designContext === true && ran.isError !== true
      ? await withDesignContext(
          ran,
          caller.sessionId,
          mockupNamed(parsed.data.arguments, tool.mockupArgument),
        )
      : ran;
  const content = result.content.map(({ type, text }) => ({ type, text }));
  return result.isError === true ? { content, isError: true } : { content };
}

/** A tool that throws answers its failure as a result the agent reads, as MCP asks. */
async function runTool(
  tool: McpTool,
  args: JsonValue,
  caller: McpCaller,
): Promise<McpToolResult> {
  try {
    return await tool.call(args, caller.sessionId, caller.client);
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
      return {
        protocolVersion: negotiatedVersion(params),
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
      };
    case "ping":
      return {};
    case "tools/list":
      return listTools(session);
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
 * client sends get no answer. The session's access is enforced here, on the
 * server, so it holds for every client whatever its own permission settings.
 *
 * @param sessionId The MCP session the message came from, as its bridge
 * names it; `undefined` when the caller named none.
 * @param client The client the bridge was started for, such as the dashboard
 * chat; `undefined` for a coding agent's own session.
 */
export async function answerMcpMessage(
  session: McpSession,
  message: JsonValue,
  sessionId: string | undefined,
  client?: McpClient,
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
      result: await dispatch(session, method, params, { sessionId, client }),
    };
  } catch (error) {
    if (error instanceof MethodError) {
      return errorAnswer(id, error.code, error.message);
    }
    throw error;
  }
}
