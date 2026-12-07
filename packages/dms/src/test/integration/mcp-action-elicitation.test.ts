import { AI_READ_PERMISSION_ID } from "@antelopejs/interface-dms/ai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { z } from "zod";
import { McpActionProposalModel } from "../../db";
import { AGENT_TASKS_PAGE } from "../attachment-host/agent-tasks";
import {
  actionTokenOf,
  answerRequest,
  initializeSession,
  restoreAiConfig,
  setAgentActions,
  streamedExecute,
  type StreamedMessage,
  type TestToken,
} from "../helpers/action-tools";
import { mcpPost, newMember } from "../helpers/data-tools";
import {
  ACT,
  actionId,
  EXECUTES_PER_HOUR,
  execute,
  HOUR_MS,
  HTTP_ACCEPTED,
  HTTP_FORBIDDEN,
  idOf,
  isArchived,
  OutcomeAnswer,
  proposed,
  RefusalAnswer,
  refusalCode,
  taskPermissions,
  TEST_TIMEOUT_MS,
  type World,
  world,
  freshWorld,
  CHAT_CLIENT,
} from "../helpers/action-world";

const ListedToolsSchema = z.object({
  result: z.object({
    tools: z.array(
      z.object({
        name: z.string(),
        inputSchema: z.object({ properties: z.looseObject({}).optional() }),
      }),
    ),
  }),
});

async function elicitingSession(
  token: TestToken,
  name: string,
): Promise<string> {
  const session = `${name}-${Date.now()}`;
  await initializeSession(token.token, session, true);
  return session;
}

function elicitationOf(messages: StreamedMessage[]) {
  return messages.find((message) => message.method === "elicitation/create");
}

function resultOf(messages: StreamedMessage[]) {
  const last = messages.at(-1);
  const text = z
    .object({ content: z.array(z.object({ text: z.string() })) })
    .parse(last?.result).content[0]?.text;
  return OutcomeAnswer.parse(JSON.parse(text ?? "{}"));
}

function refusalOf(messages: StreamedMessage[]) {
  const last = messages.at(-1);
  const text = z
    .object({ content: z.array(z.object({ text: z.string() })) })
    .parse(last?.result).content[0]?.text;
  return RefusalAnswer.parse(JSON.parse(text ?? "{}")).error.code;
}

async function archiverWithToken(w: World) {
  const person = await newMember(w.tenant, [
    ACT,
    ...taskPermissions("archive", "restore", "viewArchived"),
  ]);
  return {
    person,
    token: await actionTokenOf(person, "read-write", CHAT_CLIENT),
  };
}

async function revokeAct(w: World, userId: string): Promise<void> {
  const member = await GetModel(TenantMemberModel, w.tenant).getByUser(userId);
  const [roleId] = member?.roleIds ?? [];
  expect(roleId).to.be.a("string");
  await GetModel(RoleModel, w.tenant).update(roleId ?? "", {
    permissions: [
      AI_READ_PERMISSION_ID,
      ...taskPermissions("archive", "restore", "viewArchived"),
    ],
  });
}

async function acceptsAfterAChange(
  w: World,
  token: TestToken,
  change: () => Promise<void> | void,
): Promise<void> {
  const session = await elicitingSession(token, "revoked");
  const archive = await actionId(token.token, AGENT_TASKS_PAGE, "archive");
  const row = idOf(w, "T-two");
  const preview = await proposed(token.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  const { messages } = await streamedExecute(
    token.token,
    session,
    preview.proposalId,
    async (request) => {
      await change();
      await answerRequest(token.token, session, String(request.id), {
        action: "accept",
      });
    },
  );
  expect(refusalOf(messages)).to.equal("actions_unavailable");
  expect(await isArchived(w, row)).to.equal(false);
  const stored = await GetModel(McpActionProposalModel, w.tenant).find(
    preview.proposalId,
  );
  expect(stored?.usedAt).to.be.instanceOf(Date);
  expect(stored?.outcome).to.deep.include({ code: "actions_unavailable" });
}

async function refusesAnAcceptAfterTheSwitchIsTurnedOff(): Promise<void> {
  const w = await world();
  await acceptsAfterAChange(w, w.ownerToken, () => setAgentActions(false));
}

async function refusesAnAcceptAfterTheActPermissionIsRevoked(): Promise<void> {
  const w = await world();
  const { person, token } = await archiverWithToken(w);
  await acceptsAfterAChange(w, token, () => revokeAct(w, person.userId));
}

async function leavesADeclinedProposalOutOfTheRateLimit(): Promise<void> {
  const w = await world();
  const { token } = await archiverWithToken(w);
  const model = GetModel(McpActionProposalModel, w.tenant);
  const now = new Date();
  for (let index = 0; index < EXECUTES_PER_HOUR - 1; index += 1) {
    await model.insert({
      _id: `ran-${token.id}-${index}`,
      revision: "r",
      userId: "x",
      rateKey: `token:${token.id}`,
      actionId: "x",
      kind: "archive",
      canonicalInput: "{}",
      requests: [],
      preview: {},
      createdAt: now,
      expiresAt: new Date(now.getTime() + HOUR_MS),
      usedAt: now,
      ranAt: now,
    });
  }
  const session = await elicitingSession(token, "declined-count");
  const archive = await actionId(token.token, AGENT_TASKS_PAGE, "archive");
  const restore = await actionId(token.token, AGENT_TASKS_PAGE, "restore");
  const row = idOf(w, "T-two");
  const declined = await proposed(token.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  await streamedExecute(
    token.token,
    session,
    declined.proposalId,
    async (request) => {
      await answerRequest(token.token, session, String(request.id), {
        action: "decline",
      });
    },
  );
  const archived = await proposed(token.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  expect(
    OutcomeAnswer.parse((await execute(token.token, archived.proposalId)).body)
      .ok,
  ).to.equal(true);
  await execute(
    w.ownerToken.token,
    (
      await proposed(w.ownerToken.token, {
        actionId: restore,
        input: { rowIds: [row] },
      })
    ).proposalId,
  );
}

async function asksAClientThatDeclaresElicitationInTheHeader(): Promise<void> {
  const w = await world();
  const session = `header-only-${Date.now()}`;
  const declared = { "mcp-client-capabilities": "tools, elicitation" };
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const row = idOf(w, "T-one");
  const answerWith = (action: string) => async (request: StreamedMessage) => {
    expect(await isArchived(w, row)).to.equal(false);
    await answerRequest(w.ownerToken.token, session, String(request.id), {
      action,
    });
  };
  const declined = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  const refused = await streamedExecute(
    w.ownerToken.token,
    session,
    declined.proposalId,
    answerWith("decline"),
    declared,
  );
  expect(elicitationOf(refused.messages)).to.not.equal(undefined);
  expect(resultOf(refused.messages)).to.include({
    ok: false,
    code: "declined",
  });
  expect(await isArchived(w, row)).to.equal(false);
  const accepted = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  const ran = await streamedExecute(
    w.ownerToken.token,
    session,
    accepted.proposalId,
    answerWith("accept"),
    declared,
  );
  expect(elicitationOf(ran.messages)).to.not.equal(undefined);
  expect(resultOf(ran.messages).ok).to.equal(true);
  expect(await isArchived(w, row)).to.equal(true);
  const restore = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "restore",
  );
  await execute(
    w.ownerToken.token,
    (
      await proposed(w.ownerToken.token, {
        actionId: restore,
        input: { rowIds: [row] },
      })
    ).proposalId,
  );
}

async function asksTheMemberRefusesAnotherMemberS(): Promise<void> {
  const w = await world();
  const session = await elicitingSession(w.ownerToken, "accept");
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const row = idOf(w, "T-one");
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  const stranger = await actionTokenOf(w.archiver, "read-write", CHAT_CLIENT);
  const answers: number[] = [];
  const { contentType, messages } = await streamedExecute(
    w.ownerToken.token,
    session,
    preview.proposalId,
    async (request) => {
      expect(await isArchived(w, row)).to.equal(false);
      const meta = z
        .looseObject({
          _meta: z.record(
            z.string(),
            z.looseObject({ proposalId: z.string() }),
          ),
        })
        .parse(request.params);
      expect(meta._meta["antelopejs.dms/actionPreview"]?.proposalId).to.equal(
        preview.proposalId,
      );
      const id = String(request.id);
      answers.push(
        await answerRequest(stranger.token, session, id, {
          action: "accept",
        }),
      );
      answers.push(
        await answerRequest(w.ownerToken.token, session, id, {
          action: "accept",
        }),
      );
    },
  );
  expect(contentType).to.match(/^text\/event-stream/);
  expect(elicitationOf(messages)).to.not.equal(undefined);
  expect(answers).to.deep.equal([HTTP_FORBIDDEN, HTTP_ACCEPTED]);
  expect(resultOf(messages).ok).to.equal(true);
  expect(await isArchived(w, row)).to.equal(true);
  const restore = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "restore",
  );
  await execute(
    w.ownerToken.token,
    (
      await proposed(w.ownerToken.token, {
        actionId: restore,
        input: { rowIds: [row] },
      })
    ).proposalId,
  );
}

async function spendsTheProposalAndWritesNothingOn(): Promise<void> {
  const w = await world();
  const session = await elicitingSession(w.ownerToken, "decline");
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
  const { messages } = await streamedExecute(
    w.ownerToken.token,
    session,
    preview.proposalId,
    async (request) => {
      await answerRequest(w.ownerToken.token, session, String(request.id), {
        action: "decline",
      });
    },
  );
  expect(resultOf(messages)).to.include({ ok: false, code: "declined" });
  expect(await isArchived(w, row)).to.equal(false);
  expect(
    refusalCode(await execute(w.ownerToken.token, preview.proposalId)),
  ).to.equal("declined");
}

async function refusesAClientThatCannotBeAsked(): Promise<void> {
  const w = await world();
  const plain = `plain-${Date.now()}`;
  await initializeSession(w.ownerToken.token, plain, false);
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const row = idOf(w, "T-one");
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [row] },
  });
  for (const session of [plain, `unseen-${Date.now()}`]) {
    const { contentType, messages } = await streamedExecute(
      w.ownerToken.token,
      session,
      preview.proposalId,
      () => Promise.resolve(),
    );
    expect(contentType).to.match(/^application\/json/);
    expect(refusalOf(messages)).to.equal("elicitation_required");
  }
  expect(await isArchived(w, row)).to.equal(false);
  const stored = await GetModel(McpActionProposalModel, w.tenant).find(
    preview.proposalId,
  );
  expect(stored?.usedAt).to.equal(undefined);
  const listed = await mcpPost(w.ownerToken.token, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
  });
  const tool = ListedToolsSchema.parse(listed.data).result.tools.find(
    (candidate) => candidate.name === "execute_action",
  );
  expect(Object.keys(tool?.inputSchema.properties ?? {})).to.deep.equal([
    "proposalId",
  ]);
}

async function assignsASessionIdToAnInitialize(): Promise<void> {
  const w = await world();
  expect(await initializeSession(w.ownerToken.token, undefined, true)).to.be.a(
    "string",
  );
}

describe("[integration] /dms/mcp dashboard actions: elicitation", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  beforeEach(async () => {
    setAgentActions(true);
  });

  after(async () => {
    restoreAiConfig();
  });

  describe("confirmation through elicitation", () => {
    it(
      "asks the member, refuses another member's answer, and runs on the member's accept (fails if it runs unasked or takes anyone's answer)",
      asksTheMemberRefusesAnotherMemberS,
    );

    it(
      "spends the proposal and writes nothing on decline (fails if a declined proposal runs or stays usable)",
      spendsTheProposalAndWritesNothingOn,
    );

    it(
      "refuses an accept that comes after the switch was turned off, writing nothing and spending the proposal (fails if the switch is read only before the member is asked)",
      refusesAnAcceptAfterTheSwitchIsTurnedOff,
    );

    it(
      "refuses an accept that comes after the member lost mcp.act, writing nothing and spending the proposal (fails if the act permission is read only before the member is asked)",
      refusesAnAcceptAfterTheActPermissionIsRevoked,
    );

    it(
      "leaves a declined proposal out of the hourly limit (fails if every spent proposal counts as run)",
      leavesADeclinedProposalOutOfTheRateLimit,
    );

    it(
      "asks a client that declares elicitation in the mcp-client-capabilities header of a session dms never saw initialize, and runs only on accept (fails if only the initialize record is read)",
      asksAClientThatDeclaresElicitationInTheHeader,
    );

    it(
      "refuses execute, writing nothing and leaving the proposal open, in a session that declared no elicitation and in one the DMS never saw initialize, and takes no confirmText argument (fails if a client's own tool approval can confirm an action)",
      refusesAClientThatCannotBeAsked,
    );

    it(
      "assigns a session id to an initialize that names none (fails if no Mcp-Session-Id comes back)",
      assignsASessionIdToAnInitialize,
    );
  });
});
