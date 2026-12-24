import { GetModel } from "@antelopejs/interface-database-decorators";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { McpActionProposalModel } from "../../db";
import { AGENT_TASKS_PAGE } from "../attachment-host/agent-tasks";
import {
  restoreAiConfig,
  actionTokenOf,
  setAgentActions,
} from "../helpers/action-tools";
import {
  callTool,
  freshTenantId,
  listedTools,
  newMember,
  SALES_PAGE,
  sameUserIn,
} from "../helpers/data-tools";
import {
  ACT,
  ACTION_TOOLS,
  actionId,
  actionsOf,
  idOf,
  isArchived,
  propose,
  proposed,
  refusalCode,
  taskPermissions,
  TEST_TIMEOUT_MS,
  toolCallError,
  world,
  freshWorld,
} from "../helpers/action-world";

async function leavesTheActionToolsOutOfTools(): Promise<void> {
  const w = await world();
  setAgentActions(false);
  const listed = await listedTools(w.ownerToken.token);
  expect(listed).to.not.include.members(ACTION_TOOLS);
  expect(
    await toolCallError(w.ownerToken.token, "list_actions", { page: "/x" }),
  ).to.match(/not available/);
  setAgentActions(true);
  expect(await listedTools(w.ownerToken.token)).to.include.members(
    ACTION_TOOLS,
  );
}

async function refusesExecuteOnceTheSwitchGoesOff(): Promise<void> {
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

async function hidesTheActionToolsFromAMember(): Promise<void> {
  const w = await world();
  const member = await newMember(w.tenant, taskPermissions("archive"));
  const token = await actionTokenOf(member, "read-write");
  expect(await listedTools(token.token)).to.not.include.members([
    "execute_action",
  ]);
  expect(
    await toolCallError(token.token, "execute_action", { proposalId: "x" }),
  ).to.match(/not available/);
}

async function letsAReadTokenListAndPropose(): Promise<void> {
  const w = await world();
  const read = await actionTokenOf(w.owner, "read");
  const listed = await listedTools(read.token);
  expect(listed).to.include.members(["list_actions", "propose_action"]);
  expect(listed).to.not.include("execute_action");
  const archive = await actionId(read.token, AGENT_TASKS_PAGE, "archive");
  const preview = await proposed(read.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, "T-one")] },
  });
  expect(
    await toolCallError(read.token, "execute_action", {
      proposalId: preview.proposalId,
    }),
  ).to.match(/read-only/);
}

async function listsTheV1ActionsOfTwoModules(): Promise<void> {
  const w = await world();
  const tasks = (await actionsOf(w.ownerToken.token, AGENT_TASKS_PAGE)).map(
    (a) => a.id.split("#").pop(),
  );
  expect(tasks).to.have.members([
    "add",
    "edit",
    "archive",
    "restore",
    "custom:flag",
    "custom:mark",
    "custom:note",
    "custom:locked",
  ]);
  const sales = (await actionsOf(w.ownerToken.token, SALES_PAGE)).map(
    (a) => a.kind,
  );
  expect(sales).to.have.members(["add", "edit"]);
}

async function listsOnlyWhatTheMemberHoldsArchive(): Promise<void> {
  const w = await world();
  const lister = await actionTokenOf(w.lister, "read-write");
  const kinds = (await actionsOf(lister.token, AGENT_TASKS_PAGE)).map(
    (a) => a.kind,
  );
  expect(kinds).to.not.include.members(["archive", "restore"]);
  const archive = (await actionsOf(w.ownerToken.token, AGENT_TASKS_PAGE)).find(
    (a) => a.kind === "archive",
  );
  expect(
    refusalCode(
      await propose(lister.token, {
        actionId: archive?.id ?? "",
        input: { rowIds: [idOf(w, "T-one")] },
      }),
    ),
  ).to.equal("no_action");
}

async function requiresThePageAndTableAPermission(): Promise<void> {
  const w = await world();
  const table = `${AGENT_TASKS_PAGE}.content`;
  const member = await newMember(w.tenant, [
    ACT,
    `${table}.list`,
    `${table}.archive`,
  ]);
  const token = await actionTokenOf(member, "read-write");
  const answer = await callTool(token.token, "list_actions", {
    page: `/${AGENT_TASKS_PAGE}`,
  });
  expect(refusalCode(answer)).to.equal("no_page");
}

async function leavesNoProposalOfADeletedWorkspace(): Promise<void> {
  const deleted = await newMember(freshTenantId("deleted"), "owner");
  const other = await sameUserIn(deleted, freshTenantId("kept"), "owner");
  const proposalsIn = (tenantId: string) =>
    GetModel(McpActionProposalModel, tenantId).getAll();
  for (const owner of [deleted, other]) {
    const { token } = await actionTokenOf(owner, "read-write");
    await proposed(token, {
      actionId: await actionId(token, SALES_PAGE, "add"),
      input: { values: { label: "zq-new", amount: 1 } },
    });
    expect(await proposalsIn(owner.tenantId)).to.have.length(1);
  }

  await ExecuteHooks(Hook.TENANT_DELETED, deleted.tenantId);

  expect(await proposalsIn(deleted.tenantId)).to.deep.equal([]);
  expect(await proposalsIn(other.tenantId)).to.have.length(1);
}

describe("[integration] /dms/mcp dashboard actions: access and catalogue", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  beforeEach(async () => {
    setAgentActions(true);
  });

  after(async () => {
    restoreAiConfig();
  });

  describe("the switch and the act permission", () => {
    it(
      "leaves the action tools out of tools/list and refuses them while the switch is off (fails if dms lists or runs them regardless of the switch)",
      leavesTheActionToolsOutOfTools,
    );

    it(
      "refuses execute once the switch goes off after a proposal (fails if the switch is read once per session)",
      refusesExecuteOnceTheSwitchGoesOff,
    );

    it(
      "hides the action tools from a member without the act permission (fails if the member's table permissions alone open them)",
      hidesTheActionToolsFromAMember,
    );

    it(
      "lets a read token list and propose but not execute (fails if a read token reaches execute_action)",
      letsAReadTokenListAndPropose,
    );
  });

  describe("the catalogue", () => {
    it(
      "lists the v1 actions of two modules' pages for an owner, and none of the excluded custom actions (fails if a destructive, DELETE, typed, allMatching or page-URL action is listed)",
      listsTheV1ActionsOfTwoModules,
    );

    it(
      "lists only what the member holds: archive without restore's grant, nothing for a member who only lists (fails if the catalogue ignores the member's permissions)",
      listsOnlyWhatTheMemberHoldsArchive,
    );

    it(
      "requires the page and table a permission sits under (fails if a lone action grant opens the action)",
      requiresThePageAndTableAPermission,
    );
  });

  it(
    "leaves no proposal of a deleted workspace, and those of another (fails when the deletion leaves them to the nightly purge, or deletes them by member)",
    leavesNoProposalOfADeletedWorkspace,
  );
});
