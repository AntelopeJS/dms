import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { comment, ON_PAGE, useImport } from "../../helpers/customer-comments";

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
