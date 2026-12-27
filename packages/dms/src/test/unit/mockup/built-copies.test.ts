import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  CategorySummary,
  PageStructure,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import {
  addBuiltPages,
  BuilderReads,
  builtRelationOf,
  type JsonObject,
  type LivePages,
  mockupNameSchema,
  type MockupSpec,
  seedOwnedPages,
  specSchema,
  syncFromBuild,
} from "../../../mockup";
import {
  type BlockDraft,
  BOOK_RESOURCE,
  stubPages,
  structureOf,
} from "../../helpers/live-page";

const NAME = mockupNameSchema.parse("desk");

const BLANK: JsonObject = { version: 1, title: "Desk", pages: [] };

const kpi = (name: string, title = name): BlockDraft => ({
  name,
  type: "KpiCard",
  config: { title, staticValue: 1 },
});

let root: string;
let mockups: string;

async function write(spec: JsonObject | MockupSpec): Promise<void> {
  await mkdir(join(mockups, NAME), { recursive: true });
  await writeFile(join(mockups, NAME, "spec.json"), JSON.stringify(spec));
}

async function read(): Promise<MockupSpec> {
  return specSchema.parse(
    JSON.parse(await readFile(join(mockups, NAME, "spec.json"), "utf8")),
  );
}

/** Mockup `desk` holding the pages of `pages`, as it holds them once opened. */
async function opened(pages: LivePages): Promise<MockupSpec> {
  await write(BLANK);
  await addBuiltPages(mockups, NAME, pages);
  return read();
}

function relationOf(spec: MockupSpec, id: string, pages: LivePages) {
  return builtRelationOf(NAME, spec, id, new BuilderReads(pages, mockups));
}

const IN_SYNC = { builtChanged: false, editedLocally: false, localBlocks: [] };

/** A project with no mockup yet, for each test. */
function inProject(): void {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-built-copies-"));
    mockups = join(root, "mockups");
    await mkdir(mockups);
  });

  afterEach(() => rm(root, { recursive: true, force: true }));
}

describe("[unit] a mockup page copied from a built page", () => {
  inProject();

  it("reads a block moved among its siblings as an edit, that block alone, at any depth (fails when only the content of the blocks is compared, so the build is said to leave the page alone)", async () => {
    const pages = stubPages([
      structureOf("/", [
        ...["a", "b", "c", "d"].map((name) => kpi(name)),
        { name: "stack", type: "VStack", children: [kpi("x"), kpi("y")] },
      ]),
    ]);
    const spec = await opened(pages);
    const [page] = spec.pages;
    if (!page) throw new Error("no page");
    const [a, b, c, d, stack] = page.tree;
    if (!a || !b || !c || !d || !stack) throw new Error("a block is missing");
    const moved = async (tree: typeof page.tree) => {
      const relation = await relationOf(
        { ...spec, pages: [{ ...page, tree }] },
        page.id,
        pages,
      );
      if (relation.kind === "none") throw new Error("the page is no copy");
      return relation.localBlocks.map(({ change, id }) => `${change} ${id}`);
    };
    const turned = {
      ...stack,
      children: [...(stack.children ?? [])].reverse(),
    };

    expect(await relationOf(spec, page.id, pages)).to.deep.include(IN_SYNC);
    expect(await moved([d, a, b, c, stack])).to.deep.equal(["changed d"]);
    expect(await moved([b, c, d, a, stack])).to.deep.equal(["changed a"]);
    expect(await moved([a, b, c, d, turned])).to.have.length(1);
  });

  it("syncs the page asked for when two copy one built page (fails when the first of them is overwritten)", async () => {
    const pages = stubPages([structureOf("/", [kpi("welcome", "Welcome")])]);
    const copy = (id: string, title: string): JsonObject => ({
      id,
      title,
      livePage: { ref: "/", version: "v0" },
      tree: [
        { id: "welcome", type: "KpiCard", options: { title, staticValue: 1 } },
      ],
    });
    await write({ ...BLANK, pages: [copy("home", "A"), copy("home-b", "B")] });

    expect(await syncFromBuild(mockups, NAME, "home-b", pages)).to.deep.equal({
      ok: true,
      url: "/studio/desk?page=home-b",
    });
    expect(
      (await read()).pages.map(({ id, tree }) => [id, tree[0]?.options?.title]),
    ).to.deep.equal([
      ["home", "A"],
      ["home-b", "Welcome"],
    ]);
  });
});

describe("[unit] a copied page, and what its built page reads", () => {
  inProject();

  it("draws a named composition of the project when the mockup opens, and reads the page in sync (fails when it is added as a sketch of a block that cannot be drawn)", async () => {
    await mkdir(join(root, "design", "components"), { recursive: true });
    await writeFile(
      join(root, "design", "components", "loyalty-banner.json"),
      JSON.stringify({
        props: { title: { default: "Hi" } },
        tree: {
          component: "DmsCardPanel",
          children: [
            { component: "DmsSectionHeader", props: { title: "$props.title" } },
          ],
        },
      }),
    );
    const pages = stubPages([
      structureOf("/club", [
        {
          name: "banner",
          type: "Composition",
          config: { uses: "loyalty-banner" },
        },
      ]),
    ]);

    const spec = await opened(pages);

    expect(spec.pages[0]?.tree[0]).to.deep.include({
      type: "Composition",
      options: { uses: "loyalty-banner" },
    });
    expect(
      await relationOf(spec, spec.pages[0]?.id ?? "", pages),
    ).to.deep.include(IN_SYNC);
  });

  it("reads a page in sync right after a sync that brought a new column of its resource (fails when the page is compared with its conversion before the column)", async () => {
    const books = structureOf("/books", [
      {
        name: "table",
        type: "TableView",
        controller: "book",
        config: { caption: "Books" },
      },
    ]);
    const before = stubPages([books]);
    const spec = await opened(before);
    const id = spec.pages[0]?.id ?? "";
    expect(await relationOf(spec, id, before)).to.deep.include(IN_SYNC);
    const after = stubPages(
      [books],
      [
        {
          ...BOOK_RESOURCE,
          version: "r2",
          fields: [
            ...BOOK_RESOURCE.fields,
            { name: "isbn", dataType: { $dataType: "string" } },
          ],
        },
      ],
    );

    expect((await syncFromBuild(mockups, NAME, id, after)).ok).to.equal(true);

    const synced = await read();
    expect(JSON.stringify(synced.pages[0]?.tree)).to.contain('"isbn"');
    expect(await relationOf(synced, id, after)).to.deep.include(IN_SYNC);
  });

  it("reads an extended page as unreadable while the builder cannot list its pages (fails when the page is said not to exist)", async () => {
    const pages = {
      ...stubPages([]),
      listPages: () => Promise.reject(new Error("boom")),
    };
    const spec = specSchema.parse({
      ...BLANK,
      pages: [{ id: "ext", title: "E", extends: "shop.orders", tree: [] }],
    });

    const relation = await relationOf(spec, "ext", pages);

    expect(relation.kind !== "none" && relation.unreadable?.reason).to.equal(
      "unreadable",
    );
  });
});

describe("[unit] the sidebar sections of the built pages a mockup holds", () => {
  it("keeps two sections whose ids slug alike apart, each page under its own (fails when one takes the other's title and pages)", async () => {
    const inSection = (ref: string, section: string): PageStructure => {
      const structure = structureOf(ref, [kpi("a")]);
      return {
        ...structure,
        page: { ...structure.page, category: section, section },
      };
    };
    const sections: CategorySummary[] = [
      { ref: "Sales_EU", displayName: "Sales EU", section: true },
      { ref: "sales-eu", displayName: "Partners", section: true },
      { ref: "設定", displayName: "Settings", section: true },
      { ref: "請求", displayName: "Billing", section: true },
    ];
    const pages = stubPages(
      sections.map(({ ref }, index) => inSection(`/p${index}`, ref)),
      undefined,
      sections,
    );

    const spec = specSchema.parse(await seedOwnedPages(BLANK, NAME, pages));

    const titles = new Map(
      spec.categories?.map(({ id, title }) => [id, title]),
    );
    expect(
      Object.fromEntries(
        spec.pages.map(({ livePage, category }) => [
          livePage?.ref,
          titles.get(category ?? ""),
        ]),
      ),
    ).to.deep.equal({
      "/p0": "Sales EU",
      "/p1": "Partners",
      "/p2": "Settings",
      "/p3": "Billing",
    });
  });
});
