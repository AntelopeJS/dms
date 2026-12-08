import { AGENT_TASKS_PAGE } from "../attachment-host/agent-tasks";
import { expect } from "chai";
import {
  restoreAiConfig,
  setAgentActions,
  setAiConfig,
} from "../helpers/action-tools";
import { listedTools } from "../helpers/data-tools";
import {
  ACTION_TOOLS,
  actionId,
  freshWorld,
  idOf,
  isArchived,
  proposed,
  TEST_TIMEOUT_MS,
  toolCallError,
  world,
  execute,
} from "../helpers/action-world";

async function offersNoActionToolWhileActionsAreOff(): Promise<void> {
  const w = await world();
  setAgentActions(false);
  expect(await listedTools(w.ownerToken.token)).to.not.include.members(
    ACTION_TOOLS,
  );
  for (const tool of ACTION_TOOLS) {
    expect(await listedTools(w.ownerToken.token)).to.not.include(tool);
    expect(
      await toolCallError(w.ownerToken.token, tool, { page: "/x" }),
    ).to.match(/not available/);
  }
}

async function offersNoActionToolToAnAgentConnectionWhileActionsAreOff(): Promise<void> {
  const w = await world();
  setAgentActions(false);
  expect(await listedTools(w.agentToken.token)).to.not.include.members(
    ACTION_TOOLS,
  );
}

async function refusesExecuteOnceActionsAreTurnedOff(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, "T-one")] },
  });
  setAgentActions(false);
  expect(
    await toolCallError(w.ownerToken.token, "execute_action", {
      proposalId: preview.proposalId,
    }),
  ).to.match(/not available/);
  expect(await isArchived(w, idOf(w, "T-one"))).to.equal(false);
}

async function runsAProposalWhileActionsAreOn(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, "T-two")] },
  });
  const ran = await execute(w.ownerToken.token, preview.proposalId);
  expect(ran.isError, ran.text).to.equal(false);
  expect(await isArchived(w, idOf(w, "T-two"))).to.equal(true);
}

async function offersTheActionToolsAgainOnceActionsAreBackOn(): Promise<void> {
  const w = await world();
  setAgentActions(false);
  setAgentActions(true);
  expect(await listedTools(w.ownerToken.token)).to.include.members(
    ACTION_TOOLS,
  );
  setAiConfig({ analyst: "data", actions: false });
  expect(await listedTools(w.ownerToken.token)).to.include("data_read_rows");
}

describe("[integration] /dms/mcp dashboard actions: the ai.actions switch", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  beforeEach(() => {
    restoreAiConfig();
  });

  after(() => {
    restoreAiConfig();
  });

  it(
    "lists no action tool and refuses a call to each while ai.actions is false, whatever the member holds (fails if the tools are offered by permission alone)",
    offersNoActionToolWhileActionsAreOff,
  );

  it(
    "lists no action tool to an agent token while ai.actions is false (fails if only the dashboard assistant's tools follow the switch)",
    offersNoActionToolToAnAgentConnectionWhileActionsAreOff,
  );

  it(
    "refuses execute of a proposal made while ai.actions was on once it is off, and keeps the row (fails if execute skips the switch re-check)",
    refusesExecuteOnceActionsAreTurnedOff,
  );

  it(
    "runs a proposal while ai.actions is on (fails if the switch refuses everything)",
    runsAProposalWhileActionsAreOn,
  );

  it(
    "offers the action tools again once ai.actions is back on and keeps data_read_rows with it off (fails if the switch is read once at boot or also turns off reading)",
    offersTheActionToolsAgainOnceActionsAreBackOn,
  );
});
