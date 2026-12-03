import { expect } from "chai";
import { z } from "zod";
import { compileSpec, mockupNameSchema, parseSpec } from "../../../mockup";

const ORDERS = [
  { _id: "o1", customer: "Acme", total: 120, status: "paid" },
  { _id: "o2", customer: "Brightline", total: 480, status: "pending" },
  { _id: "o3", customer: "Corvid", total: 75, status: "refunded" },
];

const TABLE = {
  type: "TableView",
  options: {
    caption: "Orders",
    fetchUrl: "fixture:orders",
    rowIdKey: "_id",
    tabs: [
      { id: "all", label: "All" },
      {
        id: "paid",
        label: "Paid",
        filter: { accessorKey: "status", mode: "is", value: "paid" },
      },
    ],
    quickFilters: [{ field: "status" }],
    columns: {
      customer: { type: "string", sortable: true },
      total: { type: "number", sortable: true },
      status: { type: "string", filterable: true },
    },
  },
};

const SPEC = JSON.stringify({
  version: 1,
  pages: [
    {
      id: "home",
      title: "Home",
      fixtures: { orders: ORDERS },
      tree: [TABLE],
    },
  ],
});

const capabilitiesSchema = z.object({
  source: z.object({
    capabilities: z.object({
      search: z.boolean(),
      sort: z.boolean(),
      paginate: z.boolean(),
      filter: z.boolean(),
    }),
  }),
});

function compile(text: string) {
  const read = parseSpec(text);
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(mockupNameSchema.parse("demo"), read.spec);
}

describe("[unit] mockup tables: filters", () => {
  it("compiles a table with tabs and quick filters with no issue, its source declaring that it filters, sorts, searches and pages (fails when the source declares less than the frame answers)", () => {
    const compiled = compile(SPEC);

    expect(compiled.issues).to.deep.equal([]);
    expect(
      capabilitiesSchema.parse(compiled.pages[0].tree[0].options).source
        .capabilities,
    ).to.deep.equal({ search: true, sort: true, paginate: true, filter: true });
  });
});
