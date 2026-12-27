import { expect } from "chai";
import {
  AddBlock,
  ConfigurePage,
  CreateCategory,
  CreatePage,
  DeletePage,
  ListPages,
  MapResources,
  PreviewMapResources,
} from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  freshApp,
  installShopCatalog,
  ordersInput,
  ordersPage,
  removeShopCatalog,
} from "./helpers/table-view-shop";
import { MODULE, OP_TIMEOUT } from "./mapped-database";

const ORDERS = "shop/shop/orders";
const CUSTOMERS = "shop/shop/customers";
const OWN_TITLE = "My overview";

/** Writes a page of the person's own whose block `table` shows a mapped table. */
async function createOwnPage(
  name: string,
  category: string,
  controller: string,
): Promise<string> {
  const page = expectOk(
    await CreatePage({
      name,
      displayName: OWN_TITLE,
      category,
      module: MODULE,
    }),
    "CreatePage",
  );
  expectOk(
    await AddBlock({
      page: page.ref,
      name: "table",
      type: "TableView",
      controller,
      config: { caption: OWN_TITLE },
    }),
    "AddBlock",
  );
  return page.ref;
}

async function pageTitles(): Promise<Record<string, string>> {
  return Object.fromEntries(
    (await ListPages()).map((page) => [page.ref, page.displayName]),
  );
}

describe("mapping again a table that a person's own page shows too: a remap that takes any page showing the table for the one it wrote renames or deletes the person's", function () {
  this.timeout(OP_TIMEOUT);

  let section = "";
  let own = "";

  before(installShopCatalog);

  beforeEach(async () => {
    freshApp();
    expectOk(await MapResources(ordersInput()), "MapResources");
    section = expectOk(
      await CreateCategory({
        name: "aaa",
        displayName: "Mine",
        module: MODULE,
      }),
      "CreateCategory",
    ).ref;
    own = await createOwnPage("overview", section, ORDERS);
  });

  after(removeShopCatalog);

  async function moveOrdersPage(): Promise<string> {
    const { ref } = await ordersPage();
    return expectOk(
      await ConfigurePage(ref, { category: section }),
      "move the orders page",
    ).ref;
  }

  it("gives the title to the page it wrote and moved, not to the person's", async () => {
    const moved = await moveOrdersPage();
    expectOk(await MapResources(ordersInput({ title: "All orders" })), "remap");
    const titles = await pageTitles();
    expect(titles[own]).to.equal(OWN_TITLE);
    expect(titles[moved]).to.equal("All orders");
  });

  it("removes the page it wrote alone, and names the person's that still shows the table", async () => {
    const moved = await moveOrdersPage();
    const input = ordersInput({ tableView: false });
    expect(
      expectOk(await PreviewMapResources(input), "preview").pagesToRemove,
    ).to.deep.equal([moved]);
    const removed = await MapResources(input);
    expectOk(removed, "remap");
    expect(await pageTitles())
      .to.include({ [own]: OWN_TITLE })
      .and.to.not.have.property(moved);
    const warnings = (removed.ok && removed.warnings) || [];
    expect(
      warnings.filter(({ message }) => message.includes(own)),
    ).to.have.length(1);
  });

  it("writes a page of its own again once the person deleted the one it wrote", async () => {
    const { ref } = await ordersPage();
    expectOk(await DeletePage(ref), "DeletePage");
    expectOk(await MapResources(ordersInput({ title: "All orders" })), "remap");
    const titles = await pageTitles();
    expect(titles[own]).to.equal(OWN_TITLE);
    expect(titles[ref]).to.equal("All orders");
  });

  it("leaves a page in its place that shows another table", async () => {
    const page = await ordersPage();
    expectOk(await DeletePage(page.ref), "DeletePage");
    const taken = await createOwnPage(page.id, page.category, CUSTOMERS);
    const mapped = await MapResources(ordersInput({ title: "All orders" }));
    expectOk(mapped, "remap");
    expect((await pageTitles())[taken]).to.equal(OWN_TITLE);
    expect(JSON.stringify(mapped)).to.include("page_not_written");
  });
});
