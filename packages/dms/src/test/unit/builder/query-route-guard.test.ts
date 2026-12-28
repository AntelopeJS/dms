import { expect } from "chai";
import type { AddQueryInput } from "@antelopejs/interface-dms-builder";
import {
  AddQuery,
  ConfigureQuery,
  CreateCategory,
  CreatePage,
  CreateResource,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
  snapshotFixture,
} from "./harness";

const PAGE = "/shop/board";
const PAGE_FILE = "board/page.ts";
const PAGE_GUARD = "@AuthUserWithPermission(BoardPage) _user: User";
const OWNER_GUARD = "@AuthOwnerOnly() _owner: User";
const PAGE_GUARD_IMPORT =
  'import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";';
const OWNER_GUARD_IMPORT =
  'import { AuthOwnerOnly } from "@antelopejs/interface-dms/auth";';
const COUNT: AddQueryInput = {
  name: "orders",
  resource: "order",
  template: "count",
};

let app: Fixture;

function expectOwnerGuard(): void {
  const page = app.read(PAGE_FILE);
  expect(page).to.contain(OWNER_GUARD);
  expect(page).to.contain(OWNER_GUARD_IMPORT);
  expect(page).to.not.contain("AuthUserWithPermission");
}

describe("a query route a developer reserved for the platform owner: rewritten with the page's own guard, it answers everyone who can open the page, without a word", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(
      await CreateResource({
        name: "order",
        fields: [
          {
            name: "status",
            label: "Status",
            dataType: { $dataType: "string" },
          },
        ],
      }),
      "CreateResource",
    );
    expectOk(
      await CreatePage({
        name: "board",
        displayName: "Board",
        category: "pages.shop",
      }),
      "CreatePage",
    );
    expectOk(await AddQuery(PAGE, COUNT), "AddQuery");
    const page = app.read(PAGE_FILE);
    expect(page).to.contain(PAGE_GUARD);
    expect(page).to.contain(PAGE_GUARD_IMPORT);
    app.write(
      PAGE_FILE,
      page
        .replace(PAGE_GUARD, OWNER_GUARD)
        .replace(PAGE_GUARD_IMPORT, OWNER_GUARD_IMPORT),
    );
    snapshotFixture();
  });

  beforeEach(() => {
    app = createFixture({ fromSnapshot: true });
  });

  after(() => destroyFixture());

  it("keeps the guard when the query is configured", async function () {
    this.timeout(60_000);
    expectOk(
      await ConfigureQuery(`${PAGE}@orders`, {
        params: { where: [{ field: "status", op: "eq", value: "paid" }] },
      }),
      "ConfigureQuery",
    );

    expectOwnerGuard();
  });

  it("keeps the guard when an editor saves the page", async function () {
    this.timeout(60_000);
    expectOk(
      await SetPageBlocks(PAGE, { blocks: [], queries: [COUNT] }),
      "SetPageBlocks",
    );

    expectOwnerGuard();
  });

  it("keeps the guard of an address when a save renames its query", async function () {
    this.timeout(60_000);
    expectOk(
      await SetPageBlocks(PAGE, {
        blocks: [],
        queries: [{ ...COUNT, name: "sales", endpoint: "/stats/orders" }],
      }),
      "SetPageBlocks",
    );

    expect(app.read(PAGE_FILE)).to.contain("async sales(");
    expectOwnerGuard();
  });

  it("guards a query added beside it with the page's permission", async function () {
    this.timeout(60_000);
    expectOk(await AddQuery(PAGE, { ...COUNT, name: "other" }), "AddQuery");

    const page = app.read(PAGE_FILE);
    expect(page).to.contain(OWNER_GUARD);
    expect(page).to.contain(PAGE_GUARD);
  });
});
