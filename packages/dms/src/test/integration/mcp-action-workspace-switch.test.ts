import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { z } from "zod";
import { AGENT_TASKS_PAGE } from "../attachment-host/agent-tasks";
import { SystemStateModel, readWorkspaceAgentActionSettings } from "../../db";
import {
  actionTokenOf,
  setAgentActions,
  setWorkspaceAgentActions,
} from "../helpers/action-tools";
import {
  clientOf,
  freshTenantId,
  listedTools,
  newMember,
  readerOf,
  SALES_PAGE,
} from "../helpers/data-tools";
import {
  ACTION_TOOLS,
  actionId,
  freshWorld,
  HTTP_FORBIDDEN,
  HTTP_OK,
  idOf,
  isArchived,
  proposed,
  SETTINGS_URL,
  TEST_TIMEOUT_MS,
  toolCallError,
  world,
} from "../helpers/action-world";

const HTTP_BAD_REQUEST = 400;

const SettingsAnswer = z.object({
  enabled: z.boolean(),
  platform_enabled: z.boolean(),
  platform_owner: z.boolean(),
});

async function platformSwitch(): Promise<boolean | undefined> {
  return (await GetModel(SystemStateModel).getConfig())?.agent_actions_enabled;
}

async function refusesTheToolsOfAWorkspaceThatTurnedThemOff(): Promise<void> {
  const w = await world();
  const otherToken = await actionTokenOf(w.ownerB, "read-write");
  await setWorkspaceAgentActions(w.tenant, false);
  expect(await listedTools(w.ownerToken.token)).to.not.include.members(
    ACTION_TOOLS,
  );
  for (const tool of ACTION_TOOLS) {
    expect(
      await toolCallError(w.ownerToken.token, tool, { page: "/x" }),
    ).to.match(/not available/);
  }
  expect(await listedTools(otherToken.token)).to.include.members(ACTION_TOOLS);
}

async function refusesExecuteOnceTheWorkspaceTurnsThemOff(): Promise<void> {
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
  await setWorkspaceAgentActions(w.tenant, false);
  expect(
    await toolCallError(w.ownerToken.token, "execute_action", {
      proposalId: preview.proposalId,
    }),
  ).to.match(/not available/);
  expect(await isArchived(w, idOf(w, "T-one"))).to.equal(false);
}

async function keepsThePlatformSwitchAboveTheWorkspaces(): Promise<void> {
  const w = await world();
  await setAgentActions(false);
  await setWorkspaceAgentActions(w.tenant, true);
  expect(await listedTools(w.ownerToken.token)).to.not.include.members(
    ACTION_TOOLS,
  );
  expect(
    await toolCallError(w.ownerToken.token, "list_actions", { page: "/x" }),
  ).to.match(/not available/);
}

async function givesAWorkspaceOwnerOnlyTheirWorkspaceSwitch(): Promise<void> {
  const w = await world();
  const owner = await newMember(freshTenantId("ws-switch"), "workspace-owner");
  const read = await clientOf(owner).get(SETTINGS_URL);
  expect(read.status, JSON.stringify(read.data)).to.equal(HTTP_OK);
  expect(SettingsAnswer.parse(read.data)).to.deep.equal({
    enabled: true,
    platform_enabled: true,
    platform_owner: false,
  });

  const off = await clientOf(owner).post(SETTINGS_URL, { enabled: false });
  expect(off.status, JSON.stringify(off.data)).to.equal(HTTP_OK);
  expect(SettingsAnswer.parse(off.data).enabled).to.equal(false);
  expect(
    (await readWorkspaceAgentActionSettings(owner.tenantId)).enabled,
  ).to.equal(false);
  expect((await readWorkspaceAgentActionSettings(w.tenant)).enabled).to.equal(
    true,
  );

  const platform = await clientOf(owner).post(SETTINGS_URL, {
    platform_enabled: false,
  });
  expect(platform.status).to.equal(HTTP_FORBIDDEN);
  const both = await clientOf(owner).post(SETTINGS_URL, {
    enabled: true,
    platform_enabled: false,
  });
  expect(both.status).to.equal(HTTP_FORBIDDEN);
  expect(await platformSwitch()).to.equal(true);
  expect(
    (await readWorkspaceAgentActionSettings(owner.tenantId)).enabled,
  ).to.equal(false);
}

async function keepsThePageFromAPlainMember(): Promise<void> {
  const w = await world();
  const member = await newMember(w.tenant, readerOf(SALES_PAGE));
  expect((await clientOf(member).get(SETTINGS_URL)).status).to.equal(
    HTTP_FORBIDDEN,
  );
  expect(
    (await clientOf(member).post(SETTINGS_URL, { enabled: false })).status,
  ).to.equal(HTTP_FORBIDDEN);
  expect((await readWorkspaceAgentActionSettings(w.tenant)).enabled).to.equal(
    true,
  );
}

async function leavesTheSwitchesAloneOnABodyWithoutOne(): Promise<void> {
  const w = await world();
  for (const body of [{}, { other: true }, { enabled: "no" }]) {
    const answer = await clientOf(w.owner).post(SETTINGS_URL, body);
    expect(answer.status, JSON.stringify(body)).to.equal(HTTP_BAD_REQUEST);
  }
  expect((await readWorkspaceAgentActionSettings(w.tenant)).enabled).to.equal(
    true,
  );
  expect(await platformSwitch()).to.equal(true);
}

async function letsAPlatformOwnerTurnTheirWorkspaceOffAlone(): Promise<void> {
  const w = await world();
  const off = await clientOf(w.owner).post(SETTINGS_URL, { enabled: false });
  expect(SettingsAnswer.parse(off.data)).to.deep.equal({
    enabled: false,
    platform_enabled: true,
    platform_owner: true,
  });
  expect(await platformSwitch()).to.equal(true);
}

describe("[integration] /dms/mcp dashboard actions: the workspace's own switch", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  beforeEach(async () => {
    const w = await world();
    await setAgentActions(true);
    await setWorkspaceAgentActions(w.tenant, true);
  });

  after(async () => {
    const w = await world();
    await setWorkspaceAgentActions(w.tenant, true);
    await setAgentActions(false);
  });

  it(
    "refuses the action tools of a workspace that turned them off while another workspace of the same user keeps them (fails if the switch is platform-wide or ignored)",
    refusesTheToolsOfAWorkspaceThatTurnedThemOff,
  );

  it(
    "refuses execute once the workspace turns agent actions off after a proposal (fails if execute skips the workspace re-check)",
    refusesExecuteOnceTheWorkspaceTurnsThemOff,
  );

  it(
    "refuses the action tools while the platform is off even when the workspace is on (fails if the workspace switch overrides the platform's)",
    keepsThePlatformSwitchAboveTheWorkspaces,
  );

  it(
    "lets a workspace owner who is not the platform owner turn their workspace off and refuses them the platform's switch (fails if only platform owners reach the page, or a workspace owner can flip the platform)",
    givesAWorkspaceOwnerOnlyTheirWorkspaceSwitch,
  );

  it(
    "refuses the page to a member who does not hold it (fails if the page is open to every member)",
    keepsThePageFromAPlainMember,
  );

  it(
    "refuses a body with no switch, an unknown key or a non-boolean, and writes nothing (fails if the body is not validated strictly)",
    leavesTheSwitchesAloneOnABodyWithoutOne,
  );

  it(
    "lets a platform owner turn their own workspace off without touching the platform (fails if enabled writes the platform switch)",
    letsAPlatformOwnerTurnTheirWorkspaceOffAlone,
  );
});
