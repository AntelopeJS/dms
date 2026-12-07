import { MY_AI_AGENTS_PATH } from "@antelopejs/interface-dms/ai";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import {
  actionTokenOf,
  restoreAiConfig,
  setAiConfig,
} from "../helpers/action-tools";
import {
  AGENT_CLIENT,
  freshWorld,
  HTTP_OK,
  idOf,
  isArchived,
  TEST_TIMEOUT_MS,
  world,
  type World,
} from "../helpers/action-world";
import { clientOf, type Person } from "../helpers/data-tools";
import {
  addTask,
  approveUrl,
  archiveProposal,
  executeOnce,
} from "../helpers/dashboard-approval";
import { fakeClaudeSecret } from "../helpers/fake-credentials";

const HTTP_NOT_FOUND = 404;
const SUBSCRIPTION = pageRoutePath(MY_AI_AGENTS_PATH, "/subscription");
const HISTORY = pageRoutePath(MY_AI_AGENTS_PATH, "/history");

const HistoryAnswer = z.object({
  results: z.array(
    z.looseObject({
      recordId: z.string(),
      action: z.string(),
      actorId: z.string(),
      actorKind: z.string(),
    }),
  ),
  total: z.number(),
});

async function historyOf(person: Person) {
  const listed = await clientOf(person).get(HISTORY);
  expect(listed.status, JSON.stringify(listed.data)).to.equal(HTTP_OK);
  return HistoryAnswer.parse(listed.data);
}

async function archivedByAnAgent(
  w: World,
  person: Person,
  label: string,
): Promise<string> {
  await addTask(w, label);
  const token = await actionTokenOf(person, "read-write", AGENT_CLIENT);
  const preview = await archiveProposal(w, label, token);
  const approved = await clientOf(person).post(
    approveUrl(preview.proposalId),
    {},
  );
  expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
  const ran = await executeOnce(token.token, preview.proposalId);
  expect(ran.isError, ran.text).to.equal(false);
  expect(await isArchived(w, idOf(w, label))).to.equal(true);
  return idOf(w, label);
}

async function answersTheSubscriptionRoutesOnlyForMemberSubscriptions(): Promise<void> {
  const w = await world();
  const client = clientOf(w.owner);
  setAiConfig({ analyst: "data", actions: true, subscription: "member" });
  const banner = await client.get(SUBSCRIPTION);
  expect(banner.status, JSON.stringify(banner.data)).to.equal(HTTP_OK);
  expect((await client.post(`${SUBSCRIPTION}/unlink`, {})).status).to.equal(
    HTTP_OK,
  );

  setAiConfig({ analyst: "data", actions: true, subscription: "server" });
  expect((await client.get(SUBSCRIPTION)).status).to.equal(HTTP_NOT_FOUND);
  for (const [route, body] of [
    [
      "/claude",
      { kind: "api-key", secret: fakeClaudeSecret("api-key", "test") },
    ],
    ["/codex", { url: "http://localhost:1455/auth/callback?code=x" }],
    ["/unlink", {}],
  ] as const) {
    const refused = await client.post(`${SUBSCRIPTION}${route}`, body);
    expect(refused.status, route).to.equal(HTTP_NOT_FOUND);
  }
}

async function listsOnlyTheCallersAgentEventsInTheHistory(): Promise<void> {
  const w = await world();
  const ownerRow = await archivedByAnAgent(w, w.owner, "H-owner");
  const archiverRow = await archivedByAnAgent(w, w.archiver, "H-archiver");

  const mine = await historyOf(w.owner);
  expect(mine.results.length).to.be.greaterThan(0);
  expect(mine.results.map((row) => row.recordId)).to.include(ownerRow);
  expect(mine.results.map((row) => row.recordId)).to.not.include(archiverRow);
  for (const row of mine.results) {
    expect(row.actorId).to.equal(w.owner.userId);
    expect(row.actorKind).to.equal("agent");
  }

  const theirs = await historyOf(w.archiver);
  expect(theirs.results.map((row) => row.recordId)).to.include(archiverRow);
  expect(theirs.results.map((row) => row.recordId)).to.not.include(ownerRow);
  for (const row of theirs.results) {
    expect(row.actorId).to.equal(w.archiver.userId);
    expect(row.actorKind).to.equal("agent");
  }
}

async function leavesTheMembersOwnWritesOutOfTheHistory(): Promise<void> {
  const w = await world();
  await addTask(w, "H-by-hand");
  const mine = await historyOf(w.owner);
  expect(mine.results.map((row) => row.recordId)).to.not.include(
    idOf(w, "H-by-hand"),
  );
  expect(mine.results.every((row) => row.actorKind === "agent")).to.equal(true);
}

describe("[integration] Account > My AI agents", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  afterEach(() => {
    restoreAiConfig();
  });

  it(
    "answers the Subscription routes 404 unless ai.subscription is member and serves them when it is (fails if the tab's routes ignore the subscription, or are closed for members)",
    answersTheSubscriptionRoutesOnlyForMemberSubscriptions,
  );

  it(
    "lists in History only the agent events of the member who asks, the other member's left out (fails if the history is the workspace's audit log or filters on the workspace and not the actor)",
    listsOnlyTheCallersAgentEventsInTheHistory,
  );

  it(
    "leaves what the member did by hand out of History (fails if the history lists user events of the member)",
    leavesTheMembersOwnWritesOutOfTheHistory,
  );
});
