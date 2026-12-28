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

describe("[unit] what a sync from the build leaves of a copied page", () => {
  inProject();

  const copyOf = (ref: string) => ({
    title: `Page ${ref}`,
    livePage: { ref, version: "v0" },
    tree: [],
  });

  it("keeps where the page lives, and its header buttons, layout and options, which the builder does not read (fails when the page moves to the app's menu or loses a button the dialog never named)", async () => {
    const pages = stubPages(
      ["/orders/:id", "/team", "/fleet"].map((ref) => {
        const structure = structureOf(ref, [kpi("total")]);
        return {
          ...structure,
          page: { ...structure.page, category: "sales", section: "sales" },
        };
      }),
      undefined,
      [{ ref: "sales", displayName: "Sales", section: true }],
    );
    const kept: JsonObject[] = [
      {
        id: "order",
        parent: "orders",
        route: ":id",
        menu: false,
        headerActions: [{ label: "Export" }],
        layout: { type: "form-page" },
        options: { padding: false },
      },
      { id: "team", settings: "workspace" },
      { id: "vehicles", module: "fleet" },
    ];
    const [order, team, vehicles] = kept;
    await write({
      ...BLANK,
      modules: [{ id: "fleet", title: "Fleet" }],
      pages: [
        { id: "orders", title: "Orders", tree: [] },
        { ...copyOf("/orders/:id"), ...order },
        { ...copyOf("/team"), ...team },
        { ...copyOf("/fleet"), ...vehicles },
      ],
    });

    for (const id of ["order", "team", "vehicles"]) {
      expect(await syncFromBuild(mockups, NAME, id, pages)).to.deep.include({
        ok: true,
      });
    }

    const synced = (await read()).pages.slice(1);
    expect(
      synced.map(({ title, livePage, tree, ...rest }) => {
        expect(title).to.equal(`Page ${livePage?.ref}`);
        expect(tree.map(({ id }) => id)).to.deep.equal(["total"]);
        return rest;
      }),
    ).to.deep.equal(kept);
  });

  it("keeps the title the user gave a mockup of one page (fails when the sync renames the mockup after the page)", async () => {
    const pages = stubPages([structureOf("/orders", [kpi("total")])]);
    await write({
      ...BLANK,
      title: "Redesign for ACME",
      pages: [{ ...copyOf("/orders"), id: "orders", title: "Orders" }],
    });

    await syncFromBuild(mockups, NAME, "orders", pages);

    const synced = await read();
    expect(synced.pages[0]?.title).to.equal("Page /orders");
    expect(synced.title).to.equal("Redesign for ACME");
  });
});

describe("[unit] a copied page compared with what the build wrote of it", () => {
  inProject();

  it("pairs a block with the one a build writes for its id, at any depth, and names the built one when it changed (fails when ids are compared as written, so a duplicated block reads as added and removed for ever)", async () => {
    const blocks = [
      kpi("revenue"),
      kpi("revenue_2"),
      { name: "b_1a2b3c4d", type: "VStack", children: [kpi("late_orders")] },
    ];
    const pages = stubPages([structureOf("/", blocks, "paired")]);
    const spec = await opened(pages);
    const [page] = spec.pages;
    if (!page) throw new Error("no page");
    const [revenue, second, stack] = page.tree;
    if (!revenue || !second || !stack) throw new Error("a block is missing");
    const relate = (title: string) =>
      relationOf(
        {
          ...spec,
          pages: [
            {
              ...page,
              tree: [
                revenue,
                { ...second, id: "revenue-2" },
                {
                  ...stack,
                  id: "b-1a2b3c4d",
                  children: stack.children?.map((child) => ({
                    ...child,
                    id: "late-orders",
                    options: { ...child.options, title },
                  })),
                },
              ],
            },
          ],
        },
        page.id,
        pages,
      );

    expect(await relate("late_orders")).to.deep.include(IN_SYNC);
    const edited = await relate("Late");
    expect(edited).to.not.have.property("removedBlocks");
    expect(edited).to.deep.include({
      localBlocks: [
        {
          change: "changed",
          pointer: "/pages/0/tree/2/children/0",
          type: "KpiCard",
          id: "late-orders",
          key: "b_1a2b3c4d/late_orders",
        },
      ],
    });
  });

  it("gives a built block to one node alone when two ids name it (fails when the second node reads as built too)", async () => {
    const pages = stubPages([structureOf("/", [kpi("a_1")], "one-node")]);
    const spec = await opened(pages);
    const [page] = spec.pages;
    if (!page?.tree[0]) throw new Error("no block");
    const [block] = page.tree;

    const relation = await relationOf(
      {
        ...spec,
        pages: [{ ...page, tree: [{ ...block, id: "a-1" }, block] }],
      },
      page.id,
      pages,
    );

    expect(
      relation.kind !== "none" &&
        relation.localBlocks.map(({ change, id }) => `${change} ${id}`),
    ).to.deep.equal(["added a_1"]);
  });
});

describe("[unit] a page related to a built page, whatever form the spec gives the relation", () => {
  inProject();

  it("reads a sketch linked to a reusable component as the Composition a build writes for it, once the component is defined (fails when the sketch is compared as drawn)", async () => {
    const pages = stubPages([
      structureOf("/", [
        { name: "banner", type: "Composition", config: { uses: "banner" } },
      ]),
    ]);
    const relate = async () =>
      relationOf(
        specSchema.parse({
          ...BLANK,
          pages: [
            {
              id: "home",
              title: "Page /",
              livePage: { ref: "/", version: structureOf("/", []).version },
              tree: [
                {
                  id: "banner",
                  type: "sketch",
                  options: {
                    html: "<p>Gold</p>",
                    component: { name: "banner", sketch: "0".repeat(64) },
                  },
                },
              ],
            },
          ],
        }),
        "home",
        pages,
      );

    expect(await relate()).to.have.property("editedLocally", true);
    await mkdir(join(root, "design", "components"), { recursive: true });
    await writeFile(
      join(root, "design", "components", "banner.json"),
      JSON.stringify({ tree: { component: "DmsCardPanel" } }),
    );

    expect(await relate()).to.deep.include(IN_SYNC);
  });

  it("says the built page changed when any page that extends it was written against an older version (fails when only the first page's version counts)", async () => {
    const orders = structureOf("/orders", [], "v2");
    const pages = stubPages([
      { ...orders, page: { ...orders.page, id: "orders", category: "shop" } },
    ]);
    const extension = (id: string, sourceVersion: string): JsonObject => ({
      id,
      title: id,
      extends: "shop.orders",
      sourceVersion,
      tree: [],
    });
    const relate = (...versions: string[]) =>
      relationOf(
        specSchema.parse({
          ...BLANK,
          pages: versions.map((version, index) =>
            extension(`page-${index}`, version),
          ),
        }),
        "page-0",
        pages,
      );

    expect(await relate("v2", "v1")).to.deep.include({
      builtChanged: true,
      recorded: "v1",
    });
    expect(await relate("v2", "v2")).to.deep.include({ builtChanged: false });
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
