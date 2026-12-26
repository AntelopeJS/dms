import { expect } from "chai";
import { z } from "zod";
import {
  actionTokenOf,
  answerRequest,
  restoreAiConfig,
  type StreamedMessage,
  streamedExecute,
  waitedExecute,
} from "../helpers/action-tools";
import {
  AGENT_CLIENT,
  freshWorld,
  HTTP_OK,
  idOf,
  isArchived,
  TEST_TIMEOUT_MS,
  type World,
} from "../helpers/action-world";
import {
  addTask,
  approveUrl,
  archiveProposal,
} from "../helpers/dashboard-approval";
import { clientOf } from "../helpers/data-tools";
import { pageRoutePath } from "@antelopejs/interface-dms/page";

const WAITING_CALLS = 10;
const LABELS = Array.from(
  { length: WAITING_CALLS + 2 },
  (_, index) => `W-${index}`,
);

const CallAnswer = z.looseObject({
  ok: z.boolean(),
  error: z.object({ code: z.string() }).optional(),
});

/** What the call answered, its result being the last message of its stream. */
function answerOf(messages: StreamedMessage[]) {
  const text = z
    .object({ content: z.array(z.object({ text: z.string() })) })
    .parse(messages.at(-1)?.result).content[0]?.text;
  return CallAnswer.parse(JSON.parse(text ?? "{}"));
}

/** Lets calls through once `count` of them have started to wait. */
function gate(count: number) {
  let started = 0;
  let allStarted = () => {};
  let open = () => {};
  const full = new Promise<void>((resolve) => {
    allStarted = resolve;
  });
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  const pass = async () => {
    started += 1;
    if (started === count) allStarted();
    await opened;
  };
  return { full, open, pass };
}

const neverWaits = (): Promise<void> =>
  Promise.reject(new Error("the call waited past the limit"));

describe("[integration] /dms/mcp dashboard actions: the calls that wait for a member", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let w: World;

  before(async () => {
    restoreAiConfig();
    w = await freshWorld();
    for (const label of LABELS) await addTask(w, label);
  });

  it("answers approval_pending at once past the calls one agent may keep waiting, serves another agent, and lets the agent wait again after (fails if waiting calls are not counted, or never counted out)", async () => {
    const agent = w.agentToken.token;
    const { proposalId } = await archiveProposal(w, "W-0");
    const { full, open, pass } = gate(WAITING_CALLS);
    const waiting = Array.from({ length: WAITING_CALLS }, (_, index) =>
      waitedExecute(agent, `waiting-${index}`, proposalId, pass),
    );
    await full;

    const extra = await waitedExecute(agent, "extra", proposalId, neverWaits);
    expect(answerOf(extra.messages).error?.code).to.equal("approval_pending");
    expect(await isArchived(w, idOf(w, "W-0"))).to.equal(false);

    const otherAgent = await actionTokenOf(w.owner, "read-write", AGENT_CLIENT);
    const others = await archiveProposal(w, "W-2", otherAgent);
    const served = await waitedExecute(
      otherAgent.token,
      "other",
      others.proposalId,
      async () => {
        await clientOf(w.owner).post(approveUrl(others.proposalId), {});
      },
    );
    expect(answerOf(served.messages).ok).to.equal(true);

    const approved = await clientOf(w.owner).post(approveUrl(proposalId), {});
    expect(approved.status, JSON.stringify(approved.data)).to.equal(HTTP_OK);
    open();
    const answers = (await Promise.all(waiting)).map(({ messages }) =>
      answerOf(messages),
    );
    expect(answers.filter(({ ok }) => ok)).to.have.length(1);

    const next = await archiveProposal(w, "W-1");
    const later = await waitedExecute(
      agent,
      "later",
      next.proposalId,
      async () => {
        await clientOf(w.owner).post(approveUrl(next.proposalId), {});
      },
    );
    expect(later.contentType).to.match(/^text\/event-stream/);
    expect(answerOf(later.messages).ok).to.equal(true);
  });

  it("refuses to ask the member past the confirmations one chat may keep open, and leaves that proposal to ask later (fails if elicitations are not counted, or the refused proposal is spent)", async () => {
    const chat = w.ownerToken.token;
    const labels = LABELS.slice(-WAITING_CALLS + 1).concat("T-one", "T-two");
    const proposals: string[] = [];
    for (const label of labels) {
      proposals.push(
        (await archiveProposal(w, label, w.ownerToken)).proposalId,
      );
    }
    const last = proposals.pop() ?? "";
    const { full, open, pass } = gate(WAITING_CALLS);
    const ask = (proposalId: string, before: () => Promise<void>) =>
      streamedExecute(
        chat,
        `asking-${proposalId}`,
        proposalId,
        async ({ id }) => {
          await before();
          await answerRequest(chat, `asking-${proposalId}`, String(id), {
            action: "accept",
          });
        },
        { "mcp-client-capabilities": "elicitation" },
      );
    const waiting = proposals.map((proposalId) => ask(proposalId, pass));
    await full;

    const refused = await ask(last, neverWaits);
    expect(answerOf(refused.messages).error?.code).to.equal("pending");
    open();
    for (const { messages } of await Promise.all(waiting)) {
      expect(answerOf(messages).ok).to.equal(true);
    }
    const asked = await ask(last, () => Promise.resolve());
    expect(answerOf(asked.messages).ok).to.equal(true);
  });

  it("answers at once a waiting call whose member ends their agents' access (fails if the call waits for the expiry of a proposal that is gone)", async () => {
    await addTask(w, "W-ended");
    const { proposalId } = await archiveProposal(w, "W-ended");

    const ended = await waitedExecute(
      w.agentToken.token,
      "ended",
      proposalId,
      async () => {
        const signedOut = await clientOf(w.owner).delete(
          pageRoutePath("/settings/user/security", "/other-sessions"),
        );
        expect(signedOut.status).to.equal(HTTP_OK);
      },
    );

    expect(answerOf(ended.messages).error?.code).to.equal("no_proposal");
  });
});
