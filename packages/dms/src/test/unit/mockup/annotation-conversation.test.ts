import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { proposeReply } from "../../../mockup";
import {
  comment,
  DESK,
  ON_PAGE,
  useImport,
} from "../../helpers/customer-comments";
import { MOCKUP_API as BASE } from "../../helpers/mockup-routes";

describe("[unit] mockup routes: a customer's answer the team imports twice", () => {
  const { send, answer, reply, notes } = useImport();

  it("puts an answer the customer changed after the team's reply below that reply (fails when the change stays above a reply that never read it)", async () => {
    await send(comment("comment-1", "home", "Show the VAT per line"));
    const written = (text: string, at: string) => ({
      id: "answer-0001",
      comment: "comment-1",
      text,
      at,
    });

    await answer(written("Per line", "2026-12-29T10:00:00.000Z"));
    await reply("comment-1", { text: "Which line?", outcome: "question" });
    await answer(written("Per line and total", "2026-12-30T10:00:00.000Z"));
    const [note] = await notes();

    expect(note.messages?.map(({ text }) => text)).to.deep.equal([
      "Which line?",
      "Per line and total",
    ]);
  });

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
  const { owner, mockups, send, reply, notes } = useImport();

  it("writes version 3 while no comment holds a conversation and version 4 once one does, never back to 3, and reads both (fails when a DMS from before conversations could read, and drop, a conversation, as a merge with a branch that wrote 3 would let it)", async () => {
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
    await owner().delete(`${BASE}/desk/annotations/customer-comment-1`);
    const emptied = await versionOnDisk();

    expect(plain).to.equal(3);
    expect(talking).to.equal(4);
    expect(note.messages?.map(({ text }) => text)).to.deep.equal([
      "Bigger now",
    ]);
    expect(emptied).to.equal(4);
  });
});

describe("[unit] mockup routes: a proposal of the AI after a merge", () => {
  const { mockups, send, answer, notes } = useImport();

  it("serves no proposal made before the customer changed their comment or an answer, when a merge brings it back (fails when a stale reply stays to send)", async () => {
    const path = join(mockups(), "desk", "annotations.json");
    const stored = async () =>
      z
        .object({ annotations: z.array(z.looseObject({ id: z.string() })) })
        .parse(JSON.parse(await readFile(path, "utf8")));
    const answered = {
      id: "answer-0001",
      comment: "comment-2",
      text: "Per line",
      at: "2026-12-29T10:00:00.000Z",
    };
    await send(
      comment("comment-1", "home", "Bigger"),
      comment("comment-2", "home", "Show the VAT"),
    );
    await answer(answered);
    for (const id of ["customer-comment-1", "customer-comment-2"]) {
      await proposeReply(
        DESK,
        id,
        { text: "Stale", outcome: "planned" },
        mockups(),
      );
    }
    const proposed = await stored();

    await send(comment("comment-1", "home", "Bigger, in red"));
    await answer({
      ...answered,
      text: "Per line and total",
      at: "2026-12-30T10:00:00.000Z",
    });
    const changed = await stored();
    await writeFile(
      path,
      JSON.stringify({
        version: 4,
        annotations: changed.annotations.map((note, index) => ({
          ...note,
          proposal: proposed.annotations[index].proposal,
        })),
      }),
    );
    const merged = await notes();

    expect(merged.map(({ proposal }) => proposal)).to.deep.equal([
      undefined,
      undefined,
    ]);
  });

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
