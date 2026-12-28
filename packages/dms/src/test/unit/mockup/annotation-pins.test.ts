import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import {
  createAnnotation,
  defaultMockupsDir,
  deleteAnnotation,
  deleteMockup,
  importAnnotations,
  listAnnotations,
  type MockupAnnotation,
  mockupNameSchema,
  updateAnnotation,
  withSpecLock,
} from "../../../mockup";
import {
  annotate,
  blockAnchorOf,
  edit,
  MOCKUP,
  put,
  putPages,
  served,
  STAMPED_ID,
} from "../../helpers/mockup-anchors";
import {
  answer,
  mockupTool,
  NAME,
  sketch,
  useWorkspace,
} from "../../helpers/mockup-mcp";

const TOP_RIGHT = { x: 1, y: 0 };
const LOWER_LEFT = { x: 0.2, y: 0.8 };

function annotationsPath(): string {
  return join(defaultMockupsDir(), NAME, "annotations.json");
}

/** Pins a note on page `page` as a whole, and answers it as created. */
async function pinOnPage(
  page: string,
  text = "page note",
): Promise<MockupAnnotation> {
  const created = await createAnnotation(
    MOCKUP,
    { page, text, offset: LOWER_LEFT },
    defaultMockupsDir(),
  );
  if (created.kind !== "created") {
    throw new Error(`not created: ${created.kind}`);
  }
  return created.annotation;
}

async function moved(
  id: string,
  place: { page: string; path?: string; offset: { x: number; y: number } },
) {
  return updateAnnotation(MOCKUP, id, { place }, defaultMockupsDir());
}

const EXTENDED = "settings.workspace.members";

/** Writes a spec whose pages `lead` and `merged` extend one page, which the viewer draws once, as `lead`. */
async function putExtensions(id?: string): Promise<void> {
  await writeFile(
    join(defaultMockupsDir(), NAME, "spec.json"),
    JSON.stringify({
      version: 1,
      pages: ["lead", "merged"].map((page) => ({
        id: page,
        title: page,
        extends: EXTENDED,
        tree: [
          { ...(id && { id }), type: "KpiCard", options: { title: page } },
        ],
      })),
    }),
  );
}

const listedSchema = z.object({
  annotations: z.array(
    z.object({ text: z.string(), page: z.string().optional() }),
  ),
});

describe("[unit] mockup annotation pins: a note on a page", () => {
  useWorkspace();

  it("serves a note on a page with its page and no path, and the AI lists it under that page (fails when a page note anchors on a block)", async () => {
    await putPages([sketch("<p>a</p>")], [sketch("<p>b</p>")]);

    const note = await pinOnPage("page-1");
    const listed = await answer(
      mockupTool("mockup_annotations"),
      { mockup: NAME, page: "page-1" },
      listedSchema,
    );

    expect(note.anchor).to.deep.equal({ page: "page-1" });
    expect(note).to.include({ page: "page-1" });
    expect(note).to.not.have.property("path");
    expect(note.offset).to.deep.equal(LOWER_LEFT);
    expect(listed.annotations).to.deep.equal([
      { text: "page note", page: "page-1" },
    ]);
  });

  it("leaves a page note with no location once its page is removed (fails when it keeps the page)", async () => {
    await putPages([sketch("<p>a</p>")], [sketch("<p>b</p>")]);
    const { id } = await pinOnPage("page-1");

    await edit({ op: "remove", path: "/pages/1" });
    const note = await served(id);

    expect(note).to.not.have.property("page");
    expect(note).to.not.have.property("path");
  });

  it("refuses a note on a page the spec does not have (fails when it is stored as an orphan)", async () => {
    await put(sketch("<p>a</p>"));

    const created = await createAnnotation(
      MOCKUP,
      { page: "ghost", text: "nowhere", offset: LOWER_LEFT },
      defaultMockupsDir(),
    );

    expect(created).to.deep.equal({ kind: "no_node" });
    expect(await listAnnotations(MOCKUP, defaultMockupsDir())).to.deep.equal(
      [],
    );
  });

  it("refuses a note on a page while the spec does not parse, saying why (fails when it says the page is not there)", async () => {
    await put(sketch("one"));
    await writeFile(
      join(defaultMockupsDir(), NAME, "spec.json"),
      '{ "version": 1, "pages": [',
    );

    const created = await createAnnotation(
      MOCKUP,
      { page: "home", text: "page note", offset: LOWER_LEFT },
      defaultMockupsDir(),
    );

    expect(created.kind).to.equal("spec_invalid");
  });

  it("answers that there is no mockup for a note and an import sent while it is deleted (fails when the mockup is looked for before its turn comes)", async () => {
    await put(sketch("one"));
    const mockups = defaultMockupsDir();
    const spot = { page: "~settings", offset: LOWER_LEFT };
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });

    const held = withSpecLock(mockups, MOCKUP, () => released);
    const deleted = deleteMockup(mockups, MOCKUP);
    const created = createAnnotation(MOCKUP, { ...spot, text: "x" }, mockups);
    const imported = importAnnotations(
      MOCKUP,
      { comments: [{ ...spot, id: "comment-1", text: "x" }] },
      mockups,
    );
    setTimeout(release, 50);
    await held;

    expect((await deleted).kind).to.equal("done");
    expect(await created).to.deep.equal({ kind: "no_mockup" });
    expect(await imported).to.deep.equal({ kind: "no_mockup" });
  });

  it("pins a note on a page the mockup draws without holding, by its ref, and leaves the spec as it was (fails when the note needs the page in the spec or creates a copy of it)", async () => {
    await put(sketch("<p>a</p>"));
    const before = await readFile(
      join(defaultMockupsDir(), NAME, "spec.json"),
      "utf8",
    );

    const note = await pinOnPage("settings.workspace.members");
    const settings = await pinOnPage("~settings");
    const listed = await listAnnotations(MOCKUP, defaultMockupsDir());

    expect(note.anchor).to.deep.equal({ page: "settings.workspace.members" });
    expect(note).to.include({ page: "settings.workspace.members" });
    expect(settings.anchor).to.deep.equal({ page: "~settings" });
    expect((listed ?? []).map((entry) => entry.page)).to.deep.equal([
      "settings.workspace.members",
      "~settings",
    ]);
    expect(
      await readFile(join(defaultMockupsDir(), NAME, "spec.json"), "utf8"),
    ).to.equal(before);
  });

  it("refuses a note on a block of a page the mockup does not hold (fails when a block path anchors on a spec that has no such page)", async () => {
    await put(sketch("<p>a</p>"));

    const created = await createAnnotation(
      MOCKUP,
      {
        page: "saas.billing",
        path: "/pages/0/tree/0",
        text: "nowhere",
        offset: LOWER_LEFT,
      },
      defaultMockupsDir(),
    );

    expect(created).to.deep.equal({ kind: "no_node" });
  });
});

describe("[unit] mockup annotation pins: moving a pin", () => {
  useWorkspace();

  it("re-anchors a note dropped on another block, stamping that block's id, at the new offset (fails when the move keeps the old block)", async () => {
    await put(sketch("<p>a</p>"), sketch("<p>b</p>"));
    const { id, anchor } = await annotate("home", "/pages/0/tree/0");

    const update = await moved(id, {
      page: "home",
      path: "/pages/0/tree/1",
      offset: TOP_RIGHT,
    });
    await edit({ op: "remove", path: "/pages/0/tree/0" });
    const note = await served(id);

    expect(update.kind).to.equal("updated");
    expect(blockAnchorOf(note).block).to.match(STAMPED_ID);
    expect(blockAnchorOf(note).block).to.not.equal(anchor.block);
    expect(note).to.include({ page: "home", path: "/pages/0/tree/0" });
    expect(note.offset).to.deep.equal(TOP_RIGHT);
  });

  it("makes a note dropped off every block a note on its page, and back on a block (fails when a page move keeps the block)", async () => {
    await put(sketch("<p>a</p>"));
    const { id } = await annotate("home", "/pages/0/tree/0");

    await moved(id, { page: "home", offset: LOWER_LEFT });
    const onPage = await served(id);
    await moved(id, {
      page: "home",
      path: "/pages/0/tree/0",
      offset: TOP_RIGHT,
    });
    const onBlock = await served(id);

    expect(onPage.anchor).to.deep.equal({ page: "home" });
    expect(onPage).to.not.have.property("path");
    expect(onBlock).to.include({ page: "home", path: "/pages/0/tree/0" });
  });

  it("keeps an orphan's text and status and gives it a location when it is dropped on a block (fails when re-anchoring resets the note)", async () => {
    await put(sketch("<p>a</p>"), sketch("<p>b</p>"));
    const { id } = await annotate("home", "/pages/0/tree/1", "tighten");
    await edit({ op: "remove", path: "/pages/0/tree/1" });

    const update = await moved(id, {
      page: "home",
      path: "/pages/0/tree/0",
      offset: TOP_RIGHT,
    });

    expect(update.kind === "updated" && update.annotation).to.include({
      text: "tighten",
      status: "open",
      page: "home",
      path: "/pages/0/tree/0",
    });
  });

  it("refuses a move onto a node the spec does not have and leaves the note where it was (fails when a refused move writes the note)", async () => {
    await put(sketch("<p>a</p>"));
    const { id } = await annotate("home", "/pages/0/tree/0");
    const before = await readFile(annotationsPath(), "utf8");

    const update = await moved(id, {
      page: "home",
      path: "/pages/0/tree/7",
      offset: TOP_RIGHT,
    });

    expect(update).to.deep.equal({ kind: "no_node" });
    expect(await readFile(annotationsPath(), "utf8")).to.equal(before);
  });
});

describe("[unit] mockup annotation pins: deleting and older files", () => {
  useWorkspace();

  it("deletes one note for good and answers false for an id it does not have (fails when delete only resolves)", async () => {
    await put(sketch("<p>a</p>"));
    const kept = await annotate("home", "/pages/0/tree/0", "keep");
    const dropped = await annotate("home", "/pages/0/tree/0", "drop");

    const deleted = await deleteAnnotation(
      MOCKUP,
      dropped.id,
      defaultMockupsDir(),
    );
    const again = await deleteAnnotation(
      MOCKUP,
      dropped.id,
      defaultMockupsDir(),
    );
    const listed = await listAnnotations(MOCKUP, defaultMockupsDir());

    expect([deleted, again]).to.deep.equal([true, false]);
    expect(listed?.map(({ id }) => id)).to.deep.equal([kept.id]);
  });

  for (const fixture of [
    "dms-mockup/rubric/fixtures/annotated",
    "dms-mockup-build/rubric/fixtures/order-desk",
  ]) {
    it(`reads the notes of the skill case ${fixture}, each on its block (fails when the case measures an agent on a file the DMS refuses)`, async () => {
      const notes = await listAnnotations(
        mockupNameSchema.parse("order-desk"),
        join(__dirname, "../../../../skills", fixture, "mockups"),
      );

      expect(notes).to.not.have.length(0);
      for (const { page, path } of notes ?? []) {
        expect(page).to.equal("orders");
        expect(path).to.match(/^\/pages\/0\/tree\/[01]$/);
      }
    });
  }

  it("reads a version 2 file with each note at its block's top left corner, and writes version 3 on the next change (fails when a version 2 file is refused)", async () => {
    await put(sketch("<p>a</p>"));
    const { anchor } = await annotate("home", "/pages/0/tree/0");
    await writeFile(
      annotationsPath(),
      JSON.stringify({
        version: 2,
        annotations: [
          {
            id: "old",
            anchor,
            text: "old note",
            status: "open",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    );

    const note = await served("old");
    await updateAnnotation(
      MOCKUP,
      "old",
      { status: "resolved" },
      defaultMockupsDir(),
    );
    const written = z
      .object({ version: z.number() })
      .parse(JSON.parse(await readFile(annotationsPath(), "utf8")));

    expect(note).to.include({ page: "home", path: "/pages/0/tree/0" });
    expect(note.offset).to.deep.equal({ x: 0, y: 0 });
    expect(written.version).to.equal(3);
  });

  for (const [ids, id] of [
    ["no id", undefined],
    ["an id its author wrote", "card"],
  ] as const) {
    it(`pins and serves a note on a block with ${ids} of a page merged into an extension on the page the viewer draws, and the AI finds it on the page that holds it (fails when the note is refused, or served on a page with no canvas)`, async () => {
      await put(sketch("<p>a</p>"));
      await putExtensions(id);

      const note = await annotate("lead", "/pages/1/tree/0", "on merged");
      const listed = await answer(
        mockupTool("mockup_annotations"),
        { mockup: NAME, page: "merged" },
        listedSchema,
      );

      const place = { page: "lead", path: "/pages/1/tree/0" };
      expect(note).to.include(place);
      expect(await served(note.id)).to.include(place);
      expect(listed.annotations).to.deep.equal([
        { text: "on merged", page: "merged" },
      ]);
    });
  }

  it("refuses a note whose block is on neither the page it names nor one drawn on it (fails when the page is not checked)", async () => {
    await putPages([sketch("<p>a</p>")], [sketch("<p>b</p>")]);

    const created = await createAnnotation(
      MOCKUP,
      {
        page: "page-0",
        path: "/pages/1/tree/0",
        text: "elsewhere",
        offset: TOP_RIGHT,
      },
      defaultMockupsDir(),
    );

    expect(created).to.deep.equal({ kind: "no_node" });
  });
});
