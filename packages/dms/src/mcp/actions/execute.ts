import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AuditOutcome } from "@antelopejs/interface-dms/audit-trail";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { type McpActionProposal, McpActionProposalModel } from "../../db";
import type { McpChannel } from "../channel";
import { type JsonObject, JsonObjectSchema, JsonValueSchema } from "../json";
import type { MemberAnswer, MemberClient } from "../data/as-member";
import { EVERY_LANGUAGE } from "../data/constants";
import { DataRefusal } from "../data/refusal";
import { approvesInChat, type McpMember } from "../member";
import { approvalsPageUrl, onDashboard, requestApproval } from "./approval";
import { auditRan, auditUnrun } from "./audit";
import { mayAct } from "./availability";
import {
  APPROVAL_PENDING_CODE,
  EXECUTE_ACTION_TOOL_NAME,
  EXECUTE_WINDOW_MS,
  EXECUTES_PER_WINDOW,
  MAX_WAITING_EXECUTES,
} from "./constants";
import { askMember, waitForAnswer, withinWaitingLimit } from "./elicitation";
import { refuseHiddenFields } from "./hidden";
import { PreviewSchema } from "./preview";
import { findAction, rateKeyOf } from "./propose";
import { ActionRefusal } from "./refusal";
import { isOk } from "./rows";

const UNDOABLE_KINDS = new Set(["archive", "restore", "edit"]);
/** The kinds that write a table's fields through its `new` and `edit` routes, `@Localized` ones by language. */
const WRITING_KINDS = new Set(["add", "edit"]);

/** One row's outcome, as `execute_action` answers it. */
interface RowResult {
  rowId?: string;
  ok: boolean;
  status: number;
  error?: JsonValue;
}

function ranInWindow(
  member: McpMember,
  proposal: McpActionProposal,
  now: Date,
): Promise<number> {
  return GetModel(McpActionProposalModel, member.tenantId).countRanSince(
    proposal.rateKey,
    new Date(now.getTime() - EXECUTE_WINDOW_MS),
  );
}

function rateLimited(): ActionRefusal {
  return new ActionRefusal(
    "rate_limited",
    `This member token ran ${EXECUTES_PER_WINDOW} actions in the past hour: wait before running another.`,
  );
}

function approvedInDashboard(proposal: McpActionProposal): boolean {
  return (
    proposal.approvalRequestedAt !== undefined && proposal.answer === "accept"
  );
}

async function loadProposal(
  member: McpMember,
  proposalId: string,
  now: Date,
): Promise<McpActionProposal> {
  const proposal = await GetModel(McpActionProposalModel, member.tenantId).find(
    proposalId,
  );
  if (proposal === undefined || proposal.userId !== String(member.user._id)) {
    throw new ActionRefusal(
      "no_proposal",
      `No proposal ${proposalId} is this member's: call propose_action.`,
    );
  }
  if (proposal.rateKey !== rateKeyOf(member)) {
    throw new ActionRefusal(
      "other_token",
      "This proposal was made with another member token: propose it again with this one.",
    );
  }
  if (proposal.answer === "decline") {
    throw new ActionRefusal(
      "declined",
      "The member declined this action: nothing ran.",
    );
  }
  if (
    proposal.usedAt !== undefined ||
    (proposal.answer !== undefined && !approvedInDashboard(proposal))
  ) {
    throw new ActionRefusal(
      "used",
      "This proposal was already answered or run: propose the action again.",
    );
  }
  if (proposal.expiresAt <= now) {
    throw new ActionRefusal(
      "expired",
      "This proposal expired: propose the action again.",
    );
  }
  if ((await ranInWindow(member, proposal, now)) >= EXECUTES_PER_WINDOW) {
    throw rateLimited();
  }
  return proposal;
}

/**
 * Whether `typed` is the text the proposal's dialog asks the member to type,
 * or the dialog asks for none.
 */
export function confirmTextMatches(
  proposal: McpActionProposal,
  typed: JsonValue | undefined,
): boolean {
  const dialog = PreviewSchema.safeParse(proposal.preview).data?.dialog;
  const expected = dialog?.confirmText;
  if (expected === undefined) return true;
  const text = z.string().safeParse(typed);
  if (!text.success) return false;
  return dialog?.confirmTextCaseInsensitive === true
    ? text.data.toLowerCase() === expected.toLowerCase()
    : text.data === expected;
}

/**
 * Why a proposal that writes fields can no longer run: its action is gone, or
 * it writes a field hidden from AI since it was proposed. `undefined` when it
 * still may.
 */
async function hiddenWriteRefusal(
  reader: MemberClient,
  proposal: McpActionProposal,
): Promise<ActionRefusal | undefined> {
  if (!WRITING_KINDS.has(proposal.kind)) return undefined;
  try {
    const { action } = await findAction(reader, proposal.actionId);
    for (const request of proposal.requests) {
      const body = JsonObjectSchema.safeParse(request.body).data ?? {};
      refuseHiddenFields(Object.keys(body), action.table.hidden);
    }
    return undefined;
  } catch (error) {
    if (error instanceof ActionRefusal) return error;
    if (error instanceof DataRefusal) {
      return new ActionRefusal(error.reason, error.detail ?? error.reason);
    }
    throw error;
  }
}

/**
 * Sends a proposal's requests in order, up to the first that gets no answer,
 * whose rows are left out of the results since they may have run or not.
 */
async function run(
  member: McpMember,
  reader: MemberClient,
  proposal: McpActionProposal,
): Promise<JsonObject> {
  const results: RowResult[] = [];
  const headers = WRITING_KINDS.has(proposal.kind) ? EVERY_LANGUAGE : undefined;
  let failure: JsonObject | undefined;
  for (const request of proposal.requests) {
    let answer: MemberAnswer;
    try {
      answer = await reader.send(
        request.method,
        request.path,
        request.body,
        headers,
      );
    } catch (error) {
      failure = {
        code: "request_failed",
        detail: error instanceof Error ? error.message : String(error),
      };
      break;
    }
    const ok = isOk(answer.status);
    if (ok && proposal.kind === "custom")
      auditRan(member, proposal, request.rowIds);
    const rowIds: Array<string | undefined> =
      request.rowIds.length === 0 ? [undefined] : request.rowIds;
    for (const rowId of rowIds) {
      const result: RowResult = { ok, status: answer.status };
      if (rowId !== undefined) result.rowId = rowId;
      const error = JsonValueSchema.safeParse(answer.body);
      if (!ok && error.success) result.error = error.data;
      results.push(result);
    }
  }
  const outcome: JsonObject = {
    ok: failure === undefined && results.every((result) => result.ok),
    ...failure,
    results: results.map((result) => ({ ...result })),
  };
  if (
    UNDOABLE_KINDS.has(proposal.kind) &&
    results.some((result) => result.ok)
  ) {
    outcome.undoRef = proposal._id;
  }
  return outcome;
}

function elicitationRequired(): ActionRefusal {
  return new ActionRefusal(
    "elicitation_required",
    "execute_action asks the member to confirm each action in an MCP elicitation form, and this client did not declare the elicitation capability or does not accept text/event-stream: nothing ran. Run dashboard actions from an MCP client that supports elicitation.",
  );
}

function alreadyRun(): ActionRefusal {
  return new ActionRefusal(
    "used",
    "This proposal was already run: propose the action again.",
  );
}

function approvalPending(proposal: McpActionProposal): ActionRefusal {
  return new ActionRefusal(
    APPROVAL_PENDING_CODE,
    `This proposal waits for the member's approval, which only they give, signed in, on ${approvalsPageUrl()} until ${proposal.expiresAt.toISOString()}: nothing ran. Give them that link, then call ${EXECUTE_ACTION_TOOL_NAME} again with this proposalId once they decided.`,
  );
}

function proposalModel(member: McpMember) {
  return GetModel(McpActionProposalModel, member.tenantId);
}

/**
 * Spends a proposal that did not run and records why in the audit trail,
 * unless another writer, such as the expiry sweep, spent it first and
 * recorded it.
 */
async function spendUnrun(
  member: McpMember,
  proposal: McpActionProposal,
  code: string,
  outcome: AuditOutcome,
  now: Date,
): Promise<void> {
  const spent = await proposalModel(member).transition(proposal, {
    usedAt: now,
    outcome: { ok: false, code },
  });
  if (spent) auditUnrun(member, proposal, outcome);
}

type Confirmation =
  | { proposal: McpActionProposal; typed: JsonValue | undefined }
  | { declined: JsonObject };

async function approved(
  member: McpMember,
  channel: McpChannel | undefined,
  proposal: McpActionProposal,
  now: () => Date,
): Promise<Confirmation> {
  const model = proposalModel(member);
  const requested = await requestApproval(member.tenantId, proposal, now());
  if (requested.approvalRequestedAt === undefined) {
    if (requested.usedAt !== undefined || requested.answer !== undefined) {
      throw alreadyRun();
    }
    throw new ActionRefusal(
      "pending",
      "This proposal is already waiting for the member's answer in an MCP elicitation.",
    );
  }
  if (requested.answer === undefined) {
    if (channel?.canStream !== true) throw approvalPending(requested);
    const answered = await withinWaitingLimit(proposal.rateKey, () => {
      channel.open();
      return waitForAnswer(channel, requested, member.tenantId, () =>
        now().getTime(),
      );
    });
    if (answered === "closed" || answered === "full")
      throw approvalPending(requested);
    if (answered === undefined) {
      const expired = await model.find(proposal._id);
      if (expired !== undefined) {
        await spendUnrun(member, expired, "expired", "expired", now());
        throw new ActionRefusal(
          "expired",
          "The member did not approve before the proposal expired.",
        );
      }
    }
  }
  const stored = await model.find(proposal._id);
  if (stored === undefined)
    throw new ActionRefusal("no_proposal", "The proposal is gone.");
  if (stored.answer === "accept") {
    return { proposal: stored, typed: stored.answerContent?.confirmText };
  }
  return {
    declined: {
      ok: false,
      code: stored.answer === "decline" ? "declined" : "cancelled",
    },
  };
}

/** Asks the member and answers the stored proposal they accepted, with what they typed. */
async function accepted(
  member: McpMember,
  channel: McpChannel | undefined,
  proposal: McpActionProposal,
  now: () => Date,
): Promise<Confirmation> {
  if (channel?.canElicit !== true) throw elicitationRequired();
  const model = proposalModel(member);
  const answered = await withinWaitingLimit(proposal.rateKey, () =>
    askMember(channel, proposal, member.tenantId, () => now().getTime()),
  );
  if (answered === "full") {
    throw new ActionRefusal(
      "pending",
      `${MAX_WAITING_EXECUTES} other actions already wait for the member's answer: call ${EXECUTE_ACTION_TOOL_NAME} again with this proposalId once they answered one.`,
    );
  }
  if (answered === "busy") {
    throw new ActionRefusal(
      "pending",
      "This proposal is already waiting for the member's answer.",
    );
  }
  const stored = await model.find(proposal._id);
  if (stored === undefined)
    throw new ActionRefusal("no_proposal", "The proposal is gone.");
  if (answered === undefined) {
    await spendUnrun(member, stored, "expired", "expired", now());
    throw new ActionRefusal(
      "expired",
      "The member did not answer before the proposal expired.",
    );
  }
  if (answered === "closed") {
    await spendUnrun(member, stored, "disconnected", "cancelled", now());
    return { declined: { ok: false, code: "cancelled" } };
  }
  if (answered.answer !== "accept") {
    const declined = answered.answer === "decline";
    await spendUnrun(
      member,
      stored,
      answered.answer,
      declined ? "declined" : "cancelled",
      now(),
    );
    return {
      declined: { ok: false, code: declined ? "declined" : "cancelled" },
    };
  }
  return { proposal: stored, typed: answered.content?.confirmText };
}

/**
 * Runs one proposal as the member, once. It asks the member first and runs
 * only on their approval, through the channel the proposal was first asked
 * on: the dashboard assistant's MCP elicitation for the assistant's own
 * token, which a chat that cannot be asked is refused before anything
 * happens, or else the member's Approvals tab of My AI agents, where only
 * they, signed in, decide. The Act capability, the act permission and the
 * fields hidden from AI are read again once the member confirmed. The proposal is spent before the first
 * request leaves, so a failed run spends it too; only a proposal whose
 * requests left counts toward the rate limit. A proposal the member declined,
 * cancelled, left unanswered, or confirmed but the DMS then refused is
 * recorded in the audit trail with that outcome.
 */
export async function execute(
  member: McpMember,
  reader: MemberClient,
  proposalId: string,
  channel: McpChannel | undefined,
  now: () => Date = () => new Date(),
): Promise<JsonObject> {
  const model = proposalModel(member);
  const loaded = await loadProposal(member, proposalId, now());
  const answer = onDashboard(loaded, !approvesInChat(member))
    ? await approved(member, channel, loaded, now)
    : await accepted(member, channel, loaded, now);
  if ("declined" in answer) return answer.declined;
  const { proposal, typed } = answer;
  if (proposal.usedAt !== undefined) throw alreadyRun();
  if (!(await mayAct(member))) {
    await spendUnrun(member, proposal, "actions_unavailable", "refused", now());
    throw new ActionRefusal(
      "actions_unavailable",
      "The Act capability is off, or this member may no longer act through an AI agent: nothing ran.",
    );
  }
  if (!confirmTextMatches(proposal, typed)) {
    await spendUnrun(
      member,
      proposal,
      "confirm_text_mismatch",
      "refused",
      now(),
    );
    throw new ActionRefusal(
      "confirm_text_mismatch",
      "The confirmation text does not match: propose the action again.",
    );
  }
  const hidden = await hiddenWriteRefusal(reader, proposal);
  if (hidden !== undefined) {
    await spendUnrun(member, proposal, hidden.code, "refused", now());
    throw hidden;
  }
  const ranAt = now();
  if (!(await model.transition(proposal, { usedAt: ranAt, ranAt }))) {
    throw alreadyRun();
  }
  const spent = (await model.find(proposal._id)) ?? proposal;
  if ((await ranInWindow(member, spent, ranAt)) > EXECUTES_PER_WINDOW) {
    await model.transition(spent, {
      ranAt: null,
      outcome: { ok: false, code: "rate_limited" },
    });
    auditUnrun(member, spent, "refused");
    throw rateLimited();
  }
  const outcome = await run(member, reader, spent);
  const latest = (await model.find(proposal._id)) ?? spent;
  await model.transition(latest, { outcome });
  return outcome;
}
