import { expect } from "chai";
import { z } from "zod";
import { ListAuditEvents } from "../../implementations/dms/audit-trail";
import { AGENT_TASKS_PAGE } from "../attachment-host/agent-tasks";
import { restoreAiConfig, setAgentActions } from "../helpers/action-tools";
import {
  ACT,
  ACTION_TOOLS,
  actionId,
  freshWorld,
  idOf,
  isArchived,
  OutcomeAnswer,
  proposed,
  refusalCode,
  taskPermissions,
  TEST_TIMEOUT_MS,
  toolCallError,
  world,
} from "../helpers/action-world";
import {
  approveAs,
  authorizationQuery,
  CONSENT_ROUTE,
  connectAgent,
  consentRequestOf,
  parseTokens,
  pkcePair,
  refreshTokens,
  registerAgent,
} from "../helpers/agent-oauth";
import { clientOf, listedTools, newMember } from "../helpers/data-tools";
import { approveUrl, executeOnce } from "../helpers/dashboard-approval";

const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const AGENT_NAME = "Claude Code (dms)";

const ConsentSchema = z.object({
  workspaces: z.array(
    z.object({ tenantId: z.string(), mayWrite: z.boolean() }),
  ),
});

async function offersWriteOnlyToActHolders(): Promise<void> {
  const w = await world();
  const withoutAct = await newMember(w.tenant, taskPermissions("archive"));
  const requestId = await consentRequestOf(
    authorizationQuery(await registerAgent(), pkcePair().challenge, {
      scope: "read write",
    }),
  );
  const mayWriteFor = async (person: typeof withoutAct) => {
    const shown = await clientOf(person).get(
      `${CONSENT_ROUTE}/requests/${requestId}`,
    );
    expect(shown.status, JSON.stringify(shown.data)).to.equal(HTTP_OK);
    return ConsentSchema.parse(shown.data).workspaces.find(
      (workspace) => workspace.tenantId === w.tenant,
    )?.mayWrite;
  };
  expect(await mayWriteFor(w.archiver)).to.equal(true);
  expect(await mayWriteFor(withoutAct)).to.equal(false);
  const refused = await approveAs(withoutAct, requestId, {
    tenantId: w.tenant,
    scope: "read-write",
  });
  expect(refused.status).to.equal(HTTP_FORBIDDEN);
}

async function runsActionsOnAReadWriteConnection(): Promise<void> {
  const w = await world();
  setAgentActions(true);
  const { clientId, tokens } = await connectAgent(
    w.archiver,
    "read-write",
    "read write",
  );
  expect(await listedTools(tokens.access_token)).to.include.members(
    ACTION_TOOLS,
  );
  const archive = await actionId(
    tokens.access_token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const rowId = idOf(w, "T-one");
  const preview = await proposed(tokens.access_token, {
    actionId: archive,
    input: { rowIds: [rowId] },
  });
  const refreshed = parseTokens(
    (await refreshTokens(clientId, tokens.refresh_token)).data,
  );
  expect(
    refusalCode(await executeOnce(refreshed.access_token, preview.proposalId)),
  ).to.equal("approval_pending");
  expect(await isArchived(w, rowId)).to.equal(false);
  const approved = await clientOf(w.archiver).post(
    approveUrl(preview.proposalId),
    {},
  );
  expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
  const outcome = OutcomeAnswer.parse(
    (await executeOnce(refreshed.access_token, preview.proposalId)).body,
  );
  expect(outcome.ok).to.equal(true);
  expect(await isArchived(w, rowId)).to.equal(true);
  const events = (
    await ListAuditEvents({ tenantId: w.tenant, limit: 50 })
  ).events.filter(
    (event) => event.action === "archive" && event.recordId === rowId,
  );
  expect(events).to.have.length(1);
  expect(events[0]?.actor).to.include({ kind: "agent", id: w.archiver.userId });
  expect(events[0]?.origin).to.include({ surface: "mcp", client: AGENT_NAME });
}

async function hidesActionsFromAReadConnection(): Promise<void> {
  const w = await world();
  setAgentActions(true);
  const { tokens } = await connectAgent(w.archiver, "read");
  const listed = await listedTools(tokens.access_token);
  expect(listed).to.include("data_list_pages");
  expect(listed.filter((name) => ACTION_TOOLS.includes(name))).to.deep.equal(
    [],
  );
  expect(
    await toolCallError(tokens.access_token, "list_actions", { page: "/x" }),
  ).to.match(/not available/);
}

async function offersNoWriteWhileActionsAreOff(): Promise<void> {
  const w = await world();
  setAgentActions(false);
  const requestId = await consentRequestOf(
    authorizationQuery(await registerAgent(), pkcePair().challenge, {
      scope: "read write",
    }),
  );
  const shown = await clientOf(w.archiver).get(
    `${CONSENT_ROUTE}/requests/${requestId}`,
  );
  expect(shown.status, JSON.stringify(shown.data)).to.equal(HTTP_OK);
  expect(
    ConsentSchema.parse(shown.data).workspaces.find(
      (workspace) => workspace.tenantId === w.tenant,
    )?.mayWrite,
  ).to.equal(false);
  const refused = await approveAs(w.archiver, requestId, {
    tenantId: w.tenant,
    scope: "read-write",
  });
  expect(refused.status).to.equal(HTTP_FORBIDDEN);
}

describe("[integration] /dms/mcp dashboard actions through an agent connection", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  afterEach(() => {
    restoreAiConfig();
  });

  it(
    `offers read and write on the consent page only to a member holding ${ACT} (fails if write is offered or granted without the act permission)`,
    offersWriteOnlyToActHolders,
  );

  it(
    "serves list_actions, propose_action and execute_action to a read-write connection, runs an action proposed before a refresh on the member's confirmation, and audits it as the agent's client (fails if connection tokens miss the action tools, a refresh orphans a proposal, or the audit loses the client name)",
    runsActionsOnAReadWriteConnection,
  );

  it(
    "offers no write on the consent page and refuses a read-write grant while ai.actions is false, to a member holding the act permission (fails if mayGrantWrite ignores the Act capability)",
    offersNoWriteWhileActionsAreOff,
  );

  it(
    "serves none of the action tools to a read connection, even to a member holding the act permission (fails if a read connection can list or propose actions)",
    hidesActionsFromAReadConnection,
  );
});
