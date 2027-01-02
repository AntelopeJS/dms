import { expect } from "chai";
import { type DrawnWith, pageKeys } from "../../../mcp/mockup-export";
import type { MockupVersion } from "../../../mockup";

const TARGETS = [
  { id: "orders", hasBlocks: true },
  { id: "order", hasBlocks: true },
];

const DRAWN_WITH: DrawnWith = {
  tenant: undefined,
  dms: "1.4.0",
  installed: ["saas@2.0.0", "mailing@1.1.0"],
  owner: { language: "en" },
  zone: "UTC",
  day: "2027-01-02",
};

/** A list of orders with its rows, and the detail sub-page that reads them, as a sub-page reads the fixtures of its ancestors. */
function shop(
  customer: string,
  caption = "Order",
  title = "Orders",
): Pick<MockupVersion, "spec"> {
  return {
    spec: {
      version: 1,
      title: "Shop",
      pages: [
        {
          id: "orders",
          title,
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
    const before = pageKeys(shop("Anna"), TARGETS, DRAWN_WITH);
    const rows = pageKeys(shop("Ben"), TARGETS, DRAWN_WITH);
    const tree = pageKeys(shop("Anna", "Details"), TARGETS, DRAWN_WITH);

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

  it("gives every page a new key when the menu, a composition, the design, a module, the DMS, the owner's language or region, the machine's time zone or the day changed, and the changed page alone a new key when only its own tree did (fails when one of them keeps an old picture, or a change to one page redraws the others)", () => {
    const base: Pick<MockupVersion, "spec" | "uses" | "design"> = {
      ...shop("Anna"),
      uses: { "order-card": { seq: 1, definition: { type: "Card" } } },
      design: { system: "clean", seq: 3 },
    };
    const changes = {
      menu: {
        version: { ...base, ...shop("Anna", "Order", "All orders") },
        drawnWith: DRAWN_WITH,
      },
      composition: {
        version: {
          ...base,
          uses: { "order-card": { seq: 2, definition: { type: "Panel" } } },
        },
        drawnWith: DRAWN_WITH,
      },
      design: {
        version: { ...base, design: { system: "clean", seq: 4 } },
        drawnWith: DRAWN_WITH,
      },
      "spec modules": {
        version: { ...base, spec: { ...base.spec, modules: ["saas"] } },
        drawnWith: DRAWN_WITH,
      },
      "installed module": {
        version: base,
        drawnWith: {
          ...DRAWN_WITH,
          installed: ["saas@2.1.0", "mailing@1.1.0"],
        },
      },
      dms: { version: base, drawnWith: { ...DRAWN_WITH, dms: "1.5.0" } },
      tenant: { version: base, drawnWith: { ...DRAWN_WITH, tenant: "acme" } },
      "owner's language": {
        version: base,
        drawnWith: {
          ...DRAWN_WITH,
          owner: { ...DRAWN_WITH.owner, language: "fr" },
        },
      },
      "owner's time zone": {
        version: base,
        drawnWith: {
          ...DRAWN_WITH,
          owner: { ...DRAWN_WITH.owner, timeZone: "Europe/Brussels" },
        },
      },
      "machine's time zone": {
        version: base,
        drawnWith: { ...DRAWN_WITH, zone: "America/New_York" },
      },
      day: { version: base, drawnWith: { ...DRAWN_WITH, day: "2027-01-03" } },
    };
    const before = pageKeys(base, TARGETS, DRAWN_WITH);
    const same = pageKeys(base, TARGETS, {
      ...DRAWN_WITH,
      installed: [...DRAWN_WITH.installed].reverse(),
    });

    expect(same).to.deep.equal(before);
    expect(
      Object.fromEntries(
        Object.entries(changes).map(([change, { version, drawnWith }]) => {
          const after = pageKeys(version, TARGETS, drawnWith);
          return [
            change,
            TARGETS.map(({ id }) => after.get(id) === before.get(id)),
          ];
        }),
      ),
    ).to.deep.equal(
      Object.fromEntries(
        Object.keys(changes).map((change) => [change, [false, false]]),
      ),
    );
  });
});
