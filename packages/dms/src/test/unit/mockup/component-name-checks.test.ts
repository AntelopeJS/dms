import { expect } from "chai";
import {
  compileSpec,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";

const DEMO = mockupNameSchema.parse("demo");

/** A read-only spec whose table, named by `table`, has no caption, adds rows, and opens its details on a form in edit mode. */
function specOf(table: JsonObject): JsonObject {
  return {
    version: 1,
    data: { connection: "erp", access: "read" },
    entities: { orders: { fields: { total: { type: "number" } } } },
    pages: [
      {
        id: "orders",
        title: "Orders",
        description: "Every order.",
        fixtures: { orders: [{ _id: "o1", total: 5 }] },
        tree: [
          {
            ...table,
            options: {
              fetchUrl: "fixture:orders",
              columns: { total: { type: "number" } },
              rowActions: { add: true, details: true },
              formContainer: {
                type: "page",
                pages: { details: { urlSlug: "page:order", customPage: true } },
              },
            },
          },
        ],
      },
      {
        id: "order",
        title: "Order",
        description: "One order.",
        parent: "orders",
        route: ":id",
        tree: [
          {
            type: "ResourceForm",
            options: {
              mode: "edit",
              fetchUrl: "fixture:orders",
              fields: [{ id: "total", type: "number" }],
            },
          },
        ],
      },
    ],
  };
}

function found(table: JsonObject) {
  const read = parseSpec(JSON.stringify(specOf(table)));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const { issues, warnings } = compileSpec(DEMO, read.spec);
  return {
    issues: issues.map(({ path }) => path),
    warnings: warnings.map(({ message }) => message),
  };
}

describe("[unit] the checks of a whole mockup, on a block named by its component", () => {
  it("finds in a table named by its component what it finds in a TableView: no caption, rows written on a read-only connection and to no entity, and the wrong mode of its details form (fails when the checks know a block by its type alone)", () => {
    const typed = found({ type: "TableView" });

    expect(typed.issues).to.deep.equal([
      "/pages/0/tree/0/options/caption",
      "/pages/1/tree/0/options/mode",
      "/pages/0/tree/0/options/rowActions/add",
      "/pages/1/tree/0/options/mode",
    ]);
    expect(typed.warnings).to.include(
      "this TableView writes rows (rowActions.add) to no entity: its fetchUrl names no fixture of one",
    );
    expect(found({ componentName: "dms-table-view" })).to.deep.equal(typed);
  });
});
