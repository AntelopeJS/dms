import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { z } from "zod";
import { McpActionProposalModel } from "../../db";
import { runSweepExpiredProposals } from "../../crons";
import { AGENT_TASKS_PAGE } from "../attachment-host/agent-tasks";
import {
  actionTokenOf,
  setAgentActions,
  type StreamedMessage,
  waitedExecute,
} from "../helpers/action-tools";
import {
  actionId,
  freshWorld,
  HTTP_FORBIDDEN,
  HTTP_OK,
  idOf,
  isArchived,
  OutcomeAnswer,
  ProposalCallSchema,
  proposed,
  RefusalAnswer,
  refusalCode,
  SETTINGS_URL,
  TEST_TIMEOUT_MS,
  world,
  type World,
} from "../helpers/action-world";
import {
  actionEventsOf,
  addTask,
  APPROVALS_PAGE_PATH,
  approveUrl,
  denyUrl,
  dialogUrl,
  executeOnce,
  setApprovalRequired,
  waitingFor,
  waitingIds,
} from "../helpers/dashboard-approval";
import {
  clientOf,
  MCP_ROUTE,
  mcpPost,
  newMember,
  readerOf,
  SALES_PAGE,
} from "../helpers/data-tools";
import { getBaseUrl } from "../helpers/http";

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const MINUTE_MS = 60 * 1000;
const SETTLE_MS = 1500;
const EMPTY_OBJECT = "{}";

const SettingsAnswer = z.object({
  enabled: z.boolean(),
  approval_required: z.boolean(),
});

const DialogAnswer = z.looseObject({
  title: z.string(),
  description: z.string().optional(),
  fields: z
    .array(
      z.looseObject({
        id: z.string(),
        label: z.string().optional(),
        required: z.boolean().optional(),
      }),
    )
    .optional(),
});

const TASKS = [
  "D-pending",
  "D-approve",
  "D-stream",
  "D-deny",
  "D-expire",
  "D-switch",
  "D-late",
  "D-close",
  "D-text",
] as const;

function settle(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function archiveProposal(w: World, label: string, token = w.ownerToken) {
  const archive = await actionId(token.token, AGENT_TASKS_PAGE, "archive");
  return proposed(token.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, label)] },
  });
}

function outcomeOf(messages: StreamedMessage[]) {
  const text = z
    .object({ content: z.array(z.object({ text: z.string() })) })
    .parse(messages.at(-1)?.result).content[0]?.text;
  return OutcomeAnswer.parse(JSON.parse(text ?? EMPTY_OBJECT));
}

async function storedProposal(w: World, proposalId: string) {
  return GetModel(McpActionProposalModel, w.tenant).find(proposalId);
}

async function expire(w: World, proposalId: string): Promise<void> {
  const model = GetModel(McpActionProposalModel, w.tenant);
  const stored = await model.find(proposalId);
  expect(stored).to.not.equal(undefined);
  if (stored !== undefined) {
    await model.transition(stored, { expiresAt: new Date(Date.now() - 1) });
  }
}

async function givesAClientThatCannotWaitAPendingAnswerAndListsTheProposal(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const agent = await actionTokenOf(w.owner, "read-write", "claude-code");
  const preview = await archiveProposal(w, "D-pending", agent);
  const row = idOf(w, "D-pending");

  const answer = await executeOnce(agent.token, preview.proposalId);
  expect(refusalCode(answer)).to.equal("approval_pending");
  const detail = RefusalAnswer.parse(answer.body).error.detail;
  expect(detail).to.include(APPROVALS_PAGE_PATH);
  expect(detail).to.include("execute_action");
  expect(await isArchived(w, row)).to.equal(false);

  const listed = await waitingFor(w.owner);
  const mine = listed.find((entry) => entry._id === preview.proposalId);
  expect(mine, "the member's page lists the proposal").to.not.equal(undefined);
  expect(mine?.agent).to.equal("claude-code");
  expect(mine?.action).to.be.a("string").and.not.equal("");

  const other = w.archiver;
  expect(await waitingIds(other)).to.not.include(preview.proposalId);
  const refused = await clientOf(other).post(
    approveUrl(preview.proposalId),
    {},
  );
  expect(refused.status).to.equal(HTTP_NOT_FOUND);
  const denied = await clientOf(other).post(denyUrl(preview.proposalId), {});
  expect(denied.status).to.equal(HTTP_NOT_FOUND);
  expect(await waitingIds(w.owner)).to.include(preview.proposalId);
}

async function namesTheApprovalsPageInTheProposeNote(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const response = await mcpPost(
    w.ownerToken.token,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "propose_action",
        arguments: {
          actionId: archive,
          input: { rowIds: [idOf(w, "D-pending")] },
        },
      },
    },
    { "mcp-session-id": "note" },
  );
  const note = ProposalCallSchema.parse(response.data).result.content[1]?.text;
  expect(note).to.include(APPROVALS_PAGE_PATH);
  expect(note).to.include("execute_action");
  expect(note).to.not.include("elicitation form");
}

async function runsAnApprovedProposalAndRecordsTheApproval(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "D-approve");
  const row = idOf(w, "D-approve");

  const approved = await clientOf(w.owner).post(
    approveUrl(preview.proposalId),
    {},
  );
  expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
  expect(await isArchived(w, row)).to.equal(false);
  expect(await waitingIds(w.owner)).to.not.include(preview.proposalId);

  const ran = await executeOnce(w.ownerToken.token, preview.proposalId);
  expect(ran.isError, ran.text).to.equal(false);
  expect(OutcomeAnswer.parse(ran.body).ok).to.equal(true);
  expect(await isArchived(w, row)).to.equal(true);

  expect(await actionEventsOf(w.tenant, row)).to.deep.equal([
    { outcome: "approved", actorKind: "user", surface: "dashboard" },
  ]);
  expect(
    refusalCode(await executeOnce(w.ownerToken.token, preview.proposalId)),
  ).to.equal("used");
}

async function answersAWaitingCallWhenTheMemberApproves(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "D-stream");
  const row = idOf(w, "D-stream");

  const { contentType, messages } = await waitedExecute(
    w.ownerToken.token,
    `waiting-${Date.now()}`,
    preview.proposalId,
    async () => {
      expect(await isArchived(w, row)).to.equal(false);
      const approved = await clientOf(w.owner).post(
        approveUrl(preview.proposalId),
        {},
      );
      expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
    },
  );
  expect(contentType).to.match(/^text\/event-stream/);
  expect(outcomeOf(messages).ok).to.equal(true);
  expect(await isArchived(w, row)).to.equal(true);
}

async function spendsADeniedProposalAndAnswersDeclined(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "D-deny");
  const row = idOf(w, "D-deny");

  const { messages } = await waitedExecute(
    w.ownerToken.token,
    `denying-${Date.now()}`,
    preview.proposalId,
    async () => {
      const denied = await clientOf(w.owner).post(
        denyUrl(preview.proposalId),
        {},
      );
      expect(denied.status, JSON.stringify(denied.data)).to.equal(HTTP_OK);
    },
  );
  expect(outcomeOf(messages)).to.include({ ok: false, code: "declined" });
  expect(await isArchived(w, row)).to.equal(false);
  expect(
    refusalCode(await executeOnce(w.ownerToken.token, preview.proposalId)),
  ).to.equal("declined");
  expect(await waitingIds(w.owner)).to.not.include(preview.proposalId);

  const stored = await storedProposal(w, preview.proposalId);
  expect(stored?.usedAt).to.be.instanceOf(Date);
  expect(stored?.outcome).to.deep.include({ code: "declined" });
  expect(await actionEventsOf(w.tenant, row)).to.deep.equal([
    { outcome: "declined", actorKind: "user", surface: "dashboard" },
  ]);
  const again = await clientOf(w.owner).post(
    approveUrl(preview.proposalId),
    {},
  );
  expect(again.status).to.equal(HTTP_CONFLICT);
}

async function refusesAnApproveAfterExpiryAndSweepsTheProposalAsExpired(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "D-expire");
  const row = idOf(w, "D-expire");
  await expire(w, preview.proposalId);

  expect(await waitingIds(w.owner)).to.not.include(preview.proposalId);
  const late = await clientOf(w.owner).post(approveUrl(preview.proposalId), {});
  expect(late.status).to.equal(HTTP_CONFLICT);
  const stored = await storedProposal(w, preview.proposalId);
  expect(stored?.answer).to.equal(undefined);
  expect(await actionEventsOf(w.tenant, row)).to.deep.equal([]);

  const created = new Date();
  await GetModel(TenantModel).insert({
    _id: w.tenant,
    name: "Dashboard approval",
    createdAt: created,
    updatedAt: created,
  });
  await runSweepExpiredProposals(new Date(Date.now() + 2 * MINUTE_MS));
  const swept = await actionEventsOf(w.tenant, row);
  expect(swept.map((event) => event.outcome)).to.deep.equal(["expired"]);
  expect(await isArchived(w, row)).to.equal(false);
}

async function readsAndSavesTheSwitchThroughTheSettingsRoute(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, false);
  const read = await clientOf(w.owner).get(SETTINGS_URL);
  expect(SettingsAnswer.parse(read.data)).to.deep.include({
    enabled: true,
    approval_required: false,
  });

  const on = await clientOf(w.owner).post(SETTINGS_URL, {
    approval_required: true,
  });
  expect(SettingsAnswer.parse(on.data)).to.deep.include({
    enabled: true,
    approval_required: true,
  });
  expect(
    SettingsAnswer.parse((await clientOf(w.owner).get(SETTINGS_URL)).data)
      .approval_required,
  ).to.equal(true);

  const member = await newMember(w.tenant, readerOf(SALES_PAGE));
  expect((await clientOf(member).get(SETTINGS_URL)).status).to.equal(
    HTTP_FORBIDDEN,
  );
  const refused = await clientOf(member).post(SETTINGS_URL, {
    approval_required: false,
  });
  expect(refused.status).to.equal(HTTP_FORBIDDEN);
  expect(
    SettingsAnswer.parse((await clientOf(w.owner).get(SETTINGS_URL)).data)
      .approval_required,
  ).to.equal(true);

  for (const body of [{}, { approval_required: "yes" }, { other: true }]) {
    const bad = await clientOf(w.owner).post(SETTINGS_URL, body);
    expect(bad.status, JSON.stringify(body)).to.equal(HTTP_BAD_REQUEST);
  }
  const alone = await clientOf(w.owner).post(SETTINGS_URL, { enabled: true });
  expect(SettingsAnswer.parse(alone.data).approval_required).to.equal(true);
}

async function keepsTheDashboardChannelOfAProposalAfterTheSwitchIsOff(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "D-switch");
  await setApprovalRequired(w.owner, false);

  const answer = await executeOnce(w.ownerToken.token, preview.proposalId);
  expect(refusalCode(answer)).to.equal("approval_pending");
  expect(await waitingIds(w.owner)).to.include(preview.proposalId);
}

async function putsAProposalMadeBeforeTheSwitchOnThePageWhenExecuteFindsItOn(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, false);
  const preview = await archiveProposal(w, "D-late");
  expect(await waitingIds(w.owner)).to.not.include(preview.proposalId);
  await setApprovalRequired(w.owner, true);

  const answer = await executeOnce(w.ownerToken.token, preview.proposalId);
  expect(refusalCode(answer)).to.equal("approval_pending");
  expect(await waitingIds(w.owner)).to.include(preview.proposalId);
  expect(await isArchived(w, idOf(w, "D-late"))).to.equal(false);
}

async function leavesTheProposalOnThePageWhenTheWaitingRequestCloses(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "D-close");
  const row = idOf(w, "D-close");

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
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: {
        name: "execute_action",
        arguments: { proposalId: preview.proposalId },
      },
    }),
  });
  expect(response.headers.get("content-type")).to.match(/^text\/event-stream/);
  closing.abort();
  await settle(SETTLE_MS);

  const stored = await storedProposal(w, preview.proposalId);
  expect(stored?.usedAt).to.equal(undefined);
  expect(stored?.answer).to.equal(undefined);
  expect(await waitingIds(w.owner)).to.include(preview.proposalId);
  expect(await actionEventsOf(w.tenant, row)).to.deep.equal([]);

  const approved = await clientOf(w.owner).post(
    approveUrl(preview.proposalId),
    {},
  );
  expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
  const ran = await executeOnce(w.ownerToken.token, preview.proposalId);
  expect(OutcomeAnswer.parse(ran.body).ok).to.equal(true);
  expect(await isArchived(w, row)).to.equal(true);
}

async function checksTheTypedTextBeforeItWritesTheApproval(): Promise<void> {
  const w = await world();
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "D-text");
  const row = idOf(w, "D-text");
  const stored = await storedProposal(w, preview.proposalId);
  expect(stored).to.not.equal(undefined);
  if (stored === undefined) return;
  await GetModel(McpActionProposalModel, w.tenant).transition(stored, {
    preview: {
      ...stored.preview,
      dialog: { title: "Archive?", confirmText: "ARCHIVE D-text" },
    },
  });

  const dialog = await clientOf(w.owner).get(dialogUrl(preview.proposalId));
  expect(dialog.status, JSON.stringify(dialog.data)).to.equal(HTTP_OK);
  const [field] = DialogAnswer.parse(dialog.data).fields ?? [];
  expect(field).to.deep.include({ id: "confirmText", required: true });
  expect(field?.label).to.include("ARCHIVE D-text");

  for (const body of [{}, { confirmText: "archive d-text" }]) {
    const wrong = await clientOf(w.owner).post(
      approveUrl(preview.proposalId),
      body,
    );
    expect(wrong.status, JSON.stringify(body)).to.equal(HTTP_BAD_REQUEST);
  }
  expect(await waitingIds(w.owner)).to.include(preview.proposalId);
  expect(
    refusalCode(await executeOnce(w.ownerToken.token, preview.proposalId)),
  ).to.equal("approval_pending");

  const right = await clientOf(w.owner).post(approveUrl(preview.proposalId), {
    confirmText: "ARCHIVE D-text",
  });
  expect(right.status, JSON.stringify(right.data)).to.equal(HTTP_OK);
  const ran = await executeOnce(w.ownerToken.token, preview.proposalId);
  expect(OutcomeAnswer.parse(ran.body).ok).to.equal(true);
  expect(await isArchived(w, row)).to.equal(true);
}

describe("[integration] /dms/mcp dashboard actions: approval in the dashboard", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(async () => {
    const w = await freshWorld();
    await Promise.all(TASKS.map((label) => addTask(w, label)));
  });

  beforeEach(async () => {
    await setAgentActions(true);
  });

  after(async () => {
    const w = await world();
    await setApprovalRequired(w.owner, false);
    await setAgentActions(false);
  });

  it(
    "answers approval_pending to a client that can neither elicit nor stream, naming the page, lists the proposal for its member only and refuses another member's approve and deny (fails if the page lists every member's proposals, or the call runs or waits without a way to answer)",
    givesAClientThatCannotWaitAPendingAnswerAndListsTheProposal,
  );

  it(
    "names the approvals page and execute_action in the propose note, not the elicitation form (fails if the note still promises an elicitation)",
    namesTheApprovalsPageInTheProposeNote,
  );

  it(
    "runs a proposal its member approved on the page and records an approved event by that member from the dashboard (fails if approve does not unlock execute, or the audit log names the agent or no one)",
    runsAnApprovedProposalAndRecordsTheApproval,
  );

  it(
    "keeps a streaming execute_action waiting on the stream, then answers it ok when the member approves (fails if the call answers at once, or the approval is only read by a later call)",
    answersAWaitingCallWhenTheMemberApproves,
  );

  it(
    "spends a denied proposal, records one declined event, answers a waiting call and every later call declined, and writes nothing to the row (fails if a deny leaves the proposal usable, runs it, or records it twice)",
    spendsADeniedProposalAndAnswersDeclined,
  );

  it(
    "answers 409 to an approve after expiry and records nothing, then sweeps the pending proposal as expired (fails if an expired proposal can be approved, or the sweep skips a dashboard proposal)",
    refusesAnApproveAfterExpiryAndSweepsTheProposalAsExpired,
  );

  it(
    "reads and saves approval_required, refuses it to a member who does not hold the page and refuses a body that names none (fails if the switch is not stored, is open to every member or is not validated)",
    readsAndSavesTheSwitchThroughTheSettingsRoute,
  );

  it(
    "keeps a proposal on the dashboard after the workspace turns the switch off (fails if the channel follows the setting at execute time instead of where the proposal was asked)",
    keepsTheDashboardChannelOfAProposalAfterTheSwitchIsOff,
  );

  it(
    "puts a proposal made before the switch on the page when execute finds it on (fails if such a proposal falls back to an elicitation or never reaches the page)",
    putsAProposalMadeBeforeTheSwitchOnThePageWhenExecuteFindsItOn,
  );

  it(
    "leaves a proposal pending on the page when the waiting request closes, where an elicitation would be cancelled (fails if a closed request cancels or spends the proposal)",
    leavesTheProposalOnThePageWhenTheWaitingRequestCloses,
  );

  it(
    "refuses an approve whose typed text does not match the dialog's before it writes anything, and asks for the text in the dialog (fails if a typo approves, or the dialog omits the field)",
    checksTheTypedTextBeforeItWritesTheApproval,
  );
});
