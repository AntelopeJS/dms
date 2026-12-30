import { TABLE_VIEW_COMPONENT_NAME } from "@antelopejs/interface-dms/component-options/internal/page-layout";
import { expect } from "chai";
import { catalogueOf, listedAction } from "../../../mcp/actions";
import type { ExcludedFields } from "../../../mcp/data";
import type { JsonObject } from "../../../mcp/json";

const PAGE = "/customers";
const LOCATION = "/api/customers";
const NOTHING_EXCLUDED: ExcludedFields = new Map();

const FORM = {
  options: {
    schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        email: { type: "string" },
        address: { type: "object" },
      },
      required: ["name", "email", "address"],
    },
  },
};

function layoutOf(options: JsonObject) {
  return {
    components: {
      content: {
        componentName: TABLE_VIEW_COMPONENT_NAME,
        options: {
          location: LOCATION,
          labelKey: "name",
          columns: [
            { id: "name", accessorKey: "name" },
            { id: "email", accessorKey: "email", listable: false, ai: false },
          ],
          rowActions: { add: true, edit: true },
          formComponents: { new: FORM, edit: FORM },
          ...options,
        },
        children: [],
      },
    },
  };
}

function actionsOf(options: JsonObject, excluded = NOTHING_EXCLUDED) {
  return catalogueOf(PAGE, layoutOf(options), excluded);
}

describe("[unit] the actions an agent may propose", () => {
  const customOf = (url: string) =>
    actionsOf({
      rowActions: {
        custom: [{ id: "ship", label: "Ship", target: { type: "api", url } }],
      },
    });

  it("reads a target's tokens written with spaces (fails when it calls the action once for all rows, or offers one that needs the page's URL)", () => {
    const [ship] = customOf("/api/orders/{{ row._id }}/ship");
    expect(ship.custom?.perRow).to.equal(true);
    expect(customOf("/api/orders/{{ params.id }}/ship")).to.deep.equal([]);
  });

  it("finds a table inside a component that has no options, which the served layout leaves out (fails when the whole block is skipped)", () => {
    const { content } = layoutOf({}).components;
    const wrapper = {
      componentName: "MyWrapper",
      children: [{ id: "table", component: content }],
    };
    expect(
      catalogueOf(
        PAGE,
        { components: { content: wrapper } },
        NOTHING_EXCLUDED,
      ).map((action) => action.id),
    ).to.deep.equal([
      `${PAGE}#content.table#add`,
      `${PAGE}#content.table#edit`,
    ]);
  });

  it("walks nested children across top-level components in order and skips non-table or malformed entries", () => {
    const tableA = layoutOf({
      rowActions: { add: true },
    }).components.content;
    const tableB = layoutOf({
      location: "/api/orders",
      rowActions: { edit: true },
    }).components.content;
    const layout = {
      components: {
        ignored: null,
        main: {
          componentName: "Tabs",
          children: [
            {
              id: "first",
              component: {
                componentName: "Section",
                children: [
                  { id: "customers", component: tableA },
                  { id: "bad", component: "not-an-object" },
                ],
              },
            },
            {
              id: "broken-table",
              component: {
                componentName: TABLE_VIEW_COMPONENT_NAME,
                options: { notALocation: true },
              },
            },
          ],
        },
        side: {
          componentName: "Panel",
          children: [{ id: "orders", component: tableB }],
        },
      },
    };
    expect(
      catalogueOf(PAGE, layout, NOTHING_EXCLUDED).map((action) => action.id),
    ).to.deep.equal([
      `${PAGE}#main.first.customers#add`,
      `${PAGE}#side.orders#edit`,
    ]);
  });
});

describe("[unit] dashboard actions leave out the fields hidden from AI", () => {
  it("hides a column its code marks ai: false, listed or not, and those its workspace hides (fails if only listed columns count)", () => {
    const excluded = new Map([[LOCATION, new Set(["address"])]]);
    const [add] = actionsOf({}, excluded);
    expect([...add.table.hidden].sort()).to.deep.equal(["address", "email"]);
  });

  it("offers neither a hidden field nor a requirement of one in an add's input (fails if the form's schema is handed out as it is)", () => {
    const [add] = actionsOf({});
    expect(add).to.not.equal(undefined);
    const { input } = listedAction(add);
    expect(input).to.deep.include({
      properties: {
        values: {
          type: "object",
          properties: { name: { type: "string" }, address: { type: "object" } },
          required: ["name", "address"],
        },
      },
    });
  });

  it("offers no action on a table whose rows are named by a hidden field (fails if a row id may probe it)", () => {
    expect(actionsOf({ rowIdKey: "name" })).to.have.length(2);
    expect(actionsOf({ rowIdKey: "email" })).to.deep.equal([]);
  });

  it("offers no action whose rule reads a hidden field, however deep (fails if a rule's verdict may probe it)", () => {
    const excluded = new Map([[LOCATION, new Set(["address"])]]);
    const named = { field: "name", notEquals: "" };
    const notInParis = { not: { field: "address.city", equals: "Paris" } };
    const rule = { and: [named, notInParis] };
    const actions = actionsOf(
      { rowActions: { add: true, edit: { rule } } },
      excluded,
    );
    expect(actions.map((action) => action.kind)).to.deep.equal(["add"]);
    expect(
      actionsOf({ rowActions: { add: true, edit: { rule } } }).map(
        (action) => action.kind,
      ),
    ).to.deep.equal(["add", "edit"]);
  });
});
