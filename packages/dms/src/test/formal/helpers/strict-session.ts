import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { answerMcpMessage } from "../../../mcp/protocol";
import { ACTION_TOOLS, MCP_TOOLS } from "../../../mcp/tools";
import type { McpTool } from "../../../mcp/tool";
import type { McpMember } from "./member-sales";

const SESSION = "formal-strict-mode";

/** The way back to the client while a call runs, as a tool's `call` takes it. */
type McpChannel = NonNullable<Parameters<McpTool["call"]>[4]>;

const BlockSchema = z.object({
  type: z.literal("text"),
  text: z.string(),
  annotations: z.object({ audience: z.array(z.string()) }).optional(),
});

const AnswerSchema = z.union([
  z.object({
    result: z.object({
      content: z.array(BlockSchema),
      isError: z.boolean().optional(),
    }),
  }),
  z.object({ error: z.object({ code: z.number(), message: z.string() }) }),
]);

const ListedSchema = z.object({
  result: z.object({ tools: z.array(z.object({ name: z.string() })) }),
});

/** One content block of a tool's answer. */
export type Block = z.infer<typeof BlockSchema>;

/** What `tools/call` answered: the blocks of a result, or why the call was refused. */
export type CallAnswer =
  | { blocks: Block[]; isError: boolean }
  | { refused: string };

/** Every tool a member token reaches, which the session lists or refuses by the member's availability. */
export const MEMBER_TOOLS: readonly McpTool[] = [...MCP_TOOLS, ...ACTION_TOOLS];

/** A member session, as the `/dms/mcp` route builds it. */
export interface MemberSession {
  member: McpMember;
  tools: readonly McpTool[];
}

export function sessionOf(member: McpMember): MemberSession {
  return { member, tools: MEMBER_TOOLS };
}

/** The channel a request carries: a client that shows the user their blocks, or one that does not. */
export function channelOf(showsUserContent: boolean): McpChannel {
  return {
    canElicit: false,
    canStream: false,
    showsUserContent,
    signal: new AbortController().signal,
    send: () => undefined,
    open: () => undefined,
  };
}

/** The names `tools/list` hands the member's session. */
export async function listedBy(session: MemberSession): Promise<string[]> {
  const answer = await answerMcpMessage(
    session,
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    SESSION,
  );
  return ListedSchema.parse(answer).result.tools.map(({ name }) => name);
}

/** Calls a tool through the MCP protocol, so its availability is checked as the route checks it. */
export async function callThrough(
  session: MemberSession,
  name: string,
  args: JsonValue,
  channel?: McpChannel,
): Promise<CallAnswer> {
  const answer = AnswerSchema.parse(
    await answerMcpMessage(
      session,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name, arguments: args },
      },
      SESSION,
      undefined,
      channel,
    ),
  );
  if ("error" in answer) return { refused: answer.error.message };
  return {
    blocks: answer.result.content,
    isError: answer.result.isError === true,
  };
}

/** Whether a block is meant for the user alone, which a client that shows it keeps from its model. */
export function isForUserOnly({ annotations }: Block): boolean {
  const audience = annotations?.audience ?? [];
  return audience.length === 1 && audience[0] === "user";
}

/** The blocks of an answer a model can read. */
export function modelBlocks(answer: CallAnswer): Block[] {
  return "blocks" in answer
    ? answer.blocks.filter((block) => !isForUserOnly(block))
    : [];
}

/** The text of the blocks of an answer a model can read, or why the call was refused. */
export function modelText(answer: CallAnswer): string {
  return "blocks" in answer
    ? modelBlocks(answer)
        .map(({ text }) => text)
        .join("\n")
    : answer.refused;
}

/** The blocks of an answer meant for the user alone. */
export function userBlocks(answer: CallAnswer): Block[] {
  return "blocks" in answer ? answer.blocks.filter(isForUserOnly) : [];
}
