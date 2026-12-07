import { expect } from "chai";
import { servedTables, TABLE_VIEW_COMPONENT_NAME } from "../../../mcp/data";

const COMPARE_MODES = ["eq", "contains"];

function column(field: string, localized?: boolean, ai?: boolean) {
  return {
    id: field,
    accessorKey: field,
    header: field,
    localized,
    ai,
    enableSorting: true,
    enableColumnFilter: true,
    type: { id: "string", compareModes: COMPARE_MODES },
  };
}

describe("[unit] data tools describe a table view's columns", () => {
  it("marks a localized column, and gives it no sort or filter, which the list route cannot serve on its texts in every language (fails if a localized column keeps the sort or filter of its type)", () => {
    const [table] = servedTables({
      components: {
        content: {
          componentName: TABLE_VIEW_COMPONENT_NAME,
          options: {
            location: "/api/products",
            columns: [column("name", true), column("code")],
          },
          children: [],
        },
      },
    });

    expect(table?.columns).to.deep.equal([
      {
        field: "name",
        header: "name",
        type: "string",
        localized: true,
        sortable: false,
        filterModes: [],
      },
      {
        field: "code",
        header: "code",
        type: "string",
        sortable: true,
        filterModes: COMPARE_MODES,
      },
    ]);
  });

  it("marks a localized column its code keeps from AI as redacted, not localized (fails if the localized flag survives on a hidden column)", () => {
    const [table] = servedTables({
      components: {
        content: {
          componentName: TABLE_VIEW_COMPONENT_NAME,
          options: {
            location: "/api/products",
            columns: [column("name", true, false)],
          },
          children: [],
        },
      },
    });

    expect(table?.columns).to.deep.equal([
      {
        field: "name",
        header: "name",
        type: "string",
        sortable: false,
        filterModes: [],
        redacted: true,
      },
    ]);
  });
});
