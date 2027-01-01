import { expect } from "chai";
import { pageKeys } from "../../../mcp/mockup-export/views";
import type { MockupVersion } from "../../../mockup";

const TARGETS = [
  { id: "orders", hasBlocks: true },
  { id: "order", hasBlocks: true },
];

/** A list of orders with its rows, and the detail sub-page that reads them, as a sub-page reads the fixtures of its ancestors. */
function shop(
  customer: string,
  caption = "Order",
): Pick<MockupVersion, "spec"> {
  return {
    spec: {
      version: 1,
      title: "Shop",
      pages: [
        {
          id: "orders",
          title: "Orders",
          fixtures: { orders: [{ id: "1", customer, total: 10 }] },
          tree: [
            { type: "TableView", options: { fetchUrl: "fixture:orders" } },
          ],
        },
        {
          id: "order",
          title: "Order",
          parent: "orders",
          route: ":id",
          tree: [
            {
              type: "ResourceForm",
              options: { fetchUrl: "fixture:orders", caption },
            },
          ],
        },
      ],
    },
  };
}

describe("[unit] the views of a mockup's versions: page keys", () => {
  it("gives a sub-page a new key when its parent's rows change, and keeps a page's key when only another page's tree changed (fails when a page's fixtures count for that page alone, so its detail page keeps an old picture, or when one page's tree redraws every page)", () => {
    const before = pageKeys(shop("Anna"), TARGETS, undefined);
    const rows = pageKeys(shop("Ben"), TARGETS, undefined);
    const tree = pageKeys(shop("Anna", "Details"), TARGETS, undefined);

    expect({
      orderAfterRows: rows.get("order") === before.get("order"),
      ordersAfterTree: tree.get("orders") === before.get("orders"),
      orderAfterTree: tree.get("order") === before.get("order"),
    }).to.deep.equal({
      orderAfterRows: false,
      ordersAfterTree: true,
      orderAfterTree: false,
    });
  });
});
