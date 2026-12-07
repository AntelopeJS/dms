import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { BuilderReads } from "../../../mockup/built-sync";
import { syncExtension } from "../../../mockup/extension-sync";
import { MockupStore, mockupNameSchema } from "../../../mockup";
import { stubPages, structureOf } from "../../helpers/live-page";

const NAME = mockupNameSchema.parse("shop");

/** The built page `shop.orders` at `version`. */
function ordersAt(version: string) {
  const structure = structureOf("/shop/orders", [], version);
  structure.page.id = "orders";
  structure.page.category = "shop";
  return structure;
}

const EXTENSIONS = {
  version: 1,
  pages: [
    {
      id: "orders-plus",
      title: "Orders plus",
      extends: "shop.orders",
      tree: [{ type: "KpiCard", options: { title: "Late", staticValue: 3 } }],
    },
    {
      id: "orders-more",
      title: "Orders more",
      extends: "shop.orders",
      tree: [],
    },
    { id: "ghost-plus", title: "Ghost", extends: "shop.ghost", tree: [] },
  ],
};

let root: string;
let pages: ReturnType<typeof stubPages>;
let store: MockupStore;

async function specText(): Promise<string> {
  return readFile(join(root, NAME, "spec.json"), "utf8");
}

const pagesSchema = z.object({
  pages: z.array(
    z.object({ sourceVersion: z.string().optional(), tree: z.unknown() }),
  ),
});

function recorded(text: string): Array<string | undefined> {
  return pagesSchema
    .parse(JSON.parse(text))
    .pages.map((page) => page.sourceVersion);
}

function treesOf(text: string): unknown[] {
  return pagesSchema.parse(JSON.parse(text)).pages.map((page) => page.tree);
}

describe("[unit] sync from build of an extension of a built page", () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-extension-sync-"));
    await mkdir(join(root, NAME));
    await writeFile(join(root, NAME, "spec.json"), JSON.stringify(EXTENSIONS));
    pages = stubPages([ordersAt("v1")]);
    store = new MockupStore(root, pages);
  });

  afterEach(async () => {
    store.close();
    await rm(root, { recursive: true, force: true });
  });

  it("lists an extension once the page it extends moves past the version it was first read at, and lists none before (fails when an extension never qualifies, or qualifies on its first read)", async () => {
    expect(await store.outOfSync(NAME)).to.deep.equal([]);
    expect(recorded(await specText())).to.deep.equal(["v1", "v1", undefined]);

    pages.structures.set("/shop/orders", ordersAt("v2"));

    expect(await store.outOfSync(NAME)).to.deep.equal([
      "orders-plus",
      "orders-more",
    ]);
  });

  it("syncs every extension of the page at the new version and keeps their blocks (fails when a sync converts the extension into a copy of the built page, or leaves a sibling extension out of sync)", async () => {
    await store.outOfSync(NAME);
    pages.structures.set("/shop/orders", ordersAt("v2"));
    const before = treesOf(await specText());

    const answer = await syncExtension(
      root,
      NAME,
      "orders-plus",
      new BuilderReads(pages),
    );
    const after = await specText();

    expect(answer).to.deep.equal({ ok: true, version: "v2" });
    expect(await store.outOfSync(NAME)).to.deep.equal([]);
    expect(recorded(after)).to.deep.equal(["v2", "v2", undefined]);
    expect(treesOf(after)).to.deep.equal(before);
  });

  it("refuses to sync a page that extends nothing, or a page the builder lacks", async () => {
    const reads = new BuilderReads(pages);

    expect(await syncExtension(root, NAME, "missing", reads)).to.include({
      ok: false,
      error: "not_found",
    });
    expect(await syncExtension(root, NAME, "ghost-plus", reads)).to.include({
      ok: false,
      error: "not_found",
    });
  });
});
