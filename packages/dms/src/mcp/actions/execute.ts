import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AuditEvent } from "@antelopejs/interface-dms/audit-trail";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { type McpActionProposal, McpActionProposalModel } from "../../db";
import { RecordAuditEvent } from "../../implementations/dms/audit-trail";
import type { McpChannel } from "../channel";
import { type JsonObject, JsonValueSchema } from "../json";
import type { MemberClient } from "../data/as-member";
import type { McpMember } from "../member";
import { mayAct } from "./availability";
import { EXECUTE_WINDOW_MS, EXECUTES_PER_WINDOW } from "./constants";
import { askMember } from "./elicitation";
import { PreviewSchema } from "./preview";
import { rateKeyOf } from "./propose";
import { ActionRefusal } from "./refusal";
import { isOk } from "./rows";

const ID_SEPARATOR = "#";
const TABLE_SEGMENT = 1;
const UNDOABLE_KINDS = new Set(["archive", "restore", "edit"]);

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
  if (proposal.usedAt !== undefined || proposal.answer !== undefined) {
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

function confirmTextMatches(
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

async function auditCustom(
  member: McpMember,
  proposal: McpActionProposal,
  rowIds: readonly string[],
): Promise<void> {
  const table = proposal.actionId.split(ID_SEPARATOR)[TABLE_SEGMENT] ?? "";
  const origin: AuditEvent["origin"] = { surface: "mcp" };
  if (member.client !== undefined) origin.client = member.client;
  if (member.tokenId !== undefined) origin.tokenId = member.tokenId;
  for (const recordId of rowIds) {
    await RecordAuditEvent({
      tenantId: member.tenantId,
      table,
      recordId,
      action: "action",
      actionId: proposal.actionId,
      changedFields: [],
      actor: {
        kind: "agent",
        id: String(member.user._id),
        name: member.user.name,
      },
      origin,
    });
  }
}

async function run(
  member: McpMember,
  reader: MemberClient,
  proposal: McpActionProposal,
): Promise<JsonObject> {
  const results: RowResult[] = [];
  for (const request of proposal.requests) {
    const answer = await reader.send(
      request.method,
      request.path,
      request.body,
    );
    const ok = isOk(answer.status);
    if (ok && proposal.kind === "custom")
      await auditCustom(member, proposal, request.rowIds);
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
  const ok = results.every((result) => result.ok);
  const outcome: JsonObject = {
    ok,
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

/** How the member's confirmation came, before the proposal runs. */
export type Confirmation =
  | { by: "elicitation"; channel: McpChannel }
  | { by: "client"; confirmText?: string };

/**
 * Runs one proposal as the member, once. With an elicitation session it asks
 * the member first and runs only on accept; a client without elicitation
 * confirmed through its own tool approval. The switch and the act permission
 * are read again once the member confirmed. The proposal is spent before the
 * first request leaves, so a failed run spends it too; only a proposal whose
 * requests left counts toward the rate limit.
 */
export async function execute(
  member: McpMember,
  reader: MemberClient,
  proposalId: string,
  confirmation: Confirmation,
  now: () => Date = () => new Date(),
): Promise<JsonObject> {
  let proposal = await loadProposal(member, proposalId, now());
  const model = GetModel(McpActionProposalModel, member.tenantId);
  let typed: JsonValue | undefined =
    confirmation.by === "client" ? confirmation.confirmText : undefined;
  if (confirmation.by === "elicitation") {
    const answered = await askMember(
      confirmation.channel,
      proposal,
      member.tenantId,
      () => now().getTime(),
    );
    if (answered === "busy") {
      throw new ActionRefusal(
        "pending",
        "This proposal is already waiting for the member's answer.",
      );
    }
    if (answered === undefined) {
      throw new ActionRefusal(
        "expired",
        "The member did not answer before the proposal expired.",
      );
    }
    const stored = await model.find(proposal._id);
    if (stored === undefined)
      throw new ActionRefusal("no_proposal", "The proposal is gone.");
    proposal = stored;
    if (answered.answer !== "accept") {
      await model.transition(proposal, {
        usedAt: now(),
        outcome: { ok: false, code: answered.answer },
      });
      return {
        ok: false,
        code: answered.answer === "decline" ? "declined" : "cancelled",
      };
    }
    typed = answered.content?.confirmText;
  }
  if (!(await mayAct(member))) {
    await model.transition(proposal, {
      usedAt: now(),
      outcome: { ok: false, code: "actions_unavailable" },
    });
    throw new ActionRefusal(
      "actions_unavailable",
      "Agent actions are turned off, or this member may no longer run them: nothing ran.",
    );
  }
  if (!confirmTextMatches(proposal, typed)) {
    await model.transition(proposal, {
      usedAt: now(),
      outcome: { ok: false, code: "confirm_text_mismatch" },
    });
    throw new ActionRefusal(
      "confirm_text_mismatch",
      "The confirmation text does not match: propose the action again.",
    );
  }
  const ranAt = now();
  if (!(await model.transition(proposal, { usedAt: ranAt, ranAt }))) {
    throw new ActionRefusal(
      "used",
      "This proposal was already run: propose the action again.",
    );
  }
  const spent = (await model.find(proposal._id)) ?? proposal;
  if ((await ranInWindow(member, spent, ranAt)) > EXECUTES_PER_WINDOW) {
    await model.transition(spent, {
      ranAt: null,
      outcome: { ok: false, code: "rate_limited" },
    });
    throw rateLimited();
  }
  let outcome: JsonObject;
  try {
    outcome = await run(member, reader, spent);
  } catch (error) {
    outcome = {
      ok: false,
      code: "request_failed",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
  const latest = (await model.find(proposal._id)) ?? spent;
  await model.transition(latest, { outcome });
  return outcome;
}
