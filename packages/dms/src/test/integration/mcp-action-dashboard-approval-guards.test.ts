import { expect } from "chai";
import { z } from "zod";
import {
  generateMemberAccessToken,
  verifyMemberToken,
} from "../../implementations/dms-auth";
import { setAgentActions, waitedExecute } from "../helpers/action-tools";
import {
  freshWorld,
  HTTP_FORBIDDEN,
  HTTP_OK,
  idOf,
  isArchived,
  OutcomeAnswer,
  RefusalAnswer,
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
  setApprovalRequired,
  waitingIds,
} from "../helpers/dashboard-approval";
import { clientOf } from "../helpers/data-tools";

const TASKS = ["G-twice", "G-agent"] as const;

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
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "G-twice");
  let later = "";

  const { messages } = await waitedExecute(
    w.ownerToken.token,
    `twice-${Date.now()}`,
    preview.proposalId,
    async () => {
      const approved = await clientOf(w.owner).post(
        approveUrl(preview.proposalId),
        {},
      );
      expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
      later = endOf(
        (await executeOnce(w.ownerToken.token, preview.proposalId)).body,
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
  await setApprovalRequired(w.owner, true);
  const preview = await archiveProposal(w, "G-agent");
  const agent = authorizedClient(
    generateMemberAccessToken(await verifyMemberToken(w.ownerToken.token))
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

describe("[integration] /dms/mcp dashboard actions: approval guards", function () {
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
    "runs an approved proposal once when a waiting call and a later call both read the approval (fails if a call that reads the approval after the other spent the proposal sends its requests again)",
    runsAnApprovedProposalOnceForTwoCalls,
  );

  it(
    "refuses the dialog, approve and deny routes to a token the DMS signed for an agent, and leaves the proposal waiting (fails if an agent can approve its own action through the page's row actions)",
    refusesTheDecisionRoutesToAnAgentToken,
  );
});
