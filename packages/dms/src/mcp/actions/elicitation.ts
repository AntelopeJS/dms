import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import {
  type McpActionProposal,
  McpActionProposalModel,
  type McpProposalAnswer,
} from "../../db";
import type { McpChannel } from "../channel";
import { type JsonObject, JsonObjectSchema } from "../json";
import { approvesInChat, type McpMember } from "../member";
import {
  ANSWER_POLL_MS,
  ELICITATION_ID_PREFIX,
  MAX_WAITING_EXECUTES,
  PREVIEW_META_KEY,
} from "./constants";
import { PreviewSchema, previewText } from "./preview";

const ELICITATION_ID_BYTES = 16;
const NO_FIELDS: JsonObject = {};
const HTTP_ACCEPTED = 202;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const AnswerMessageSchema = z.object({
  id: z.string().startsWith(ELICITATION_ID_PREFIX),
  result: z
    .object({
      action: z.enum(["accept", "decline", "cancel"]),
      content: JsonObjectSchema.optional(),
    })
    .optional(),
  error: JsonObjectSchema.optional(),
});

/**
 * Records a member's answer to an elicitation `execute_action` sent, on the
 * proposal's row, where the waiting call reads it from any instance. Only the
 * proposal's own member answers, once, through the dashboard assistant's
 * token: another client's own elicitation never approves anything. An error
 * answer counts as `cancel`.
 *
 * @returns The HTTP status the answering request gets
 */
export async function answerElicitation(
  member: McpMember,
  message: JsonValue,
): Promise<number> {
  const parsed = AnswerMessageSchema.safeParse(message);
  if (!parsed.success) return HTTP_ACCEPTED;
  if (!approvesInChat(member)) return HTTP_FORBIDDEN;
  const model = GetModel(McpActionProposalModel, member.tenantId);
  const proposal = await model.byElicitation(parsed.data.id);
  if (proposal === undefined) return HTTP_NOT_FOUND;
  if (proposal.userId !== String(member.user._id)) return HTTP_FORBIDDEN;
  if (proposal.answer !== undefined || proposal.usedAt !== undefined) {
    return HTTP_CONFLICT;
  }
  const answer: McpProposalAnswer = parsed.data.result?.action ?? "cancel";
  const patch: Partial<McpActionProposal> = { answer };
  const content = parsed.data.result?.content;
  if (content !== undefined) patch.answerContent = content;
  return (await model.transition(proposal, patch))
    ? HTTP_ACCEPTED
    : HTTP_CONFLICT;
}

export interface MemberAnswer {
  answer: McpProposalAnswer;
  content?: { [key: string]: JsonValue };
}

function requestedSchemaOf(proposal: McpActionProposal) {
  const confirmText = PreviewSchema.safeParse(proposal.preview).data?.dialog
    ?.confirmText;
  if (confirmText === undefined) {
    return {
      type: "object",
      properties: NO_FIELDS,
      required: [],
    } satisfies JsonObject;
  }
  return {
    type: "object",
    properties: {
      confirmText: {
        type: "string",
        title: "Confirmation",
        description: `Type "${confirmText}" to confirm.`,
      },
    },
    required: ["confirmText"],
  } satisfies JsonObject;
}

const waitingCalls = new Map<string, number>();

/**
 * Runs `wait`, which holds its call open until a member answers, unless
 * {@link MAX_WAITING_EXECUTES} calls counted under `rateKey` already wait.
 *
 * @returns What `wait` answers, or `"full"` when it did not run
 */
export async function withinWaitingLimit<Answer>(
  rateKey: string,
  wait: () => Promise<Answer>,
): Promise<Answer | "full"> {
  const others = waitingCalls.get(rateKey) ?? 0;
  if (others >= MAX_WAITING_EXECUTES) return "full";
  waitingCalls.set(rateKey, others + 1);
  try {
    return await wait();
  } finally {
    const left = (waitingCalls.get(rateKey) ?? 1) - 1;
    if (left === 0) waitingCalls.delete(rateKey);
    else waitingCalls.set(rateKey, left);
  }
}

/**
 * Waits for the member's answer on the proposal's row, wherever it came from,
 * until the proposal expires or is deleted, or the request closes.
 *
 * @returns The answer, `undefined` when none came before the proposal expired
 * or was deleted, or `"closed"` when the request closed first
 */
export async function waitForAnswer(
  channel: McpChannel,
  proposal: McpActionProposal,
  tenantId: string,
  now: () => number = Date.now,
): Promise<MemberAnswer | "closed" | undefined> {
  const model = GetModel(McpActionProposalModel, tenantId);
  const { signal } = channel;
  while (now() < proposal.expiresAt.getTime()) {
    await sleep(ANSWER_POLL_MS, undefined, { signal }).catch(() => undefined);
    const stored = await model.find(proposal._id);
    const answer = answerOf(stored);
    if (answer !== undefined || stored === undefined) return answer;
    if (signal.aborted) return "closed";
  }
  return answerOf(await model.find(proposal._id));
}

function answerOf(
  stored: McpActionProposal | undefined,
): MemberAnswer | undefined {
  if (stored?.answer === undefined) return undefined;
  return stored.answerContent === undefined
    ? { answer: stored.answer }
    : { answer: stored.answer, content: stored.answerContent };
}

/**
 * Asks the member through an MCP elicitation whether to run the proposal,
 * and waits for the answer on the proposal's row until it expires or the
 * request closes. Another call already asking for the same proposal makes
 * this one refused.
 *
 * @returns The answer, `undefined` when none came in time, `"closed"` when the
 * request closed first, or `"busy"`
 */
export async function askMember(
  channel: McpChannel,
  proposal: McpActionProposal,
  tenantId: string,
  now: () => number = Date.now,
): Promise<MemberAnswer | "busy" | "closed" | undefined> {
  const model = GetModel(McpActionProposalModel, tenantId);
  const elicitationId = `${ELICITATION_ID_PREFIX}${randomBytes(ELICITATION_ID_BYTES).toString("hex")}`;
  if (
    proposal.elicitationId !== undefined ||
    !(await model.transition(proposal, { elicitationId }))
  ) {
    return "busy";
  }
  const preview = PreviewSchema.safeParse(proposal.preview).data;
  channel.send({
    jsonrpc: "2.0",
    id: elicitationId,
    method: "elicitation/create",
    params: {
      message: preview === undefined ? proposal.actionId : previewText(preview),
      requestedSchema: requestedSchemaOf(proposal),
      _meta: { [PREVIEW_META_KEY]: proposal.preview },
    },
  });
  return waitForAnswer(channel, proposal, tenantId, now);
}
