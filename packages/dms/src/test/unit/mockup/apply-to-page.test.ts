import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  MutationOpts,
  OpResult,
  PageDraft,
  PageStructure,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import {
  applyMockupToPage,
  editPageAsMockup,
  type LivePageWriter,
  type MockupNode,
  mockupNameSchema,
  specSchema,
} from "../../../mockup";
import {
  type BlockDraft,
  stubPages,
  structureOf,
} from "../../helpers/live-page";

const NAME = mockupNameSchema.parse("books");
const CONVERTED = "0123456789abcdef";
const MOVED = "fedcba9876543210";
const WRITTEN = "1111111111111111";

const BLOCKS: BlockDraft[] = [
  {
    name: "revenue",
    type: "KpiCard",
    config: { title: "Revenue", fetchUrl: "/api/books/revenue" },
  },
  { name: "custom", type: null },
];

type Write = { ref: string; draft: PageDraft; opts: MutationOpts };

const UNLINKED = JSON.stringify({
  version: 1,
  pages: [{ id: "books", title: "Books", tree: [] }],
});

/** The builder over `structures`, its writes recorded and answered by `answer`. */
function builderOver(
  structures: PageStructure[],
  answer: () => Promise<OpResult<{ version: string }>> = () =>
    Promise.resolve({ ok: true, data: { version: WRITTEN }, changes: [] }),
): LivePageWriter & { writes: Write[]; reads: string[] } {
  const pages = stubPages(structures);
  const writes: Write[] = [];
  return {
    ...pages,
    writes,
    setPageBlocks: (ref, draft, opts) => {
      writes.push({ ref, draft, opts });
      return answer();
    },
  };
}

/** A mockups directory per test holding `books`, converted from `/books` at {@link CONVERTED}. */
function useConvertedMockup() {
  const state = { dir: "" };
  const specFile = () => join(state.dir, "books", "spec.json");

  beforeEach(async () => {
    state.dir = await mkdtemp(join(tmpdir(), "dms-apply-"));
    await editPageAsMockup(
      state.dir,
      { pageRef: "/books" },
      {},
      stubPages([structureOf("/books", BLOCKS, CONVERTED)]),
    );
  });

  afterEach(() => rm(state.dir, { recursive: true, force: true }));

  const specText = () => readFile(specFile(), "utf8");

  return {
    specFile,
    specText,
    apply: (builder: LivePageWriter) =>
      applyMockupToPage(state.dir, NAME, "books", builder),
    /** Edits the spec's tree, and answers the spec's text. */
    async editTree(edit: (tree: MockupNode[]) => void): Promise<string> {
      const spec = specSchema.parse(JSON.parse(await specText()));
      edit(spec.pages[0].tree);
      const text = `${JSON.stringify(spec, null, 2)}\n`;
      await writeFile(specFile(), text);
      return text;
    },
    /** Retitles the KPI in the spec, and answers the spec's text. */
    editTitle(title: string): Promise<string> {
      return this.editTree(([revenue]) => {
        revenue.options = { ...revenue.options, title };
      });
    },
  };
}

describe("[unit] mockup apply to its live page, written", () => {
  const t = useConvertedMockup();

  it("writes the edited page at the version it was converted from, and records the new version and nothing else (fails an apply that writes unconditionally or leaves the spec stale)", async () => {
    const before = await t.editTitle("Income");
    const builder = builderOver([structureOf("/books", BLOCKS, CONVERTED)]);

    const answer = await t.apply(builder);

    expect(answer).to.deep.equal({
      ok: true,
      outcome: "applied",
      livePage: { ref: "/books", version: WRITTEN },
      stamped: true,
      preserved: ["/books#custom"],
      written: ["/books#revenue"],
      added: [],
      removed: [],
      wiring: [],
    });
    expect(builder.writes).to.deep.equal([
      {
        ref: "/books",
        draft: {
          blocks: [
            {
              name: "revenue",
              type: "KpiCard",
              config: { title: "Income", fetchUrl: "/api/books/revenue" },
            },
            { name: "custom", preserve: true },
          ],
        },
        opts: { expectedVersion: CONVERTED },
      },
    ]);
    const after = specSchema.parse(JSON.parse(await t.specText()));
    const recordedAt = (text: string) =>
      Date.parse(
        specSchema.parse(JSON.parse(text)).pages[0].livePage?.recordedAt ?? "",
      );
    expect(recordedAt(before)).to.be.greaterThan(0);
    expect(after.pages[0].livePage?.recordedAt).to.be.a("string");
    expect(recordedAt(await t.specText())).to.be.at.least(recordedAt(before));
    const withoutDate = (text: string) =>
      text
        .replace(/\n\s*"recordedAt": "[^"]*",?/, "")
        .replace(/,(\s*\})/, "$1");
    expect(withoutDate(await t.specText())).to.equal(
      withoutDate(before).replace(CONVERTED, WRITTEN),
    );
  });

  it("records the name of each new block with no id as its node's id, and keeps an id a node took during the write (fails an apply that leaves the next apply nothing to pair the block by, or renames a node)", async () => {
    await t.editTree((tree) => {
      tree.push(
        { type: "KpiCard", options: { title: "A" } },
        { type: "KpiCard", options: { title: "B" } },
      );
    });
    const builder = builderOver(
      [structureOf("/books", BLOCKS, CONVERTED)],
      async () => {
        await t.editTree((tree) => {
          tree[3].id = "mine";
        });
        return { ok: true, data: { version: WRITTEN }, changes: [] };
      },
    );

    const answer = await t.apply(builder);

    expect(answer).to.deep.include({
      ok: true,
      stamped: true,
      added: ["/books#kpiCard", "/books#kpiCard2"],
    });
    const spec = specSchema.parse(JSON.parse(await t.specText()));
    expect(spec.pages[0].livePage?.version).to.equal(WRITTEN);
    expect(spec.pages[0].tree.map(({ id }) => id)).to.deep.equal([
      "revenue",
      "custom",
      "kpiCard",
      "mine",
    ]);
  });

  it("answers stale and writes nothing when the page changed since the conversion (fails an apply that writes over a newer page)", async () => {
    const before = await t.editTitle("Income");
    const builder = builderOver([structureOf("/books", BLOCKS, MOVED)]);

    const answer = await t.apply(builder);

    expect(answer).to.deep.include({
      ok: false,
      error: "stale",
      currentVersion: MOVED,
    });
    expect(answer).to.have.deep.property("livePage").that.deep.include({
      ref: "/books",
      version: CONVERTED,
    });
    expect(builder.writes).to.deep.equal([]);
    expect(await t.specText()).to.equal(before);
  });

  it("answers stale when the write finds the page moved, and records no version (fails an apply that stamps a refused write)", async () => {
    const before = await t.editTitle("Income");
    const builder = builderOver(
      [structureOf("/books", BLOCKS, CONVERTED)],
      () =>
        Promise.resolve({
          ok: false,
          error: { code: "stale", ref: "/books", currentVersion: MOVED },
        }),
    );

    const answer = await t.apply(builder);

    expect(answer).to.deep.include({
      ok: false,
      error: "stale",
      currentVersion: MOVED,
    });
    expect(await t.specText()).to.equal(before);
  });
});

describe("[unit] mockup apply to its live page, recorded in a spec the user changed", () => {
  const t = useConvertedMockup();

  it("follows a new block with no id that another moved during the write (fails an apply that gives the block's name to the node now at its place)", async () => {
    await t.editTree((tree) => {
      tree.push({ type: "KpiCard", options: { title: "A" } });
    });
    const builder = builderOver(
      [structureOf("/books", BLOCKS, CONVERTED)],
      async () => {
        await t.editTree((tree) => {
          tree.unshift({ type: "KpiCard", options: { title: "First" } });
          tree.splice(3, 0, { type: "KpiCard", options: { title: "Above" } });
        });
        return { ok: true, data: { version: WRITTEN }, changes: [] };
      },
    );

    await t.apply(builder);

    const { tree } = specSchema.parse(JSON.parse(await t.specText())).pages[0];
    expect(tree.map(({ id, options }) => id ?? options?.title)).to.deep.equal([
      "First",
      "revenue",
      "custom",
      "Above",
      "kpiCard",
    ]);
  });

  it("titles the mockup after the page it renamed only while it has the page's old name (fails an apply that renames a mockup the user titled)", async () => {
    const applied = async (title: string) => {
      const spec = specSchema.parse(JSON.parse(await t.specText()));
      spec.title = title;
      spec.pages[0].title = "Library";
      spec.pages[0].livePage = { ref: "/books", version: CONVERTED };
      await writeFile(t.specFile(), JSON.stringify(spec));
      const answer = await t.apply(
        builderOver([structureOf("/books", BLOCKS, CONVERTED)]),
      );
      expect(answer).to.deep.include({ ok: true, displayName: "Library" });
      return specSchema.parse(JSON.parse(await t.specText())).title;
    };

    expect(await applied("Page /books")).to.equal("Library");
    expect(await applied("Redesign for ACME")).to.equal("Redesign for ACME");
  });
});

describe("[unit] mockup apply to its live page, refused", () => {
  const t = useConvertedMockup();

  it("answers not_found for a page the builder no longer has, and writes nothing (fails an apply that would create the page)", async () => {
    const builder = builderOver([]);

    const answer = await t.apply(builder);

    expect(answer).to.deep.include({ ok: false, error: "not_found" });
    expect(builder.writes).to.deep.equal([]);
    expect(builder.reads).to.deep.equal(["page /books"]);
  });

  it("refuses a page drawn as one sketch, and writes nothing (fails an apply that empties the live page, whose blocks the sketch has none of)", async () => {
    const { livePage } = specSchema.parse(JSON.parse(await t.specText()))
      .pages[0];
    const page = { id: "books", title: "Books", livePage, custom: true };
    await writeFile(
      t.specFile(),
      JSON.stringify({
        version: 1,
        pages: [{ ...page, html: "<p>Books</p>" }],
      }),
    );
    const builder = builderOver([structureOf("/books", BLOCKS, CONVERTED)]);

    const answer = await t.apply(builder);

    expect(builder.writes).to.deep.equal([]);
    expect(answer).to.deep.include({ ok: false, error: "invalid" });
    expect(answer)
      .to.have.nested.property("errors[0].path")
      .that.equals("/pages/0/custom");
  });

  it("answers not_linked for a page converted from no live page (fails an apply that guesses a page)", async () => {
    await writeFile(t.specFile(), UNLINKED);
    const builder = builderOver([structureOf("/books", BLOCKS, CONVERTED)]);

    const answer = await t.apply(builder);

    expect(answer).to.deep.include({ ok: false, error: "not_linked" });
    expect(builder.writes).to.deep.equal([]);
  });

  it("passes on the issues the builder refused the draft with, and records no version (fails an apply that hides why)", async () => {
    const before = await t.editTitle("Income");
    const issue = { pointer: "/blocks/0/config", message: "bad option" };
    const builder = builderOver(
      [structureOf("/books", BLOCKS, CONVERTED)],
      () =>
        Promise.resolve({
          ok: false,
          error: { code: "invalid_config", issues: [issue] },
        }),
    );

    const answer = await t.apply(builder);

    expect(answer).to.deep.include({
      ok: false,
      error: "invalid",
      errors: [{ path: "/blocks/0/config", message: "bad option" }],
    });
    expect(await t.specText()).to.equal(before);
  });

  it("writes the page but records no version when the spec page stopped naming it during the write, and says so (fails an apply that stamps another page)", async () => {
    await t.editTitle("Income");
    const builder = builderOver(
      [structureOf("/books", BLOCKS, CONVERTED)],
      async () => {
        await writeFile(t.specFile(), UNLINKED);
        return { ok: true, data: { version: WRITTEN }, changes: [] };
      },
    );

    const answer = await t.apply(builder);

    expect(answer).to.deep.include({ ok: true, stamped: false });
    expect(await t.specText()).to.not.contain(WRITTEN);
  });
});
