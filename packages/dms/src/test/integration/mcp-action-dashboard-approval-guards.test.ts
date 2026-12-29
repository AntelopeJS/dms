import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { z } from "zod";
import { McpActionProposalModel } from "../../db";
import { JsonObjectSchema } from "../formal/helpers/json";
import {
  generateMemberAccessToken,
  verifyMemberToken,
} from "../../implementations/dms-auth";
import { restoreAiConfig, waitedExecute } from "../helpers/action-tools";
import { AGENT_TASKS_PAGE } from "../attachment-host/agent-tasks";
import {
  actionId,
  freshWorld,
  HTTP_FORBIDDEN,
  HTTP_OK,
  idOf,
  isArchived,
  OutcomeAnswer,
  proposed,
  RefusalAnswer,
  taskRows,
  TEST_TIMEOUT_MS,
  world,
} from "../helpers/action-world";
import { authorizedClient } from "../helpers/auth";
import {
  actionEventsOf,
  addTask,
  approveUrl,
  archiveProposal,
  denyUrl,
  dialogUrl,
  executeOnce,
  waitingFor,
  waitingIds,
} from "../helpers/dashboard-approval";
import { clientOf } from "../helpers/data-tools";

const TASKS = ["G-twice", "G-agent", "G-label", "G-dialog"] as const;
const KEY_LABEL = "$page.tasks.archive_one";
const SHARED_NAME = "G-same";

const ToolText = z.object({
  content: z.array(z.object({ text: z.string() })).min(1),
});

/** How one `execute_action` call ended: `ran`, `failed`, or its refusal code. */
function endOf(body: unknown): string {
  const refused = RefusalAnswer.safeParse(body);
  if (refused.success) return refused.data.error.code;
  return OutcomeAnswer.parse(body).ok ? "ran" : "failed";
}

async function runsAnApprovedProposalOnceForTwoCalls(): Promise<void> {
  const w = await world();
  const preview = await archiveProposal(w, "G-twice");
  let later = "";

  const { messages } = await waitedExecute(
    w.agentToken.token,
    `twice-${Date.now()}`,
    preview.proposalId,
    async () => {
      const approved = await clientOf(w.owner).post(
        approveUrl(preview.proposalId),
        {},
      );
      expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
      later = endOf(
        (await executeOnce(w.agentToken.token, preview.proposalId)).body,
      );
    },
  );
  const [text] = ToolText.parse(messages.at(-1)?.result).content;
  const waiting = endOf(JSON.parse(text?.text ?? "{}"));

  expect([waiting, later].sort()).to.deep.equal(["ran", "used"]);
  expect(await isArchived(w, idOf(w, "G-twice"))).to.equal(true);
}

async function refusesTheDecisionRoutesToAnAgentToken(): Promise<void> {
  const w = await world();
  const preview = await archiveProposal(w, "G-agent");
  const agent = authorizedClient(
    generateMemberAccessToken(await verifyMemberToken(w.agentToken.token))
      .token,
  );

  const dialog = await agent.get(dialogUrl(preview.proposalId));
  expect(dialog.status, JSON.stringify(dialog.data)).to.equal(HTTP_FORBIDDEN);
  for (const url of [approveUrl, denyUrl]) {
    const answer = await agent.post(url(preview.proposalId), {});
    expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_FORBIDDEN);
  }
  expect(await waitingIds(w.owner)).to.include(preview.proposalId);
  expect(await actionEventsOf(w.tenant, idOf(w, "G-agent"))).to.deep.equal([]);
}

const ImpactAnswer = z.object({
  impact: z.array(
    z.object({ label: z.string(), count: z.number().optional() }),
  ),
});

async function sendsATranslationKeyForTheDashboardToTranslate(): Promise<void> {
  const w = await world();
  const preview = await archiveProposal(w, "G-label");
  const model = GetModel(McpActionProposalModel, w.tenant);
  const stored = await model.find(preview.proposalId);
  expect(stored).to.not.equal(undefined);
  if (stored === undefined) return;
  const action = JsonObjectSchema.parse(stored.preview.action);
  await model.transition(stored, {
    preview: { ...stored.preview, action: { ...action, label: KEY_LABEL } },
  });

  const row = (await waitingFor(w.owner)).find(
    (entry) => entry._id === preview.proposalId,
  );
  expect(row?.action).to.deep.equal({ key: KEY_LABEL });
  const dialog = await clientOf(w.owner).get(dialogUrl(preview.proposalId));
  expect(dialog.status, JSON.stringify(dialog.data)).to.equal(HTTP_OK);
  const labels = ImpactAnswer.parse(dialog.data).impact.map(
    (line) => line.label,
  );
  expect(labels).to.include(KEY_LABEL).and.include("G-label");
}

async function listsEachRowOfOneNameInTheDialog(): Promise<void> {
  const w = await world();
  await addTask(w, SHARED_NAME);
  await addTask(w, SHARED_NAME);
  const rowIds = (await taskRows(w))
    .filter((row) => row.label === SHARED_NAME)
    .map((row) => row._id);
  expect(rowIds).to.have.length(2);
  const preview = await proposed(w.agentToken.token, {
    actionId: await actionId(w.agentToken.token, AGENT_TASKS_PAGE, "archive"),
    input: { rowIds },
  });

  const dialog = await clientOf(w.owner).get(dialogUrl(preview.proposalId));
  expect(dialog.status, JSON.stringify(dialog.data)).to.equal(HTTP_OK);
  const named = ImpactAnswer.parse(dialog.data).impact.filter(
    (line) => line.label === SHARED_NAME,
  );
  expect(named).to.have.length(2);
}

async function showsWhatTheActionsOwnDialogSays(): Promise<void> {
  const w = await world();
  const preview = await archiveProposal(w, "G-dialog");
  const model = GetModel(McpActionProposalModel, w.tenant);
  const stored = await model.find(preview.proposalId);
  expect(stored).to.not.equal(undefined);
  if (stored === undefined) return;
  await model.transition(stored, {
    preview: {
      ...stored.preview,
      dialog: {
        title: "$tasks.archive.title",
        description: "Its owner\nis told.",
        impact: [{ label: "Linked files", count: 3 }, { label: "Its history" }],
      },
    },
  });

  const dialog = await clientOf(w.owner).get(dialogUrl(preview.proposalId));
  expect(dialog.status, JSON.stringify(dialog.data)).to.equal(HTTP_OK);
  expect(ImpactAnswer.parse(dialog.data).impact.slice(-4)).to.deep.equal([
    { label: "$tasks.archive.title" },
    { label: "Its owner is told." },
    { label: "Linked files", count: 3 },
    { label: "Its history" },
  ]);
}

describe("[integration] /dms/mcp dashboard actions: approval guards and rows", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(async () => {
    const w = await freshWorld();
    await Promise.all(TASKS.map((label) => addTask(w, label)));
  });

  beforeEach(() => {
    restoreAiConfig();
  });

  after(() => {
    restoreAiConfig();
  });

  it(
    "runs an approved proposal once when a waiting call and a later call both read the approval (fails if a call that reads the approval after the other spent the proposal sends its requests again)",
    runsAnApprovedProposalOnceForTwoCalls,
  );

  it(
    "refuses the dialog, approve and deny routes to a token the DMS signed for an agent, and leaves the proposal waiting (fails if an agent can approve its own action through the page's row actions)",
    refusesTheDecisionRoutesToAnAgentToken,
  );

  it(
    "sends an action label that is a translation key to the page as a composed text and to the Approve dialog as its own line (fails if the member reads the raw `$` key in the table or the dialog)",
    sendsATranslationKeyForTheDashboardToTranslate,
  );

  it(
    "lists two rows of one name as two lines of the Approve dialog (fails if a line with a label already shown is left out, so the member approves more rows than they read)",
    listsEachRowOfOneNameInTheDialog,
  );

  it(
    "shows the title, the description and the impact of the action's own dialog in the Approve dialog, each on one line, as the chat does (fails if the member approves without the warning the dashboard shows for the same action)",
    showsWhatTheActionsOwnDialogSays,
  );
});
