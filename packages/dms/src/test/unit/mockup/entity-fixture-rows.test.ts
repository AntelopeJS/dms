import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  compileSpec,
  type Json,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const DEMO = mockupNameSchema.parse("desk");

const ROWS: JsonObject[] = [
  { id: 1042, customerId: "c1", total: 120.5, status: "pending" },
  { id: 1043, customerId: "c1", total: 80, status: "delivered" },
];

const SPEC: JsonObject = {
  version: 1,
  data: { connection: "crm" },
  entities: {
    customers: { fields: { name: { type: "string" } } },
    orders: {
      fields: {
        id: { type: "number" },
        customerId: { type: "ref", to: "customers" },
        total: { type: "price" },
        status: { type: "enum", values: ["pending", "delivered"] },
      },
    },
  },
  pages: [
    {
      id: "orders",
      title: "Orders",
      fixtures: {
        orders: { entity: "orders", rows: ROWS },
        people: { entity: "customers", rows: [{ id: "c1", name: "Acme" }] },
      },
      tree: [
        {
          type: "TableView",
          options: {
            caption: "Orders",
            fetchUrl: "fixture:orders",
            columns: { total: { name: "Total", type: "number" } },
          },
        },
      ],
    },
    {
      id: "order",
      title: "Order",
      menu: false,
      parent: "orders",
      route: ":id",
      tree: [
        {
          type: "ResourceForm",
          options: {
            fetchUrl: "fixture:orders",
            mode: "view",
            fields: [{ id: "total", name: "Total", type: "number" }],
          },
        },
      ],
    },
  ],
};

const tableSource = z.object({ source: z.object({ fetchUrl: z.string() }) });

function compiled(spec: Json) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

describe("[unit] mockup entity fixtures: what a fixture reads", () => {
  it("answers the rows of an entity fixture as the fixture itself, to a table, to a sub-page's route and to the sample row (fails when a reader gets the { entity, rows } wrapper)", () => {
    const result = compiled(SPEC);
    const [orders, order] = result.pages;

    expect(result.issues).to.deep.equal([]);
    expect(result.fixtures.get("orders")?.orders).to.deep.equal(ROWS);
    expect(tableSource.parse(orders.tree[0].options).source.fetchUrl).to.equal(
      "/api/mockup/desk/pages/orders/fixtures/orders/rows",
    );
    expect(order.route).to.deep.equal({ param: "id", sample: "1042" });
    expect(order.tree[0].options?.fetchUrl).to.equal(
      "/api/mockup/desk/pages/orders/fixtures/orders/record?id={{params.id}}",
    );
  });

  it("leaves a fixture that is not an entity fixture as written", () => {
    const result = compiled({
      version: 1,
      entities: { x: { fields: {} } },
      pages: [
        {
          id: "home",
          title: "Home",
          fixtures: { kpi: { value: 9 }, list: [{ id: "a" }] },
          tree: [],
        },
      ],
    });

    expect(result.fixtures.get("home")).to.deep.equal({
      kpi: { value: 9 },
      list: [{ id: "a" }],
    });
  });
});

const rowsSchema = z.object({
  results: z.array(z.record(z.string(), z.unknown())),
  total: z.number(),
});

describe("[unit] mockup entity fixtures: the routes", () => {
  const served = serveMockupRoutes(JSON.stringify(SPEC));
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("serves the rows at the fixture route, the rows route and the record route (fails when a route answers the wrapper)", async () => {
    const fixture = await owner.get(
      `${BASE}/desk/pages/orders/fixtures/orders`,
    );
    const listed = await owner.get(
      `${BASE}/desk/pages/orders/fixtures/orders/rows?sortKey=total&sortDirection=desc`,
    );
    const record = await owner.get(
      `${BASE}/desk/pages/orders/fixtures/orders/record?id=1043`,
    );

    expect(fixture.data).to.deep.equal(ROWS);
    expect(rowsSchema.parse(listed.data)).to.deep.equal({
      results: ROWS,
      total: 2,
    });
    expect(record.data).to.deep.equal(ROWS[1]);
  });

  it("sends the browser the entities with their rows, and the connection (fails when the state leaves them out)", async () => {
    const state = await owner.get(`${BASE}/desk`);

    expect(state.data).to.have.property("connection", "crm");
    expect(state.data.entities).to.have.length(2);
    expect(state.data.entities[1]).to.include({ name: "orders" });
    expect(state.data.entities[1].rows).to.deep.equal(ROWS);
    expect(state.data.entities[1].pages).to.deep.equal(["orders"]);
  });
});
