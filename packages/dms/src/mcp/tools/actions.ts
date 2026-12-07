import { z } from "zod";
import { memberReader } from "../data/as-member";
import { DataRefusal } from "../data/refusal";
import { JsonObjectSchema } from "../json";
import type { McpMember } from "../member";
import { approvalsPageUrl } from "../actions/approval";
import { mayAct } from "../actions/availability";
import { listedAction } from "../actions/listed";
import {
  APPROVAL_PENDING_CODE,
  EXECUTE_ACTION_TOOL_NAME,
  LIST_ACTIONS_TOOL_NAME,
  MAX_PROPOSAL_ROWS,
  PROPOSE_ACTION_TOOL_NAME,
} from "../actions/constants";
import { execute } from "../actions/execute";
import { pageActions, type Proposed, propose } from "../actions/propose";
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

const ELICITATION_NOTE = `Nothing ran yet. To run it, call ${EXECUTE_ACTION_TOOL_NAME} with this proposalId within ten minutes: the DMS then shows this preview to the person you act for in an MCP elicitation form, and runs the action only if they accept it there. A client without MCP elicitation cannot run actions.`;

function approvalNote(): string {
  return `Nothing ran yet. This workspace requires the person you act for to approve it in the dashboard, signed in: give them this link, ${approvalsPageUrl()}, where they approve or deny it. Then call ${EXECUTE_ACTION_TOOL_NAME} with this proposalId within ten minutes: it waits for their decision, and runs the action only if they approved it. A client that cannot wait is answered ${APPROVAL_PENDING_CODE}: call ${EXECUTE_ACTION_TOOL_NAME} again once they decided. Your own tool approval never confirms an action.`;
}

function proposalAnswer({ preview, onDashboard }: Proposed): McpToolResult {
  return {
    content: [
      { type: "text", text: JSON.stringify(preview) },
      {
        type: "text",
        text: onDashboard ? approvalNote() : ELICITATION_NOTE,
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
    "Runs one proposal from propose_action, once, as the member, after the member confirms it in an MCP elicitation form the DMS sends: a client that did not declare the elicitation capability is refused and nothing runs. When the preview's dialog asks for a text to type, the member types it in that form. A workspace that requires approval in the dashboard sends no form: the call waits for the member's decision on their Agent approvals page, or answers approval_pending when the client cannot wait, and is called again once they decided. Answers each row's result, and an undoRef when the action can be undone.",
  effect: "data",
  available: mayAct,
  input: z.object({
    proposalId: z.string().describe("The proposalId propose_action answered."),
  }),
  run: (args, _sessionId, _client, member, channel) =>
    answering(member, async (actor) => {
      const outcome = await execute(
        actor,
        memberReader(actor),
        args.proposalId,
        channel,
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
