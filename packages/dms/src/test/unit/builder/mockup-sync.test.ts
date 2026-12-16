import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  AddBlock,
  CreateCategory,
  CreatePage,
  GetPageStructure,
  GetResourceStructure,
  ListCategories,
  ListPages,
} from "../../../implementations/dms-builder";
import {
  editPageAsMockup,
  type LivePages,
  MockupStore,
  type MockupSpec,
  mockupNameSchema,
  specSchema,
} from "../../../mockup";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

/** The design the listing reads: these tests keep no capture, so any fingerprint does. */
const noCaptureDesign = async () => "design";

const OP_TIMEOUT = 60_000;
const BUILDER: LivePages = {
  listPages: () => ListPages(),
  listCategories: () => ListCategories(),
  pageStructure: (ref) => GetPageStructure(ref),
  resourceStructure: (ref) => GetResourceStructure(ref),
};
const ORDERS = { ref: "/shop/orders", file: "orders/page.ts" };
const STOCK = { ref: "/shop/stock", file: "stock/page.ts" };
const BUILT = mockupNameSchema.parse("shop");
const HAND = mockupNameSchema.parse("hand-drawn");

let app: Fixture;
let mockups: string;
let store: MockupStore;

async function specOf(name: string) {
  return specSchema.parse(
    JSON.parse(await readFile(join(mockups, name, "spec.json"), "utf8")),
  );
}

async function writeSpec(name: string, spec: MockupSpec): Promise<void> {
  await mkdir(join(mockups, name), { recursive: true });
  await writeFile(join(mockups, name, "spec.json"), JSON.stringify(spec));
}

/** Each page of mockup `name` related to a built page, as its card on the Mockups page lists it. */
async function relatedPages(name: string) {
  const summary = (await store.list(noCaptureDesign, "0.0.0")).find(
    (entry) => entry.name === name,
  );
  if (!summary) throw new Error(`${name} is not listed`);
  return summary.relatedPages.map(({ id, built }) => ({
    id,
    builtChanged: built.builtChanged,
    editedLocally: built.editedLocally,
  }));
}

/** The ids of the pages of mockup `name` whose built page changed since, as the viewer reads them. */
async function builtChangedOf(name: string) {
  const state = await store.state(mockupNameSchema.parse(name));
  return state?.pages.flatMap((page) =>
    page.built?.builtChanged ? [page.id] : [],
  );
}

function retitle(file: string, title: string): void {
  app.write(
    file,
    app.read(file).replace(/displayName: "[^"]*"/, `displayName: "${title}"`),
  );
}

/** An app with two pages of the shop, each holding one KPI. */
async function createShop(): Promise<void> {
  app = createFixture();
  expectOk(
    await CreateCategory({ name: "shop", displayName: "Shop" }),
    "CreateCategory",
  );
  for (const name of ["orders", "stock"]) {
    expectOk(
      await CreatePage({ name, displayName: name, category: "pages.shop" }),
      "CreatePage",
    );
    expectOk(
      await AddBlock({
        page: `/shop/${name}`,
        name: "kpi",
        type: "KpiCard",
        config: { title: name },
      }),
      "AddBlock",
    );
  }
}

describe("[unit] mockup pages against the real builder, over one built mockup of two pages each linked to the live page it was built into, and one hand-drawn built mockup linked to none", () => {
  before(async function () {
    this.timeout(120_000);
    await createShop();
    mockups = await mkdtemp(join(tmpdir(), "dms-mockup-sync-"));
    store = new MockupStore(mockups, BUILDER);
  });

  beforeEach(async function () {
    this.timeout(OP_TIMEOUT);
    await rm(mockups, { recursive: true, force: true });
    await mkdir(mockups);
    retitle(ORDERS.file, "orders");
    retitle(STOCK.file, "stock");
    const pages = [];
    for (const page of [ORDERS, STOCK]) {
      const opened = await editPageAsMockup(
        mockups,
        { pageRef: page.ref },
        {},
        BUILDER,
      );
      if (!opened.ok) throw new Error(JSON.stringify(opened));
      pages.push((await specOf(opened.mockup)).pages[0]);
      await rm(join(mockups, opened.mockup), { recursive: true });
    }
    const built = {
      at: "2026-11-14T00:00:00Z",
      pages: [{ path: ORDERS.ref }, { path: STOCK.ref }],
    };
    await writeSpec(BUILT, { version: 1, built, pages });
    await writeSpec(HAND, {
      version: 1,
      built,
      pages: [{ id: "drawn", title: "Drawn", tree: [] }],
    });
  });

  after(async () => {
    store.close();
    destroyFixture();
    await rm(mockups, { recursive: true, force: true });
  });

  it("keeps a mockup page converted from the real builder in sync with it, untouched or when its page file is touched but its content is not (fails a check on file times, or a conversion that is not stable)", async function () {
    this.timeout(OP_TIMEOUT);
    const later = new Date(Date.now() + 60_000);
    await utimes(join(app.root, "src", ORDERS.file), later, later);

    expect(await relatedPages(BUILT)).to.deep.equal([
      { id: "shop-orders", builtChanged: false, editedLocally: false },
      { id: "shop-stock", builtChanged: false, editedLocally: false },
    ]);
  });

  it("marks each edited page changed, and updating one from its page clears only that one, in the same mockup", async function () {
    this.timeout(OP_TIMEOUT);
    retitle(ORDERS.file, "Orders, edited");
    retitle(STOCK.file, "Stock, edited");
    expect(await relatedPages(BUILT)).to.deep.equal([
      { id: "shop-orders", builtChanged: true, editedLocally: false },
      { id: "shop-stock", builtChanged: true, editedLocally: false },
    ]);

    const opened = await editPageAsMockup(
      mockups,
      { pageRef: ORDERS.ref },
      { mockup: BUILT },
      BUILDER,
    );
    if (!opened.ok || opened.outcome !== "reopened")
      throw new Error(JSON.stringify(opened));
    expect(opened).to.deep.include({
      mockup: BUILT,
      page: "shop-orders",
      stale: true,
    });
    const replaced = await editPageAsMockup(
      mockups,
      { pageRef: ORDERS.ref },
      { mockup: BUILT, replace: true, digest: opened.digest },
      BUILDER,
    );

    expect(replaced).to.deep.include({
      ok: true,
      outcome: "replaced",
      mockup: BUILT,
    });
    expect(await relatedPages(BUILT)).to.deep.equal([
      { id: "shop-orders", builtChanged: false, editedLocally: false },
      { id: "shop-stock", builtChanged: true, editedLocally: false },
    ]);
    expect(
      (await store.list(noCaptureDesign, "0.0.0"))
        .map((entry) => entry.name)
        .sort(),
    ).to.deep.equal([HAND, BUILT].sort());
  });

  it("reads the built page's change on the one page of a mockup whose live page changed, and none on a mockup linked to none (fails when every linked page reads changed, or a hand-drawn page does)", async function () {
    this.timeout(OP_TIMEOUT);
    expect(await builtChangedOf(BUILT)).to.deep.equal([]);

    retitle(STOCK.file, "Stock, edited");
    store.close();
    store = new MockupStore(mockups, BUILDER);

    expect(await builtChangedOf(BUILT)).to.deep.equal(["shop-stock"]);
    expect(await builtChangedOf(HAND)).to.deep.equal([]);
    expect(await builtChangedOf("missing")).to.equal(undefined);
  });

  it("relates no page of a mockup linked to none, and refuses to update that mockup from the page (fails a fallback that makes a second mockup)", async function () {
    this.timeout(OP_TIMEOUT);
    retitle(ORDERS.file, "Orders, edited");

    expect(await relatedPages(HAND)).to.deep.equal([]);
    const answer = await editPageAsMockup(
      mockups,
      { pageRef: ORDERS.ref },
      { mockup: HAND },
      BUILDER,
    );
    expect(answer).to.deep.include({ ok: false, error: "not_found" });
    expect(
      (await store.list(noCaptureDesign, "0.0.0"))
        .map((entry) => entry.name)
        .sort(),
    ).to.deep.equal([HAND, BUILT].sort());
  });
});
