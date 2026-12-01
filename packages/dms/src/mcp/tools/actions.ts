import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { memberReader } from "../data/as-member";
import { DataRefusal } from "../data/refusal";
import { JsonObjectSchema } from "../json";
import type { McpMember } from "../member";
import { mayAct } from "../actions/availability";
import { listedAction } from "../actions/catalogue";
import {
  EXECUTE_ACTION_TOOL_NAME,
  LIST_ACTIONS_TOOL_NAME,
  MAX_PROPOSAL_ROWS,
  PROPOSE_ACTION_TOOL_NAME,
} from "../actions/constants";
import { execute } from "../actions/execute";
import { pageActions, propose } from "../actions/propose";
import { ActionRefusal, refusalResult } from "../actions/refusal";
import { CONFIRMATION_REQUIRED_CODE } from "../confirmation-gate";
import {
  defineTool,
  jsonResult,
  type McpTool,
  type McpToolResult,
  textResult,
} from "../tool";

const NO_MEMBER = new ActionRefusal(
  "no_member",
  "This tool acts as a member: call it with a member token.",
);

async function answering(
  member: McpMember | undefined,
  run: (member: McpMember) => Promise<McpToolResult>,
): Promise<McpToolResult> {
  if (member === undefined) return refusalResult(NO_MEMBER);
  try {
    return await run(member);
  } catch (error) {
    if (error instanceof ActionRefusal) return refusalResult(error);
    if (error instanceof DataRefusal) {
      return refusalResult(
        new ActionRefusal(error.reason, error.detail ?? error.reason),
      );
    }
    throw error;
  }
}

const listActionsTool = defineTool({
  name: LIST_ACTIONS_TOOL_NAME,
  title: "List dashboard actions",
  description:
    "The dashboard actions you may propose on one page, for the member you act as: each action's id, kind, table, and the JSON Schema of its input. Only add, edit, archive, restore and non-destructive custom row actions are listed.",
  effect: "data",
  readOnly: true,
  available: mayAct,
  input: z.object({
    page: z
      .string()
      .describe("A page path from data_list_pages, e.g. `/sales/orders`."),
  }),
  run: (args, _sessionId, _client, member) =>
    answering(member, async (actor) => {
      const { actions } = await pageActions(memberReader(actor), args.page);
      return jsonResult({
        page: args.page,
        actions: actions.map(listedAction),
      });
    }),
});

function proposalAnswer(preview: { [key: string]: JsonValue }): McpToolResult {
  return {
    content: [
      { type: "text", text: JSON.stringify(preview) },
      {
        type: "text",
        text: `Nothing ran yet. Show this preview to the person you act for. To run it, call ${EXECUTE_ACTION_TOOL_NAME} with this proposalId within ten minutes: a client that can show a confirmation prompt gets one from dms before it runs; otherwise calling ${EXECUTE_ACTION_TOOL_NAME} is the confirmation, so call it only once the person explicitly agreed to this preview.`,
      },
      {
        type: "text",
        text: JSON.stringify({ code: CONFIRMATION_REQUIRED_CODE }),
      },
    ],
  };
}

const proposeActionTool = defineTool({
  name: PROPOSE_ACTION_TOOL_NAME,
  title: "Propose a dashboard action",
  description: `Prepares one action from list_actions as a dry run: validates the input, checks the rows (at most ${MAX_PROPOSAL_ROWS}) and answers a preview with a proposalId. Nothing is written. Pass \`undoOf\` with an executed proposal's undoRef to propose its undo instead.`,
  effect: "data",
  readOnly: true,
  available: mayAct,
  input: z.object({
    actionId: z.string().optional().describe("An action id from list_actions."),
    input: JsonObjectSchema.optional().describe(
      "The action's input, as its JSON Schema in list_actions describes it.",
    ),
    undoOf: z
      .string()
      .optional()
      .describe("An undoRef execute_action answered."),
  }),
  run: (args, _sessionId, _client, member) =>
    answering(member, async (actor) => {
      const reader = memberReader(actor);
      if (args.undoOf !== undefined) {
        return proposalAnswer(
          await propose(actor, reader, { undoOf: args.undoOf }),
        );
      }
      if (args.actionId === undefined) {
        return textResult("Pass actionId (with input), or undoOf.", true);
      }
      const proposed =
        args.input === undefined
          ? { actionId: args.actionId }
          : { actionId: args.actionId, input: args.input };
      return proposalAnswer(await propose(actor, reader, proposed));
    }),
});

const executeActionTool = defineTool({
  name: EXECUTE_ACTION_TOOL_NAME,
  title: "Execute a dashboard action",
  description:
    "Runs one proposal from propose_action, once, as the member. The member is asked to confirm first when this client supports MCP elicitation; otherwise this call is the confirmation, so make it only once the person agreed. Answers each row's result, and an undoRef when the action can be undone.",
  effect: "data",
  available: mayAct,
  input: z.object({
    proposalId: z.string().describe("The proposalId propose_action answered."),
    confirmText: z
      .string()
      .optional()
      .describe(
        "The text the preview's dialog asks the person to type, when it asks one.",
      ),
  }),
  run: (args, _sessionId, _client, member, channel) =>
    answering(member, async (actor) => {
      const confirmation =
        channel?.canElicit === true
          ? { by: "elicitation" as const, channel }
          : args.confirmText === undefined
            ? { by: "client" as const }
            : { by: "client" as const, confirmText: args.confirmText };
      const outcome = await execute(
        actor,
        memberReader(actor),
        args.proposalId,
        confirmation,
      );
      return jsonResult(outcome, outcome.ok !== true);
    }),
});

/** The tools an agent runs dashboard actions with, as the member its token names. */
export const ACTION_TOOLS: readonly McpTool[] = [
  listActionsTool,
  proposeActionTool,
  executeActionTool,
];
