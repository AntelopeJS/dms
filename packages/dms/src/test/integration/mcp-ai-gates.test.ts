import { GetModel } from "@antelopejs/interface-database-decorators";
import { AI_READ_PERMISSION_ID } from "@antelopejs/interface-dms/ai";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { z } from "zod";
import { McpActionProposalModel } from "../../db";
import {
  actionTokenOf,
  answerRequest,
  restoreAiConfig,
  setAiConfig,
  streamedExecute,
} from "../helpers/action-tools";
import {
  ACTION_TOOLS,
  actionId,
  freshWorld,
  HTTP_ACCEPTED,
  HTTP_FORBIDDEN,
  HTTP_OK,
  idOf,
  isArchived,
  proposed,
  refusalCode,
  TEST_TIMEOUT_MS,
  world,
  type World,
  ACT,
} from "../helpers/action-world";
import { AGENT_TASKS_PAGE } from "../attachment-host/agent-tasks";
import {
  actionEventsOf,
  executeOnce,
  waitingIds,
} from "../helpers/dashboard-approval";
import {
  freshTenantId,
  listedTools,
  mcpPost,
  memberTokenOf,
  newMember,
  readerOf,
  SALES_PAGE,
} from "../helpers/data-tools";

const HTTP_NOT_FOUND = 404;
const HTTP_UNAUTHORIZED = 401;
const PING = { jsonrpc: "2.0" as const, id: 1, method: "ping" };
const ELICITING = { "mcp-client-capabilities": "elicitation" };

async function answersAMemberBearerNotFoundWhileReadIsOff(): Promise<void> {
  const w = await world();
  setAiConfig({ analyst: false });
  const bearer = await memberTokenOf(w.owner);
  const refused = await mcpPost(bearer, PING);
  expect(refused.status, JSON.stringify(refused.data)).to.equal(HTTP_NOT_FOUND);
  expect(refused.data).to.deep.equal({ error: "not_found" });
  expect(refused.headers["www-authenticate"]).to.equal(undefined);

  restoreAiConfig();
  expect((await mcpPost(bearer, PING)).status).to.equal(HTTP_OK);
}

async function answersNoBearerAPlainUnauthorizedWhileReadIsOff(): Promise<void> {
  setAiConfig({ analyst: false });
  const refused = await mcpPost(undefined, PING);
  expect(refused.status).to.equal(HTTP_UNAUTHORIZED);
  expect(refused.data).to.deep.equal({ error: "unauthorized" });
  expect(refused.headers["www-authenticate"]).to.equal(undefined);

  restoreAiConfig();
  const challenged = await mcpPost(undefined, PING);
  expect(challenged.status).to.equal(HTTP_UNAUTHORIZED);
  expect(String(challenged.headers["www-authenticate"])).to.match(
    /^Bearer resource_metadata="/,
  );
}

async function serves(token: string): Promise<void> {
  const answer = await mcpPost(token, PING);
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
}

async function readRoleOf(
  w: World,
  userId: string,
): Promise<{ roleId: string; permissions: string[] }> {
  const membership = await GetModel(TenantMemberModel, w.tenant).getByUser(
    userId,
  );
  const [roleId] = membership?.roleIds ?? [];
  expect(roleId, "the member holds no role").to.be.a("string");
  const roles = await GetModel(RoleModel, w.tenant).getAll();
  const role = roles.find((candidate) => candidate._id === roleId);
  return { roleId: roleId ?? "", permissions: role?.permissions ?? [] };
}

async function refusesARoleMemberWithoutReadAndServesThemWithIt(): Promise<void> {
  const w = await world();
  const member = await newMember(w.tenant, [ACT, ...readerOf(SALES_PAGE)], {
    aiRead: false,
  });
  const token = await memberTokenOf(member);
  const refused = await mcpPost(token, PING);
  expect(refused.status).to.equal(HTTP_FORBIDDEN);
  expect(refused.data).to.deep.equal({ error: "read_not_permitted" });

  const { roleId, permissions } = await readRoleOf(w, member.userId);
  expect(permissions).to.not.include(AI_READ_PERMISSION_ID);
  await GetModel(RoleModel, w.tenant).update(roleId, {
    permissions: [...permissions, AI_READ_PERMISSION_ID],
  });
  await serves(token);
  expect(await listedTools(token)).to.include("data_list_pages");

  await GetModel(RoleModel, w.tenant).update(roleId, { permissions });
  expect((await mcpPost(token, PING)).status).to.equal(HTTP_FORBIDDEN);
}

async function keepsARoleMadeAfterStartWithoutRead(): Promise<void> {
  const w = await world();
  const member = await newMember(w.tenant, readerOf(SALES_PAGE), {
    aiRead: false,
  });
  const refused = await mcpPost(await memberTokenOf(member), PING);
  expect(refused.status).to.equal(HTTP_FORBIDDEN);
  const owner = await newMember(w.tenant, "workspace-owner");
  await serves(await memberTokenOf(owner));
}

async function givesATenantOwnerReadAndTheActionTools(): Promise<void> {
  const owner = await newMember(freshTenantId("ai-owner"), "workspace-owner");
  const token = await actionTokenOf(owner, "read-write");
  expect(await listedTools(token.token)).to.include.members([
    "data_list_pages",
    ...ACTION_TOOLS,
  ]);
}

async function sendsAnAgentProposalToTheDashboardWhateverItDeclares(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.agentToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const preview = await proposed(w.agentToken.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, "T-one")] },
  });
  const stored = await GetModel(McpActionProposalModel, w.tenant).find(
    preview.proposalId,
  );
  expect(stored?.approvalRequestedAt).to.be.instanceOf(Date);
  expect(await waitingIds(w.owner)).to.include(preview.proposalId);

  const answer = await mcpPost(
    w.agentToken.token,
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "execute_action",
        arguments: { proposalId: preview.proposalId },
      },
    },
    { ...ELICITING, "mcp-session-id": "agent-declares" },
  );
  const text = z
    .object({
      result: z.object({ content: z.array(z.object({ text: z.string() })) }),
    })
    .parse(answer.data).result.content[0]?.text;
  expect(JSON.parse(text ?? "{}")).to.deep.include({ ok: false });
  expect(String(text)).to.include("approval_pending");
  expect(await isArchived(w, idOf(w, "T-one"))).to.equal(false);
  expect(await actionEventsOf(w.tenant, idOf(w, "T-one"))).to.deep.equal([]);
}

async function keepsAChatProposalOffTheDashboard(): Promise<void> {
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
  const stored = await GetModel(McpActionProposalModel, w.tenant).find(
    preview.proposalId,
  );
  expect(stored?.approvalRequestedAt).to.equal(undefined);
  expect(await waitingIds(w.owner)).to.not.include(preview.proposalId);
}

async function refusesAnElicitationAnswerFromATokenThatIsNotTheAssistants(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const row = idOf(w, "T-two");
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  const session = "stolen-answer";
  const statuses: number[] = [];
  const { messages } = await streamedExecute(
    w.ownerToken.token,
    session,
    preview.proposalId,
    async (request) => {
      if (request.method !== "elicitation/create") return;
      const id = String(request.id);
      statuses.push(
        await answerRequest(w.agentToken.token, session, id, {
          action: "accept",
        }),
      );
      expect(await isArchived(w, row)).to.equal(false);
      statuses.push(
        await answerRequest(w.ownerToken.token, session, id, {
          action: "accept",
        }),
      );
    },
    ELICITING,
  );
  expect(statuses).to.deep.equal([HTTP_FORBIDDEN, HTTP_ACCEPTED]);
  expect(messages.at(-1)?.result).to.not.equal(undefined);
  expect(await isArchived(w, row)).to.equal(true);
}

async function refusesAnElicitationAnswerFromAnAgentTokenForAnyId(): Promise<void> {
  const w = await world();
  const status = await answerRequest(
    w.agentToken.token,
    "any-session",
    "dms-elicit:0000",
    { action: "accept" },
  );
  expect(status).to.equal(HTTP_FORBIDDEN);
}

async function keepsTheDashboardChannelForAnAgentWithoutAnExecuteStream(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.agentToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const preview = await proposed(w.agentToken.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, "T-one")] },
  });
  expect(
    refusalCode(await executeOnce(w.agentToken.token, preview.proposalId)),
  ).to.equal("approval_pending");
}

describe("[integration] /dms/mcp the AI gates: Read, the permission and who approves", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  beforeEach(() => {
    restoreAiConfig();
  });

  after(() => {
    restoreAiConfig();
  });

  it(
    "answers a member bearer 404 not_found, with no challenge, while ai.analyst is false, and serves it again once Read is on (fails if the member side of /dms/mcp is served, or stays closed, whatever ai.analyst says)",
    answersAMemberBearerNotFoundWhileReadIsOff,
  );

  it(
    "answers a request with no bearer a plain 401, with no WWW-Authenticate, while ai.analyst is false, and the OAuth challenge while it is on (fails if a deployment with Read off still sends clients to authorize)",
    answersNoBearerAPlainUnauthorizedWhileReadIsOff,
  );

  it(
    "answers a role member without 'Read through an AI agent' 403 read_not_permitted, serves them once their role holds it and refuses them again once it does not (fails if the permission is read once at token issue or not at all)",
    refusesARoleMemberWithoutReadAndServesThemWithIt,
  );

  it(
    "keeps a role made after start from holding 'Read through an AI agent' while a workspace owner is served (fails if every role holds it by default, or owners need a role for it)",
    keepsARoleMadeAfterStartWithoutRead,
  );

  it(
    "gives a workspace owner who is not the platform owner Read and the action tools (fails if the owner grant stops at platform owners)",
    givesATenantOwnerReadAndTheActionTools,
  );

  it(
    "puts a proposal of a session token issued to another client than the assistant on the dashboard, and answers execute approval_pending even when the client declares elicitation (fails if a client's own elicitation approves its proposals)",
    sendsAnAgentProposalToTheDashboardWhateverItDeclares,
  );

  it(
    "leaves a proposal of the assistant's own token off the dashboard (fails if every proposal goes to the Approvals tab)",
    keepsAChatProposalOffTheDashboard,
  );

  it(
    "answers 403 to the elicitation answer of a session token that is not the assistant's, runs nothing, and still takes the assistant's own answer (fails if approvesInChat checks the member and not the token's client)",
    refusesAnElicitationAnswerFromATokenThatIsNotTheAssistants,
  );

  it(
    "answers 403 to an elicitation answer from a token that is not the assistant's whatever id it names (fails if the refusal waits on the proposal lookup)",
    refusesAnElicitationAnswerFromAnAgentTokenForAnyId,
  );

  it(
    "answers approval_pending to an agent token that cannot stream (fails if a client that declares nothing is asked in chat)",
    keepsTheDashboardChannelForAnAgentWithoutAnExecuteStream,
  );
});
