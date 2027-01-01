import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { proposeReply, readVersions, recordVersion } from "../../../mockup";
import {
  comment,
  DESK,
  DESK_SPEC,
  ON_PAGE,
  useImport,
} from "../../helpers/customer-comments";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const ON_BLOCK = { x: 0.25, y: 0.5 };

describe("[unit] mockup routes: a customer's comments", () => {
  const { owner, mockups, send, notes } = useImport();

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
      withdrawn: [],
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
    await writeFile(
      join(mockups(), "desk", "annotations.json"),
      JSON.stringify({
        version: 3,
        annotations: [
          {
            id: "customer-comment-1",
            anchor: { page: "home" },
            offset: ON_PAGE,
            text: "Title at 24px",
            importedText: "Bigger",
            status: "resolved",
            createdAt: "2026-12-28T10:00:00.000Z",
            resolvedAt: "2026-12-29T10:00:00.000Z",
          },
        ],
      }),
    );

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
      withdrawn: [],
    });
    expect(again.data).to.have.deep.property("unchanged", ["answer-0001"]);
    expect(note.status).to.equal("open");
    expect(note.proposal).to.equal(undefined);
    expect(note.messages?.map(({ from, text }) => [from, text])).to.deep.equal([
      ["team", "Each line shows both"],
      ["customer", "Not on the total"],
    ]);
  });
});

describe("[unit] mockup routes: a customer's mails in any order", () => {
  const { send, reply, notes, owner, mockups } = useImport();

  it("keeps on a comment the version of the file it was written in, and the newest one for a mail that names none or one past it (fails when a comment shows a version recorded after the file it came from)", async () => {
    for (const [index, id] of ["one", "two", "three"].entries()) {
      await recordVersion(
        mockups(),
        DESK,
        { version: 1, pages: [{ id }] },
        { by: "you", at: new Date(Date.UTC(2026, 11, 1 + index * 3)) },
      );
    }
    const newest = (await readVersions(mockups(), DESK)).at(-1)?.seq;
    await send(
      { ...comment("in-file-2", "home", "Seen in version 2"), version: 2 },
      comment("no-version", "home", "From an older file"),
      { ...comment("in-file-99", "home", "From no version"), version: 99 },
    );
    const { annotations } = z
      .object({
        annotations: z.array(
          z.object({ id: z.string(), version: z.number().optional() }),
        ),
      })
      .parse((await owner().get(`${BASE}/desk/annotations`)).data);

    expect(newest).to.be.at.least(3);
    expect(annotations.map(({ id, version }) => [id, version])).to.deep.equal([
      ["customer-in-file-2", 2],
      ["customer-no-version", newest],
      ["customer-in-file-99", newest],
    ]);
  });

  it("keeps on a comment the space of the file it was written in, and none for a file of every space, in a file a DMS from before conversations refuses (fails when a comment loses the space its file was exported for, so the file of another space could show it, or an older DMS can rewrite the file without it)", async () => {
    await send(
      {
        ...comment("from-counter", "home", "Seen at the counter"),
        space: "counter",
      },
      comment("from-every-space", "home", "Seen in every space"),
    );
    const { annotations } = z
      .object({
        annotations: z.array(
          z.object({ id: z.string(), fileSpace: z.string().optional() }),
        ),
      })
      .parse((await owner().get(`${BASE}/desk/annotations`)).data);

    const stored = z
      .object({ version: z.number() })
      .parse(
        JSON.parse(
          await readFile(join(mockups(), "desk", "annotations.json"), "utf8"),
        ),
      );

    expect(
      annotations.map(({ id, fileSpace }) => [id, fileSpace]),
    ).to.deep.equal([
      ["customer-from-counter", "counter"],
      ["customer-from-every-space", undefined],
    ]);
    expect(stored.version).to.equal(4);
  });

  it("keeps the text the customer wrote last, whichever mail comes in last, and leaves a comment the team closed since closed (fails when an older mail puts an older text back or opens the comment again)", async () => {
    const older = {
      ...comment("comment-1", "home", "Bigger"),
      at: "2026-12-30T10:00:00.000Z",
    };
    const newer = {
      ...comment("comment-1", "home", "Bigger, in red"),
      at: "2026-12-30T12:00:00.000Z",
    };

    const first = await send(newer);
    await reply("comment-1", {
      text: "The title is red now",
      outcome: "fixed",
    });
    const late = await send(older);
    const [note] = await notes();

    expect(first.data).to.have.deep.property("added", ["comment-1"]);
    expect(late.data).to.have.deep.property("unchanged", ["comment-1"]);
    expect(note).to.include({
      text: "Bigger, in red",
      importedText: "Bigger, in red",
      status: "resolved",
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
  const served = serveMockupRoutes(DESK_SPEC.slice(0, -10));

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
