import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PageStructure } from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import {
  BuilderReads,
  builtRelationOf,
  isJsonObject,
  type JsonObject,
  type LivePages,
  MockupStore,
  mockupNameSchema,
  seedOwnedPages,
  specSchema,
  syncFromBuild,
  withExtensionBaselines,
} from "../../../mockup";
import { pagesBySlug } from "../../../utils";
import { stubPages, structureOf } from "../../helpers/live-page";

/** The design the listing reads: these tests keep no capture, so any fingerprint does. */
const noCaptureDesign = async () => "design";

const NAME = mockupNameSchema.parse("desk");

/** The built Home page at `version`, its one block titled `title`. */
function homeAt(version: string, title = "Welcome"): PageStructure {
  const structure = structureOf(
    "/",
    [{ name: "welcome", type: "KpiCard", config: { title, staticValue: 1 } }],
    version,
  );
  structure.page.id = "home";
  structure.page.category = "pages";
  structure.page.displayName = "Home";
  return structure;
}

/** The built page `shop.orders` at `version`. */
function ordersAt(version: string): PageStructure {
  const structure = structureOf("/shop/orders", [], version);
  structure.page.id = "orders";
  structure.page.category = "shop";
  return structure;
}

const PROMO = {
  id: "promo",
  type: "KpiCard",
  options: { title: "Promo", staticValue: 2 },
};

let root: string;
let pages: ReturnType<typeof stubPages>;
let store: MockupStore;

async function specText(): Promise<string> {
  return readFile(join(root, NAME, "spec.json"), "utf8");
}

async function writeSpecObject(spec: JsonObject): Promise<void> {
  await writeFile(join(root, NAME, "spec.json"), JSON.stringify(spec));
}

async function specNow() {
  return specSchema.parse(JSON.parse(await specText()));
}

/** A mockup started from the built pages, as a new mockup is, with Home copied from the build. */
async function seededDesk(): Promise<JsonObject> {
  return seedOwnedPages(
    {
      version: 1,
      title: "Desk",
      pages: [{ id: "home", title: "Home", tree: [] }],
    },
    NAME,
    pages,
  );
}

const RECORDED_AT = "2026-11-13T10:30:00.000Z";

/** `spec` with its first page recorded at {@link RECORDED_AT}, as the date the version was recorded. */
function withRecordedAt(spec: JsonObject): JsonObject {
  const [home, ...rest] = Array.isArray(spec.pages) ? spec.pages : [];
  if (!isJsonObject(home) || !isJsonObject(home.livePage)) return spec;
  return {
    ...spec,
    pages: [
      { ...home, livePage: { ...home.livePage, recordedAt: RECORDED_AT } },
      ...rest,
    ],
  };
}

/** The objects of `value`, a list of a raw spec. */
function objectsOf(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(isJsonObject) : [];
}

/** `spec` with `node` added to the blocks of its first page. */
function extendedHome(spec: JsonObject, node: JsonObject): JsonObject {
  const [home, ...rest] = Array.isArray(spec.pages) ? spec.pages : [];
  if (!isJsonObject(home) || !Array.isArray(home.tree)) return spec;
  return { ...spec, pages: [{ ...home, tree: [...home.tree, node] }, ...rest] };
}

async function stateOf(id: string) {
  const state = await store.state(NAME);
  return state?.pages.find((page) => page.id === id);
}

async function relatedOnCard() {
  const [summary] = await store.list(noCaptureDesign, "0.0.0");
  return summary?.relatedPages;
}

/** A mockups directory holding `desk`, over a build of Home and `shop.orders` at `v1`, for each test. */
function overTheBuild(): void {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-built-relation-"));
    await mkdir(join(root, NAME));
    pages = stubPages([homeAt("v1"), ordersAt("v1")]);
    store = new MockupStore(root, pages);
  });

  afterEach(async () => {
    store.close();
    await rm(root, { recursive: true, force: true });
  });
}

describe("[unit] how a mockup page stands against its built page", () => {
  overTheBuild();

  it("offers Sync from build on Home seeded as a copy of the built page and extended in the mockup while its built file is unchanged, on the page state and the listing card alike (fails when the action waits for the built page to change)", async () => {
    await writeSpecObject(
      withRecordedAt(extendedHome(await seededDesk(), PROMO)),
    );

    const relation = {
      kind: "copy",
      ref: "/",
      recorded: "v1",
      recordedAt: RECORDED_AT,
      current: "v1",
      builtChanged: false,
      editedLocally: true,
      localBlocks: [
        {
          change: "added",
          pointer: "/pages/0/tree/1",
          type: "KpiCard",
          id: "promo",
        },
      ],
    };
    expect((await stateOf("home"))?.built).to.deep.equal(relation);
    expect(await relatedOnCard()).to.deep.include({
      id: "home",
      title: "Home",
      built: relation,
    });
  });

  it("reads a copy left as converted in sync, then the built page's change alone once its source moves (fails when a change of the build reads as an edit in the mockup)", async () => {
    await writeSpecObject(await seededDesk());
    expect((await stateOf("home"))?.built).to.deep.include({
      builtChanged: false,
      editedLocally: false,
      localBlocks: [],
    });

    pages.structures.set("/", homeAt("v2", "Welcome back"));
    store.close();
    store = new MockupStore(root, pages);

    expect((await stateOf("home"))?.built).to.deep.include({
      kind: "copy",
      recorded: "v1",
      current: "v2",
      builtChanged: true,
      editedLocally: false,
      localBlocks: [],
    });
  });

  it("reads both causes on a copy the mockup extended once its built page moved too (fails when one cause hides the other)", async () => {
    await writeSpecObject(extendedHome(await seededDesk(), PROMO));
    pages.structures.set("/", homeAt("v2", "Welcome back"));

    expect((await stateOf("home"))?.built).to.deep.include({
      builtChanged: true,
      editedLocally: true,
      localBlocks: [
        {
          change: "added",
          pointer: "/pages/0/tree/1",
          type: "KpiCard",
          id: "promo",
        },
      ],
    });
  });

  it("reads the pages that extend a built page as one extension, its blocks local, and the built page's move past the version it records (fails when an extension is left out or never changes)", async () => {
    await writeSpecObject({
      version: 1,
      pages: [
        {
          id: "orders-plus",
          title: "Orders plus",
          extends: "shop.orders",
          sourceVersion: "v1",
          tree: [PROMO],
        },
        {
          id: "orders-more",
          title: "Orders more",
          extends: "shop.orders",
          tree: [],
        },
      ],
    });
    const extension = {
      kind: "extension",
      ref: "/shop/orders",
      recorded: "v1",
      editedLocally: true,
      localBlocks: [
        {
          change: "added",
          pointer: "/pages/0/tree/0",
          type: "KpiCard",
          id: "promo",
        },
      ],
    };
    expect((await stateOf("orders-plus"))?.built).to.deep.equal({
      ...extension,
      current: "v1",
      builtChanged: false,
    });

    pages.structures.set("/shop/orders", ordersAt("v2"));
    store.close();
    store = new MockupStore(root, pages);

    expect((await stateOf("orders-plus"))?.built).to.deep.equal({
      ...extension,
      current: "v2",
      builtChanged: true,
    });
  });
});

describe("[unit] what a build changes of a built page", () => {
  overTheBuild();

  it("tells the blocks added, changed and removed, each once, and what changed of the page itself, but says nothing of a removal once the built page moved (fails when a build's list misses a block, repeats a removed one's children, or blames the mockup for the app's change)", async () => {
    const built = homeAt("v3");
    built.blocks = structureOf("/", [
      { name: "welcome", type: "KpiCard", config: { title: "Welcome" } },
      { name: "visits", type: "KpiCard", config: { title: "Visits" } },
      {
        name: "notes",
        type: "Card",
        config: { title: "Notes" },
        children: [{ name: "last", type: "KpiCard", config: {} }],
      },
    ]).blocks;
    pages.structures.set("/", built);
    const seeded = await seededDesk();
    const [home] = objectsOf(seeded.pages);
    const [welcome, visits] = objectsOf(home?.tree);
    const hello = { ...welcome, options: { title: "Hello" } };
    await writeSpecObject({
      ...seeded,
      pages: [{ ...home, title: "Start", tree: [PROMO, hello, visits ?? {}] }],
    });

    expect((await stateOf("home"))?.built).to.deep.include({
      localBlocks: [
        {
          change: "added",
          pointer: "/pages/0/tree/0",
          type: "KpiCard",
          id: "promo",
        },
        {
          change: "changed",
          pointer: "/pages/0/tree/1",
          type: "KpiCard",
          id: "welcome",
          key: "welcome",
        },
      ],
      removedBlocks: [
        { id: "notes", key: "notes", type: "Card", title: "Notes" },
      ],
      changedDetails: ["title"],
    });

    pages.structures.set("/", { ...built, version: "v4" });
    store.close();
    store = new MockupStore(root, pages);

    const moved = (await stateOf("home"))?.built;
    expect(moved?.localBlocks.map(({ id }) => id)).to.deep.equal(["promo"]);
    expect(moved).not.to.have.any.keys("removedBlocks", "changedDetails");
  });
});

describe("[unit] a mockup page related to no built page, or to one that cannot be read", () => {
  overTheBuild();

  it("relates a page drawn by hand to no built page, and refuses to sync it (fails when every page offers the action)", async () => {
    const spec = {
      version: 1,
      pages: [{ id: "drawn", title: "Drawn", tree: [PROMO] }],
    };
    await writeSpecObject(spec);

    expect((await stateOf("drawn"))?.built).to.equal(undefined);
    expect(await relatedOnCard()).to.deep.equal([]);
    expect(
      await builtRelationOf(
        NAME,
        specSchema.parse(spec),
        "drawn",
        new BuilderReads(pages),
      ),
    ).to.deep.equal({ kind: "none" });
    expect(await syncFromBuild(root, NAME, "drawn", pages)).to.include({
      ok: false,
      error: "not_found",
    });
  });

  it("reads a related page as unreadable, and why, while the builder is off, has no such page or cannot read its file, and refuses to sync it then (fails when the page drops the action instead)", async () => {
    await writeSpecObject({
      version: 1,
      pages: [
        {
          id: "home",
          title: "Home",
          livePage: { ref: "/", version: "v1" },
          tree: [],
        },
        { id: "ghost-plus", title: "Ghost", extends: "shop.ghost", tree: [] },
        {
          id: "gone",
          title: "Gone",
          livePage: { ref: "/gone", version: "v1" },
          tree: [],
        },
      ],
    });
    const before = await specText();
    const reasonOf = async (id: string) =>
      (await stateOf(id))?.built?.unreadable?.reason;

    store.close();
    store = new MockupStore(root);
    expect(await reasonOf("home")).to.equal("builder_off");
    expect(await reasonOf("ghost-plus")).to.equal("builder_off");

    store.close();
    store = new MockupStore(root, pages);
    expect(await reasonOf("home")).to.equal(undefined);
    expect(await reasonOf("ghost-plus")).to.equal("not_found");
    expect(await reasonOf("gone")).to.equal("not_found");

    const failing: LivePages = {
      ...pages,
      pageStructure: () => Promise.reject(new Error("EACCES")),
    };
    store.close();
    store = new MockupStore(root, failing);
    expect(await reasonOf("home")).to.equal("unreadable");
    expect(await syncFromBuild(root, NAME, "home", failing)).to.include({
      ok: false,
      error: "unreadable",
    });
    expect(await syncFromBuild(root, NAME, "home", undefined)).to.include({
      ok: false,
      error: "unreadable",
    });
    expect(await specText()).to.equal(before);
  });
});

describe("[unit] sync from build", () => {
  overTheBuild();

  it("overwrites a copy with its built page, losing the blocks the mockup added (fails on a merge that keeps them)", async () => {
    await writeSpecObject(extendedHome(await seededDesk(), PROMO));

    const answer = await syncFromBuild(root, NAME, "home", pages);

    expect(answer).to.deep.equal({
      ok: true,
      url: "/studio/desk?page=home",
    });
    const [home] = (await specNow()).pages;
    expect(home.tree.map((node) => node.id)).to.deep.equal(["welcome"]);
    expect((await stateOf("home"))?.built).to.deep.include({
      editedLocally: false,
      localBlocks: [],
    });
  });

  it("overwrites every page that extends the built page with it: their blocks are gone and they record its version now (fails when a sync keeps the blocks, or leaves a sibling behind)", async () => {
    await writeSpecObject({
      version: 1,
      pages: [
        {
          id: "orders-plus",
          title: "Orders plus",
          extends: "shop.orders",
          sourceVersion: "v1",
          tree: [PROMO],
        },
        {
          id: "orders-more",
          title: "Orders more",
          extends: "shop.orders",
          tree: [{ type: "KpiCard", options: { title: "More" } }],
        },
      ],
    });
    pages.structures.set("/shop/orders", ordersAt("v2"));

    const answer = await syncFromBuild(root, NAME, "orders-plus", pages);

    expect(answer).to.deep.equal({
      ok: true,
      url: "/studio/desk?page=orders-plus",
    });
    expect(
      (await specNow()).pages.map(({ tree, sourceVersion }) => ({
        tree,
        sourceVersion,
      })),
    ).to.deep.equal([
      { tree: [], sourceVersion: "v2" },
      { tree: [], sourceVersion: "v2" },
    ]);
    expect((await stateOf("orders-plus"))?.built).to.deep.include({
      builtChanged: false,
      editedLocally: false,
      localBlocks: [],
    });
  });
});

describe("[unit] the version an extension is written against", () => {
  overTheBuild();

  it("writes nothing to spec.json while it lists or reads a mockup whose extension records no version (fails when a GET records it)", async () => {
    await writeSpecObject({
      version: 1,
      pages: [
        {
          id: "orders-plus",
          title: "Orders plus",
          extends: "shop.orders",
          tree: [PROMO],
        },
      ],
    });
    const before = await specText();

    await store.list(noCaptureDesign, "0.0.0");
    await store.state(NAME);

    expect(await specText()).to.equal(before);
    expect((await stateOf("orders-plus"))?.built).to.deep.include({
      builtChanged: false,
      current: "v1",
    });
    expect((await stateOf("orders-plus"))?.built?.recorded).to.equal(undefined);
  });

  it("records, when an extension is written, the version its built page has then, and keeps one it already records (fails when the write leaves the baseline out, or moves a recorded one)", async () => {
    const written = await withExtensionBaselines(
      {
        version: 1,
        pages: [
          { id: "new-plus", title: "New", extends: "shop.orders", tree: [] },
          {
            id: "old-plus",
            title: "Old",
            extends: "shop.orders",
            sourceVersion: "v0",
            tree: [],
          },
          { id: "ghost-plus", title: "Ghost", extends: "shop.ghost", tree: [] },
        ],
      },
      pages,
    );

    expect(
      specSchema.parse(written).pages.map((page) => page.sourceVersion),
    ).to.deep.equal(["v1", "v0", undefined]);
    expect(
      await withExtensionBaselines({ version: 1, pages: [] }, undefined),
    ).to.deep.equal({
      version: 1,
      pages: [],
    });
  });
});

/** The route and the registered full id of a page whose builder category, `form`, lost the categories above it. */
const NESTED_ROUTE = "/form/simple";
const NESTED_ID = "library.components.form.simple";

describe("[unit] a mockup page extending a built page in a nested category", () => {
  overTheBuild();

  beforeEach(() => {
    const structure = structureOf(NESTED_ROUTE, [], "v1");
    structure.page.id = "simple";
    structure.page.category = "form";
    pages.structures.set(NESTED_ROUTE, structure);
    pagesBySlug[NESTED_ROUTE] = {
      id: "simple",
      fullId: NESTED_ID,
      fullSlug: NESTED_ROUTE,
      displayName: "Simple form",
      layoutUrl: "",
      category: undefined,
    };
  });

  afterEach(() => {
    delete pagesBySlug[NESTED_ROUTE];
  });

  it("finds the app's page by the full id the app registers it under, and syncs from it (fails when the id is read from the builder's category alone)", async () => {
    await writeSpecObject({
      version: 1,
      title: "Desk",
      pages: [
        { id: "extra", title: "Extra", extends: NESTED_ID, tree: [PROMO] },
      ],
    });

    expect((await stateOf("extra"))?.built).to.deep.include({
      kind: "extension",
      ref: NESTED_ROUTE,
      current: "v1",
    });
    expect((await syncFromBuild(root, NAME, "extra", pages)).ok).to.equal(true);
    expect((await specNow()).pages[0]).to.deep.include({
      tree: [],
      sourceVersion: "v1",
    });
  });
});
