import { expect } from "chai";
import {
  compileSpec,
  type CompiledSpec,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { viewerQueryKeys as keys } from "../../helpers/viewer-query-keys";
import { agentText } from "../../helpers/mockup";

const DEMO = mockupNameSchema.parse("demo");

const ORDERS = [
  { _id: "a", number: "PO-1" },
  { _id: "b", number: "PO-2" },
];

const LINES = [
  { _id: "l1", orderId: "a", ref: "BOLT" },
  { _id: "l2", orderId: "b", ref: "NUT" },
  { _id: "l3", orderId: "b", ref: "WASHER" },
];

function linesTable(options: JsonObject): JsonObject {
  return {
    id: "lines",
    type: "TableView",
    options: {
      caption: "Lines",
      fetchUrl: "fixture:lines",
      columns: {
        orderId: { type: "string", filterable: true },
        ref: { type: "string" },
      },
      ...options,
    },
  };
}

function compile(
  table: JsonObject,
  order: JsonObject = { route: ":id" },
): CompiledSpec {
  const parsed = parseSpec(
    JSON.stringify({
      version: 1,
      pages: [
        {
          id: "orders",
          title: "Orders",
          fixtures: { orders: ORDERS, lines: LINES },
          tree: [],
        },
        {
          id: "order",
          title: "Order",
          parent: "orders",
          menu: false,
          ...order,
          tree: [table],
        },
      ],
    }),
  );
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return compileSpec(DEMO, parsed.spec);
}

const TABLE_OPTIONS = "/pages/1/tree/0/options";

describe("[unit] mockup tables: route and query parameter filters", () => {
  it("hands a table on a page with a route its routeParamFilters, so the preview filters its rows by the open row (fails when the option is refused or dropped)", () => {
    const compiled = compile(
      linesTable({ routeParamFilters: { id: { field: "orderId" } } }),
    );

    expect(compiled.issues).to.deep.equal([]);
    expect(compiled.pages[1].tree[0].options?.routeParamFilters).to.deep.equal({
      id: { field: "orderId" },
    });
  });

  it("refuses routeParamFilters on a page without a route, and a parameter its route does not name (fails when either compiles a filter that never applies)", () => {
    const withoutRoute = compile(
      linesTable({ routeParamFilters: { id: { field: "orderId" } } }),
      {},
    );
    const otherParam = compile(
      linesTable({ routeParamFilters: { orderId: { field: "orderId" } } }),
    );

    expect(agentText(withoutRoute.issues)).to.deep.equal([
      {
        path: `${TABLE_OPTIONS}/routeParamFilters/id`,
        message:
          'the page has no route, so it has no parameter "id": give it a parent and "route": ":id"',
      },
    ]);
    expect(agentText(otherParam.issues)).to.deep.equal([
      {
        path: `${TABLE_OPTIONS}/routeParamFilters/orderId`,
        message:
          'the page\'s route has no parameter "orderId": its parameter is "id"',
      },
    ]);
  });

  it("points at a parameter whose name holds a slash or a tilde (fails when the pointer is not escaped, so it names no option)", () => {
    const compiled = compile(
      linesTable({ routeParamFilters: { "a/b~c": { field: "orderId" } } }),
    );

    expect(compiled.issues.map(({ path }) => path)).to.deep.equal([
      `${TABLE_OPTIONS}/routeParamFilters/a~1b~0c`,
    ]);
  });

  it("hands a table on a page converted from a live page, with no route of its own, any routeParamFilters parameter (fails when a converted page refuses the filters its live table holds)", () => {
    const compiled = compile(
      linesTable({ routeParamFilters: { status: { field: "orderId" } } }),
      { livePage: { ref: "/order", version: "0123456789abcdef" } },
    );

    expect(compiled.issues).to.deep.equal([]);
    expect(compiled.pages[1].tree[0].options?.routeParamFilters).to.deep.equal({
      status: { field: "orderId" },
    });
  });

  it("refuses routeParamFilters on a table whose capabilities turn filter off (fails when the rows route is never asked to filter)", () => {
    const compiled = compile(
      linesTable({
        routeParamFilters: { id: { field: "orderId" } },
        capabilities: { search: true, sort: true, paginate: true },
      }),
    );

    expect(agentText(compiled.issues)).to.deep.equal([
      {
        path: `${TABLE_OPTIONS}/routeParamFilters`,
        message:
          "routeParamFilters needs capabilities.filter: the rows route applies the filters",
      },
    ]);
  });

  it("refuses a queryParamFilters parameter the viewer reads itself (fails when the filter is accepted and never sees its value)", () => {
    const compiled = compile(
      linesTable({ queryParamFilters: { page: { field: "orderId" } } }),
    );

    expect(agentText(compiled.issues)).to.deep.equal([
      {
        path: `${TABLE_OPTIONS}/queryParamFilters/page`,
        message:
          'the viewer reads "?page=" itself, so no filter sees it: name the parameter otherwise, or filter by the open row with routeParamFilters',
      },
    ]);
  });

  it("refuses exactly the query keys the viewer strips (fails when the backend and mockupLinks.ts keep different lists)", () => {
    const refused = [...keys.viewerOwned, ...keys.pageOwned].filter(
      (key) =>
        compile(
          linesTable({ queryParamFilters: { [key]: { field: "orderId" } } }),
        ).issues.length > 0,
    );

    expect(refused).to.deep.equal(keys.viewerOwned);
  });

  it("refuses queryParamFilters on a table whose capabilities turn filter off (fails when only routeParamFilters is checked)", () => {
    const compiled = compile(
      linesTable({
        queryParamFilters: { q: { field: "ref" } },
        capabilities: { search: true, sort: true, paginate: true },
      }),
    );

    expect(compiled.issues.map((issue) => issue.path)).to.deep.equal([
      `${TABLE_OPTIONS}/queryParamFilters`,
    ]);
  });

  it("points a fixture key carrying a query at the parameter filters (fails when it only says the fixture is missing)", () => {
    const compiled = compile(
      linesTable({ fetchUrl: "fixture:lines?orderId={{params.id}}" }),
    );

    expect(agentText(compiled.issues)).to.deep.equal([
      {
        path: `${TABLE_OPTIONS}/fetchUrl`,
        message:
          'a fixture key takes no query: read "fixture:lines" and filter its rows with routeParamFilters or queryParamFilters',
      },
    ]);
  });
});
