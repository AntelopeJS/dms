import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  mockupNameSchema,
  proposeReply,
  stampSentReplies,
  unsentReplies,
} from "../../../mockup";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const SPEC = JSON.stringify({
  version: 1,
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [{ id: "kpi", type: "KpiCard", options: { title: "Revenue" } }],
    },
    { id: "quotes", title: "Quotes", tree: [] },
  ],
});

const ON_PAGE = { x: 0.4, y: 0.6 };
const ON_BLOCK = { x: 0.25, y: 0.5 };

const notesSchema = z.object({
  annotations: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      importedText: z.string().optional(),
      status: z.string(),
      page: z.string().optional(),
      path: z.string().optional(),
      offset: z.object({ x: z.number(), y: z.number() }),
      state: z.string().optional(),
      messages: z
        .array(
          z.object({
            from: z.string(),
            text: z.string(),
            outcome: z.string().optional(),
            sentAt: z.string().optional(),
          }),
        )
        .optional(),
      proposal: z.object({ text: z.string() }).optional(),
    }),
  ),
});

const DESK = mockupNameSchema.parse("desk");

const comment = (id: string, page: string, text: string) => ({
  id,
  page,
  text,
  offset: ON_PAGE,
});

/** Serves the mockup `desk` with no note before each test, and answers its owner and the calls that import comments into it and read its notes. */
function useImport() {
  const served = serveMockupRoutes(SPEC);
  let owner: AxiosInstance;
  let dir: string;

  before(() => {
    ({ owner, dir } = served());
  });

  beforeEach(async () => {
    await writeFile(
      join(dir, "mockups", "desk", "annotations.json"),
      JSON.stringify({ version: 3, annotations: [] }),
    );
  });

  return {
    owner: () => owner,
    mockups: () => join(dir, "mockups"),
    send: (...comments: unknown[]) =>
      owner.post(`${BASE}/desk/annotations/import`, { comments }),
    answer: (...answers: unknown[]) =>
      owner.post(`${BASE}/desk/annotations/import`, { comments: [], answers }),
    reply: (comment: string, reply: { text: string; outcome?: string }) =>
      owner.patch(`${BASE}/desk/annotations/customer-${comment}`, { reply }),
    notes: async () =>
      notesSchema.parse((await owner.get(`${BASE}/desk/annotations`)).data)
        .annotations,
  };
}

describe("[unit] mockup routes: a customer's comments", () => {
  const { owner, send, notes } = useImport();

  it("pins each comment on its block or its page as an open note, and reports one whose page is gone (fails when a comment lands elsewhere, or a lost one goes unsaid)", async () => {
    const imported = await send(
      {
        ...comment("on-block-1", "home", "Show the margin"),
        block: { path: "/pages/0/tree/0", offset: ON_BLOCK },
      },
      comment("on-page-1", "quotes", "Add the validity date"),
      comment("on-ghost-1", "ghost", "Where is this page?"),
    );

    expect(imported.data).to.deep.equal({
      added: ["on-block-1", "on-page-1"],
      updated: [],
      answered: [],
      unchanged: [],
      missing: ["on-ghost-1"],
    });
    expect(await notes()).to.deep.equal([
      {
        id: "customer-on-block-1",
        text: "Show the margin",
        importedText: "Show the margin",
        status: "open",
        page: "home",
        path: "/pages/0/tree/0",
        offset: ON_BLOCK,
      },
      {
        id: "customer-on-page-1",
        text: "Add the validity date",
        importedText: "Add the validity date",
        status: "open",
        page: "quotes",
        offset: ON_PAGE,
      },
    ]);
  });

  it("pins a comment on its page when its block is no longer there (fails when a changed page drops the comment)", async () => {
    const imported = await send({
      ...comment("lost-block", "home", "Too small"),
      block: { path: "/pages/0/tree/7", offset: ON_BLOCK },
    });

    expect(imported.data).to.have.deep.property("added", ["lost-block"]);
    const [note] = await notes();
    expect(note).to.deep.include({ page: "home", offset: ON_PAGE });
    expect(note).to.not.have.property("path");
  });

  it("adds nothing on a second import, even of a note the team reworded and resolved since, serves the customer's words beside the team's, and takes a text the customer changed, open again (fails when an import duplicates a note, undoes the team's wording, loses the customer's words or a correction)", async () => {
    await send(comment("comment-1", "home", "Bigger"));
    await owner().patch(`${BASE}/desk/annotations/customer-comment-1`, {
      text: "Title at 24px",
      status: "resolved",
    });

    const again = await send(comment("comment-1", "home", "Bigger"));
    const resolved = await notes();
    const changed = await send(comment("comment-1", "home", "Bigger, in red"));
    const reopened = await notes();

    expect(again.data).to.have.deep.property("unchanged", ["comment-1"]);
    expect(resolved).to.have.length(1);
    expect(resolved[0]).to.include({
      text: "Title at 24px",
      importedText: "Bigger",
      status: "resolved",
    });
    expect(changed.data).to.have.deep.property("updated", ["comment-1"]);
    expect(reopened).to.have.length(1);
    expect(reopened[0]).to.include({ text: "Bigger, in red", status: "open" });
  });

  it("never touches a note of the team (fails when a comment that carries its id replaces its text)", async () => {
    const own = await owner().post(`${BASE}/desk/annotations`, {
      page: "home",
      text: "Ours",
      offset: ON_PAGE,
    });
    const { id } = z.object({ id: z.string() }).parse(own.data);

    await send(comment(id, "home", "Theirs"));

    expect((await notes()).map(({ text }) => text)).to.deep.equal([
      "Ours",
      "Theirs",
    ]);
  });

  it("refuses the whole import when a comment is malformed, and answers 404 for no mockup (fails when a hostile id, spot or text is written)", async () => {
    const good = comment("comment-1", "home", "Fine");
    const refused = await Promise.all(
      [
        [{ ...good, id: "../../spec" }],
        [{ ...good, offset: { x: 4, y: 0 } }],
        [{ ...good, text: " " }],
        [{ ...good, text: "a".repeat(2001) }],
        [{ ...good, page: "/etc/passwd" }],
        [{ ...good, status: "resolved" }],
        [good, { ...good, id: "comment-2", block: { path: "x" } }],
        [],
      ].map((comments) => send(...comments)),
    );
    const noMockup = await owner().post(`${BASE}/ghost/annotations/import`, {
      comments: [good],
    });

    expect(refused.map(({ status }) => status)).to.deep.equal(
      Array.from({ length: 8 }, () => 400),
    );
    expect(await notes()).to.deep.equal([]);
    expect(noMockup.status).to.equal(404);
  });
});

describe("[unit] mockup routes: the conversation on a customer's comment", () => {
  const { owner, mockups, send, answer, reply, notes } = useImport();

  it("closes a comment on a fixed or refused reply alone, opens it on a planned one, and takes no reply on a note of the team (fails when a reply written by hand closes it, or a team note gets a conversation)", async () => {
    await send(
      comment("comment-1", "home", "Show the VAT per line"),
      comment("comment-2", "quotes", "Refund in cash"),
    );
    const team = await owner().post(`${BASE}/desk/annotations`, {
      page: "home",
      text: "Ours",
      offset: ON_PAGE,
    });
    const { id: teamId } = z.object({ id: z.string() }).parse(team.data);

    const statuses = [
      await reply("comment-1", { text: "The rate, the amount, or both?" }),
      await reply("comment-1", { text: "Both?", outcome: "question" }),
      await reply("comment-1", {
        text: "Each line shows both",
        outcome: "fixed",
      }),
      await reply("comment-2", { text: "Card only", outcome: "refused" }),
      await reply("comment-2", { text: "Under 50 euros", outcome: "planned" }),
    ].map(({ data }) => z.object({ status: z.string() }).parse(data).status);
    const onTeam = await owner().patch(`${BASE}/desk/annotations/${teamId}`, {
      reply: { text: "Hello", outcome: "fixed" },
    });
    const [first, second, own] = await notes();

    expect(statuses).to.deep.equal([
      "open",
      "open",
      "resolved",
      "resolved",
      "open",
    ]);
    expect(first.messages).to.deep.equal([
      { from: "team", text: "The rate, the amount, or both?" },
      { from: "team", text: "Both?", outcome: "question" },
      { from: "team", text: "Each line shows both", outcome: "fixed" },
    ]);
    expect(second.messages?.map(({ outcome }) => outcome)).to.deep.equal([
      "refused",
      "planned",
    ]);
    expect(onTeam.status).to.equal(409);
    expect(onTeam.data).to.deep.include({
      message: "$dms.refusals.mockup.note_not_customer",
    });
    expect(own).to.not.have.property("messages");
  });

  it("opens a closed comment again on the customer's answer, drops the proposal the AI made before it, and takes each answer once (fails when an answer leaves the comment closed, comes in twice, or the AI's stale reply stays to send)", async () => {
    await send(comment("comment-1", "home", "Show the VAT per line"));
    await reply("comment-1", {
      text: "Each line shows both",
      outcome: "fixed",
    });
    await proposeReply(
      DESK,
      "customer-comment-1",
      { text: "Stale", outcome: "planned" },
      mockups(),
    );

    const first = await answer(
      {
        id: "answer-0001",
        comment: "comment-1",
        text: "Not on the total",
        at: "2026-12-30T10:00:00.000Z",
      },
      {
        id: "answer-0002",
        comment: "gone-comment",
        text: "Hello?",
        at: "2026-12-30T10:00:00.000Z",
      },
    );
    const again = await answer({
      id: "answer-0001",
      comment: "comment-1",
      text: "Not on the total",
      at: "2026-12-30T10:00:00.000Z",
    });
    const [note] = await notes();

    expect(first.data).to.deep.equal({
      added: [],
      updated: [],
      answered: ["answer-0001"],
      unchanged: [],
      missing: ["answer-0002"],
    });
    expect(again.data).to.have.deep.property("unchanged", ["answer-0001"]);
    expect(note.status).to.equal("open");
    expect(note.proposal).to.equal(undefined);
    expect(note.messages?.map(({ from, text }) => [from, text])).to.deep.equal([
      ["team", "Each line shows both"],
      ["customer", "Not on the total"],
    ]);
  });

  it("stamps sent only the replies written before the customer file started, so one written meanwhile waits for the next file (fails when a reply leaves with a file drawn before its fix)", async () => {
    await send(comment("comment-1", "home", "Bigger"));
    await reply("comment-1", { text: "Bigger now", outcome: "fixed" });
    const started = await unsentReplies(DESK, mockups());
    await reply("comment-1", { text: "Bolder next time", outcome: "planned" });

    await stampSentReplies(
      DESK,
      started,
      new Date("2026-12-31T10:00:00.000Z"),
      mockups(),
    );
    const [note] = await notes();

    expect(note.messages?.map(({ sentAt }) => sentAt)).to.deep.equal([
      "2026-12-31T10:00:00.000Z",
      undefined,
    ]);
  });
});

describe("[unit] mockup routes: a customer's answer the team imports twice", () => {
  const { send, answer, notes } = useImport();

  it("keeps the text the customer wrote last, whichever mail comes in last (fails when an older mail undoes a newer answer, or a newer one is refused)", async () => {
    await send(comment("comment-1", "home", "Show the VAT per line"));
    const written = (text: string, at: string) => ({
      id: "answer-0001",
      comment: "comment-1",
      text,
      at,
    });

    const newer = await answer(
      written("Per line and total", "2026-12-30T10:00:00.000Z"),
    );
    const older = await answer(written("Per line", "2026-12-29T10:00:00.000Z"));
    const kept = await notes();
    const newest = await answer(
      written("Total only", "2026-12-31T10:00:00.000Z"),
    );
    const [note] = await notes();

    expect(newer.data).to.have.deep.property("answered", ["answer-0001"]);
    expect(older.data).to.have.deep.property("unchanged", ["answer-0001"]);
    expect(kept[0].messages?.map(({ text }) => text)).to.deep.equal([
      "Per line and total",
    ]);
    expect(newest.data).to.have.deep.property("answered", ["answer-0001"]);
    expect(note.messages?.map(({ text }) => text)).to.deep.equal([
      "Total only",
    ]);
  });
});

describe("[unit] mockup routes: the version of the annotations file", () => {
  const { mockups, send, reply, notes } = useImport();

  it("writes version 3 while no comment holds a conversation and version 4 once one does, and reads both (fails when a DMS from before conversations could read, and drop, a conversation)", async () => {
    const versionOnDisk = async () =>
      z
        .object({ version: z.number() })
        .parse(
          JSON.parse(
            await readFile(join(mockups(), "desk", "annotations.json"), "utf8"),
          ),
        ).version;

    await send(comment("comment-1", "home", "Bigger"));
    const plain = await versionOnDisk();
    await reply("comment-1", { text: "Bigger now", outcome: "fixed" });
    const talking = await versionOnDisk();
    const [note] = await notes();

    expect(plain).to.equal(3);
    expect(talking).to.equal(4);
    expect(note.messages?.map(({ text }) => text)).to.deep.equal([
      "Bigger now",
    ]);
  });
});

describe("[unit] mockup routes: a proposal of the AI after a merge", () => {
  const { mockups, notes } = useImport();

  it("serves no proposal the AI made before the customer's newest answer, as a merge of two branches brings back, and keeps one made since (fails when a stale reply stays to send, or a fresh one is lost)", async () => {
    const conversation = (
      id: string,
      answeredAt: string,
      proposedAt: string,
    ) => ({
      id,
      anchor: { page: "home" },
      offset: ON_PAGE,
      text: "Bigger",
      status: "open",
      createdAt: "2026-12-28T10:00:00.000Z",
      messages: [
        {
          id: `${id}-answer`,
          from: "customer",
          text: "Still small",
          at: answeredAt,
        },
      ],
      proposal: {
        text: `Proposed ${proposedAt}`,
        outcome: "fixed",
        at: proposedAt,
      },
    });
    await writeFile(
      join(mockups(), "desk", "annotations.json"),
      JSON.stringify({
        version: 3,
        annotations: [
          conversation(
            "customer-stale",
            "2026-12-30T10:00:00.000Z",
            "2026-12-29T10:00:00.000Z",
          ),
          conversation(
            "customer-fresh",
            "2026-12-29T10:00:00.000Z",
            "2026-12-30T10:00:00.000Z",
          ),
        ],
      }),
    );

    const [stale, fresh] = await notes();

    expect(stale.proposal).to.equal(undefined);
    expect(fresh.proposal).to.deep.equal({
      text: "Proposed 2026-12-30T10:00:00.000Z",
    });
  });
});

describe("[unit] mockup routes: a customer's comments on a state of a page", () => {
  const { send, notes } = useImport();

  it("keeps the state of the page a comment was written on, on its block or its page (fails when a comment on a state lands on the page itself)", async () => {
    await send(
      {
        ...comment("in-state-1", "home", "Say why it is empty"),
        block: { path: "/pages/0/tree/0", offset: ON_BLOCK },
        state: "empty",
      },
      {
        ...comment("in-state-2", "quotes", "Name the refusal"),
        state: "refused",
      },
    );

    expect(
      (await notes()).map(({ id, page, path, state }) => ({
        id,
        page,
        path,
        state,
      })),
    ).to.deep.equal([
      {
        id: "customer-in-state-1",
        page: "home",
        path: "/pages/0/tree/0",
        state: "empty",
      },
      {
        id: "customer-in-state-2",
        page: "quotes",
        path: undefined,
        state: "refused",
      },
    ]);
  });
});

describe("[unit] mockup routes: a customer's comments on a spec that does not parse", () => {
  const served = serveMockupRoutes(SPEC.slice(0, -10));

  it("refuses the import, and writes nothing (fails when every comment is reported on a page the mockup no longer has)", async () => {
    const { owner } = served();

    const refused = await owner.post(`${BASE}/desk/annotations/import`, {
      comments: [comment("comment-1", "home", "Fine")],
    });
    const kept = await owner.get(`${BASE}/desk/annotations`);

    expect(refused.status).to.equal(409);
    expect(refused.data).to.deep.include({
      message: "$dms.refusals.mockup.note_spec_invalid",
    });
    expect(kept.data).to.deep.equal({ annotations: [] });
  });
});
