import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AuditOutcome } from "@antelopejs/interface-dms/audit-trail";
import { expect } from "chai";
import { z } from "zod";
import { McpActionProposalModel } from "../../db";
import { tenantEventsOnce } from "../helpers/audit-events";
import {
  AGENT_FLAGS_ROUTE,
  AGENT_TASKS_PAGE,
} from "../attachment-host/agent-tasks";
import {
  answerRequest,
  restoreAiConfig,
  setAgentActions,
  streamedExecute,
  type StreamedMessage,
} from "../helpers/action-tools";
import { clientOf, MCP_ROUTE } from "../helpers/data-tools";
import { getBaseUrl } from "../helpers/http";
import {
  actionId,
  execute,
  FlagCalls,
  freshWorld,
  idOf,
  isArchived,
  propose,
  proposed,
  refusalCode,
  TEST_TIMEOUT_MS,
  world,
  type World,
} from "../helpers/action-world";

const HTTP_CONFLICT = 409;
const CLOSE_WAIT_MS = 10_000;
const POLL_MS = 100;
const SHORT_EXPIRY_MS = 1500;

const FieldsPreview = z.looseObject({
  proposalId: z.string(),
  table: z.object({ title: z.string(), location: z.string() }),
  fields: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().optional(),
        value: z.unknown(),
      }),
    )
    .optional(),
});

const ElicitationParams = z.looseObject({ message: z.string() });

const elicitingHeaders = { "mcp-client-capabilities": "elicitation" };

/** Executes a proposal, answers its elicitation with `action`, and answers the message the member was shown. */
async function shownAndAnswered(
  w: World,
  proposalId: string,
  action: "decline" | "cancel",
): Promise<{ message: string; messages: StreamedMessage[] }> {
  const session = `shown-${Date.now()}`;
  let message = "";
  const { messages } = await streamedExecute(
    w.ownerToken.token,
    session,
    proposalId,
    async (request) => {
      message = ElicitationParams.parse(request.params).message;
      await answerRequest(w.ownerToken.token, session, String(request.id), {
        action,
      });
    },
    elicitingHeaders,
  );
  return { message, messages };
}

async function storedBodies(w: World, proposalId: string) {
  const stored = await GetModel(McpActionProposalModel, w.tenant).find(
    proposalId,
  );
  return (stored?.requests ?? []).map((request) => request.body ?? {});
}

/** Fails when a value the action sends in its body is not in the preview's fields, under its label. */
async function expectEveryBodyValueShown(
  w: World,
  preview: z.infer<typeof FieldsPreview>,
  labels: ReadonlyMap<string, string>,
): Promise<string> {
  const { message } = await shownAndAnswered(w, preview.proposalId, "decline");
  const bodies = await storedBodies(w, preview.proposalId);
  expect(bodies).to.not.have.length(0);
  for (const body of bodies) {
    for (const [id, value] of Object.entries(body)) {
      const label = labels.get(id);
      expect(preview.fields).to.deep.include({ id, label, value });
      expect(message).to.include(`${label}: ${JSON.stringify(value)}`);
    }
  }
  return message;
}

async function showsTheDialogValuesOfACustomAction(): Promise<void> {
  const w = await world();
  const flag = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "custom:flag",
  );
  const preview = FieldsPreview.parse(
    await proposed(w.ownerToken.token, {
      actionId: flag,
      input: { rowIds: [idOf(w, "T-one")], fields: { reason: "chosen-x" } },
    }),
  );
  expect(preview.table.title).to.equal("Agent tasks");
  const message = await expectEveryBodyValueShown(
    w,
    preview,
    new Map([["reason", "Reason"]]),
  );
  expect(message).to.match(/^Run "Flag" \(custom\) on Agent tasks\?/);
}

async function showsTheDialogValuesOfARestore(): Promise<void> {
  const w = await world();
  const row = idOf(w, "T-two");
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const archived = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  await execute(w.ownerToken.token, archived.proposalId);
  expect(await isArchived(w, row)).to.equal(true);
  const restore = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "restore",
  );
  const preview = FieldsPreview.parse(
    await proposed(w.ownerToken.token, {
      actionId: restore,
      input: { rowIds: [row], fields: { note: "back-x" } },
    }),
  );
  const message = await expectEveryBodyValueShown(
    w,
    preview,
    new Map([["note", "Note"]]),
  );
  expect(message).to.match(/^Run "Restore" \(restore\)/);
  expect(await isArchived(w, row)).to.equal(true);
}

async function takesTheFieldsOfAFetchedDialog(): Promise<void> {
  const w = await world();
  const note = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "custom:note",
  );
  const row = idOf(w, "T-one");
  expect(
    refusalCode(
      await propose(w.ownerToken.token, {
        actionId: note,
        input: { rowIds: [row] },
      }),
    ),
  ).to.equal("bad_input");
  const preview = FieldsPreview.parse(
    await proposed(w.ownerToken.token, {
      actionId: note,
      input: { rowIds: [row], fields: { reason: "fetched-x" } },
    }),
  );
  expect(preview.fields).to.deep.equal([
    { id: "reason", label: "Why", value: "fetched-x" },
  ]);
  const ran = await execute(w.ownerToken.token, preview.proposalId);
  expect(ran.isError, ran.text).to.equal(false);
  const calls = FlagCalls.parse(
    (await clientOf(w.owner).get(`${AGENT_FLAGS_ROUTE}/calls`)).data,
  ).calls;
  expect(calls.map((call) => call.body.reason)).to.include("fetched-x");
}

/** Expects the trail to hold `outcome` for the proposal's action on one record. */
async function expectOutcome(
  w: World,
  proposalId: string,
  recordId: string,
  outcome: AuditOutcome,
): Promise<void> {
  const stored = await GetModel(McpActionProposalModel, w.tenant).find(
    proposalId,
  );
  const events = await tenantEventsOnce(
    w.tenant,
    1,
    (event) =>
      event.actionId === stored?.actionId &&
      event.recordId === recordId &&
      event.outcome === outcome,
  );
  expect(events, `${outcome} events of ${recordId}`).to.have.length.above(0);
}

async function archiveProposal(w: World, label: string) {
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  return proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, label)] },
  });
}

async function storesTheAnswerAsTheDashboardDoes(): Promise<void> {
  const w = await world();
  for (const [action, code] of [
    ["decline", "declined"],
    ["cancel", "cancelled"],
  ] as const) {
    const { proposalId } = await archiveProposal(w, "T-one");
    await shownAndAnswered(w, proposalId, action);
    expect((await proposalWhenSettled(w, proposalId)).code).to.equal(code);
  }
}

async function recordsDeclinedExpiredAndRefusedProposals(): Promise<void> {
  const w = await world();
  const declined = await archiveProposal(w, "T-one");
  await shownAndAnswered(w, declined.proposalId, "decline");
  await expectOutcome(w, declined.proposalId, idOf(w, "T-one"), "declined");

  const expiring = await archiveProposal(w, "T-one");
  const model = GetModel(McpActionProposalModel, w.tenant);
  const stored = await model.find(expiring.proposalId);
  if (stored !== undefined) {
    await model.transition(stored, {
      expiresAt: new Date(Date.now() + SHORT_EXPIRY_MS),
    });
  }
  const { messages } = await streamedExecute(
    w.ownerToken.token,
    `expiring-${Date.now()}`,
    expiring.proposalId,
    () => Promise.resolve(),
    elicitingHeaders,
  );
  expect(JSON.stringify(messages.at(-1))).to.include("expired");
  await expectOutcome(w, expiring.proposalId, idOf(w, "T-one"), "expired");

  const refused = await archiveProposal(w, "T-one");
  const session = `refused-${Date.now()}`;
  await streamedExecute(
    w.ownerToken.token,
    session,
    refused.proposalId,
    async (request) => {
      setAgentActions(false);
      await answerRequest(w.ownerToken.token, session, String(request.id), {
        action: "accept",
      });
    },
    elicitingHeaders,
  );
  setAgentActions(true);
  await expectOutcome(w, refused.proposalId, idOf(w, "T-one"), "refused");
  expect(await isArchived(w, idOf(w, "T-one"))).to.equal(false);
}

async function proposalWhenSettled(
  w: World,
  proposalId: string,
): Promise<{ usedAt?: Date; code?: unknown }> {
  const model = GetModel(McpActionProposalModel, w.tenant);
  const deadline = Date.now() + CLOSE_WAIT_MS;
  while (Date.now() < deadline) {
    const stored = await model.find(proposalId);
    if (stored?.usedAt !== undefined) {
      return { usedAt: stored.usedAt, code: stored.outcome?.code };
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return {};
}

/** Opens execute_action's event stream, waits for the elicitation, then closes the request unanswered. */
async function closeOnceAsked(
  w: World,
  proposalId: string,
): Promise<string | undefined> {
  const closing = new AbortController();
  const response = await fetch(`${getBaseUrl()}${MCP_ROUTE}`, {
    method: "POST",
    signal: closing.signal,
    headers: {
      authorization: `Bearer ${w.ownerToken.token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-session-id": `closing-${Date.now()}`,
      "x-antelopejs-namespace": "default",
      ...elicitingHeaders,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "execute_action", arguments: { proposalId } },
    }),
  });
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes("elicitation/create")) {
    const chunk = await reader?.read();
    if (chunk === undefined || chunk.done) break;
    text += decoder.decode(chunk.value, { stream: true });
  }
  closing.abort();
  return /"id":"(dms-elicit:[0-9a-f]+)"/.exec(text)?.[1];
}

async function cancelsWhenTheRequestCloses(): Promise<void> {
  const w = await world();
  const row = idOf(w, "T-one");
  const preview = await archiveProposal(w, "T-one");
  const elicitationId = await closeOnceAsked(w, preview.proposalId);
  expect(elicitationId).to.be.a("string");
  const settled = await proposalWhenSettled(w, preview.proposalId);
  expect(settled.code).to.equal("disconnected");
  expect(
    await answerRequest(w.ownerToken.token, "late", elicitationId ?? "", {
      action: "accept",
    }),
  ).to.equal(HTTP_CONFLICT);
  expect(await isArchived(w, row)).to.equal(false);
  await expectOutcome(w, preview.proposalId, row, "cancelled");
}

describe("[integration] /dms/mcp dashboard actions: what the member confirms", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  beforeEach(async () => {
    setAgentActions(true);
  });

  after(async () => {
    restoreAiConfig();
  });

  it(
    "shows the dialog values a custom action sends, with their labels, in the preview and the elicitation's message (fails if a body value is missing from either)",
    showsTheDialogValuesOfACustomAction,
  );

  it(
    "shows the dialog values a restore sends, with their labels (fails if a built-in action's dialog values are hidden)",
    showsTheDialogValuesOfARestore,
  );

  it(
    "checks a confirm.from action's fields against the dialog it fetched, and sends them (fails if only the static dialog is read)",
    takesTheFieldsOfAFetchedDialog,
  );

  it(
    "records a declined, an expired and a refused-after-accept proposal in the audit trail (fails if a proposal that did not run leaves no trace)",
    recordsDeclinedExpiredAndRefusedProposals,
  );

  it(
    "stores a proposal declined or cancelled in the chat with the outcome a denial on the Approvals tab stores (fails if it stores the elicitation's own verb)",
    storesTheAnswerAsTheDashboardDoes,
  );

  it(
    "stops waiting and cancels the proposal when the request closes, so a late accept runs nothing (fails if the call keeps waiting for a client that left)",
    cancelsWhenTheRequestCloses,
  );
});
