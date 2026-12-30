import { expect } from "chai";
import { MapResources } from "../../../implementations/dms-builder";
import { createFixture, expectOk } from "./harness";
import {
  asMapped as echoed,
  connectCatalog,
  mappedRelation,
  moduleFile,
  removeCatalog,
} from "./helpers/mapped-catalog";
import {
  ITEMS_FROM_STATUS,
  NULL_DISPLAY_FIELDS,
  ordersInput,
  SHOP,
  STATUS,
  TABS_FROM_STATUS,
  handEditedTabs,
  pageText,
} from "./helpers/shop-orders";
import { installedPriceTypeHasCurrency } from "./helpers/installed-interface";
import { MODULE, OP_TIMEOUT } from "./mapped-database";

const ordersMapped = () => mappedRelation("shop.orders");

describe("mapping columns with a display and a TableView with tabs, then the page's tabs replaced the way a person editing the page would", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    createFixture({ modules: [MODULE] });
    connectCatalog(SHOP);
  });

  after(removeCatalog);

  writesEachDisplay();
  writesTheTabsAndReadsThemBack();
  keepsTheTabsAPersonEdited();
});

function writesEachDisplay(): void {
  it("writes a badge as a select reading its items from its column, a price as the price DataType, and the relation under its label", async () => {
    expectOk(await MapResources(ordersInput()), "MapResources");
    const orders = moduleFile("shop/orders/data-api.ts");
    expect(orders).to.include("new DefaultDataTypes.SelectType({");
    expect(orders).to.match(ITEMS_FROM_STATUS);
    expect(orders).to.not.include('value: "paid"');
    expect(orders).to.include(
      'new DefaultDataTypes.PriceType({ unit: "major" })',
    );
    expect(orders).to.include('name: "Customer"');
    expect(moduleFile("shop/orders/database.ts")).to.include(
      '@Field("string") declare status: string;',
    );
  });

  it("writes a price with its currency, reads it back, and writes it plain with a warning when the code is not one", async function () {
    if (!installedPriceTypeHasCurrency()) {
      this.skip();
    }
    const fields = (currency: string) => [
      { column: "reference" },
      { column: "status", filterable: true, display: STATUS },
      { column: "total", display: { kind: "price" as const, currency } },
    ];
    expectOk(
      await MapResources(ordersInput({ fields: fields("USD") })),
      "MapResources",
    );
    expect(moduleFile("shop/orders/data-api.ts")).to.include(
      'new DefaultDataTypes.PriceType({ unit: "major", currency: "USD" })',
    );
    const read = await ordersMapped();
    expect(
      read.resource.fields.find((field) => field.column === "total")?.display
        ?.value,
    ).to.deep.equal({ kind: "price", currency: "USD", unit: "major" });

    const refused = await MapResources(
      ordersInput({ fields: fields("dollars") }),
    );
    expectOk(refused, "MapResources with a bad currency");
    expect(
      refused.ok && refused.warnings?.map((warning) => warning.code),
    ).to.include("display_dropped");
    expect(moduleFile("shop/orders/data-api.ts")).to.not.include("currency:");
  });
}

function writesTheTabsAndReadsThemBack(): void {
  it("writes the tabs as a read of the badge column's values", async () => {
    expectOk(await MapResources(ordersInput()), "MapResources");
    const page = await pageText();
    expect(page).to.match(TABS_FROM_STATUS);
    expect(page).to.not.include("status-paid");
  });

  it("reads the display and the tabs back, and a remap that sends them back changes nothing", async () => {
    expectOk(await MapResources(ordersInput()), "MapResources");
    const read = await ordersMapped();
    const status = read.resource.fields.find(
      (field) => field.column === "status",
    );
    expect(status?.display?.value).to.deep.equal({ kind: "badge", items: [] });
    expect(
      read.resource.fields.find((field) => field.column === "total")?.display
        ?.value,
    ).to.deep.equal({ kind: "price", unit: "major" });
    expect(read.resource.tabs?.value).to.deep.equal({ column: "status" });
    const remapped = await MapResources({
      module: MODULE,
      connection: "shop",
      resources: [echoed(read)],
    });
    expectOk(remapped, "MapResources from GetMapping");
    expect(
      remapped.ok && remapped.changes.map((change) => change.diff),
    ).to.deep.equal([]);
    expect(moduleFile("shop/orders/data-api.ts")).to.include(
      "new DefaultDataTypes.SelectType({",
    );
  });
}

function keepsTheTabsAPersonEdited(): void {
  it("keeps the tabs a person edited on the page when a remap sends the mapping back", async () => {
    await handEditedTabs();
    const read = await ordersMapped();
    expect(read.resource.tabs).to.equal(undefined);
    expectOk(
      await MapResources({
        module: MODULE,
        connection: "shop",
        resources: [echoed(read)],
      }),
      "MapResources after a hand edit",
    );
    const page = await pageText();
    expect(page).to.include('label: "Everything"');
    expect(page).to.not.include("tabsFrom");
    expect(moduleFile("shop/orders/data-api.ts")).to.include(
      "new DefaultDataTypes.SelectType({",
    );
  });

  it("writes the plain column when the display is null, and leaves the tabs the page holds", async () => {
    await handEditedTabs();
    expectOk(
      await MapResources(
        ordersInput({
          fields: NULL_DISPLAY_FIELDS,
          tabs: null,
        }),
      ),
      "MapResources without displays",
    );
    const orders = moduleFile("shop/orders/data-api.ts");
    expect(orders).to.not.include("SelectType");
    expect(orders).to.not.include("PriceType");
    expect(await pageText()).to.include('label: "Everything"');
  });
}
