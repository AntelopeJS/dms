import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import type { JsonObject } from "../../../mockup";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const ORDERS: JsonObject[] = [
  { id: "o1", tenantId: "acme", total: 10 },
  { id: "o2", tenantId: "nordic", total: 20 },
  { id: "o3", tenantId: "acme", total: 30 },
  { id: "o4", tenantId: "blue cargo", total: 40 },
];

const PEOPLE: JsonObject[] = [
  { id: "u1", name: "Ada" },
  { id: "u2", name: "Bob" },
];

const SPEC = {
  version: 1,
  fixtures: {
    tenants: [
      { id: "acme", name: "Acme Logistics" },
      { id: "nordic", name: "Nordic Freight" },
      { id: "blue cargo", name: "Blue Cargo" },
    ],
  },
  entities: {
    orders: { tenantScoped: true, fields: { total: { type: "number" } } },
    people: { fields: { name: { type: "string" } } },
  },
  pages: [
    {
      id: "orders",
      title: "Orders",
      fixtures: {
        orders: { entity: "orders", rows: ORDERS },
        people: { entity: "people", rows: PEOPLE },
        plain: [{ id: "x1", tenantId: "nordic" }],
        kpi: { value: 9 },
      },
      tree: [],
    },
  ],
};

const rowListSchema = z.array(z.object({ id: z.string() }).passthrough());

const rowsSchema = z.object({ results: rowListSchema, total: z.number() });

const idsOf = (rows: unknown) => rowListSchema.parse(rows).map((row) => row.id);

const idsOfPage = (page: unknown) => idsOf(rowsSchema.parse(page).results);

const PLAIN = `${BASE}/desk/pages/orders/fixtures`;
const ACME = `${BASE}/desk/tenants/acme/pages/orders/fixtures`;

describe("[unit] mockup tenant fixture routes", () => {
  const served = serveMockupRoutes(JSON.stringify(SPEC));
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("answers every row of a tenant-scoped entity at the plain routes (fails when the plain routes filter, or no tenant is read from the path)", async () => {
    const fixture = await owner.get(`${PLAIN}/orders`);
    const listed = await owner.get(`${PLAIN}/orders/rows`);
    const record = await owner.get(`${PLAIN}/orders/record?id=o2`);

    expect(idsOf(fixture.data)).to.deep.equal(["o1", "o2", "o3", "o4"]);
    expect(idsOfPage(listed.data)).to.deep.equal(["o1", "o2", "o3", "o4"]);
    expect(record.data).to.deep.equal(ORDERS[1]);
  });

  it("answers only the tenant's rows at the fixture, rows and rows/list routes (fails when a route under a tenant answers another tenant's rows, or the total counts them)", async () => {
    const fixture = await owner.get(`${ACME}/orders`);
    const listed = await owner.get(`${ACME}/orders/rows`);
    const board = await owner.get(`${ACME}/orders/rows/list`);

    expect(idsOf(fixture.data)).to.deep.equal(["o1", "o3"]);
    expect(rowsSchema.parse(listed.data).total).to.equal(2);
    expect(idsOfPage(listed.data)).to.deep.equal(["o1", "o3"]);
    expect(idsOfPage(board.data)).to.deep.equal(["o1", "o3"]);
  });

  it("answers the tenant's own record and refuses another tenant's, at record and rows/get (fails when a record leaks across tenants)", async () => {
    const own = await owner.get(`${ACME}/orders/record?id=o3`);
    const details = await owner.get(`${ACME}/orders/rows/get?id=o1`);
    const other = await owner.get(`${ACME}/orders/record?id=o2`, {
      validateStatus: () => true,
    });
    const otherDetails = await owner.get(`${ACME}/orders/rows/get?id=o2`, {
      validateStatus: () => true,
    });

    expect(own.data).to.deep.equal(ORDERS[2]);
    expect(details.data).to.deep.equal(ORDERS[0]);
    expect(other.status).to.equal(404);
    expect(otherDetails.status).to.equal(404);
  });

  it("answers every row of a fixture of a plain entity, a plain array and an object fixture under a tenant (fails when the filter reads tenantId off any rows, or the entity's scope is guessed from the row field)", async () => {
    const people = await owner.get(`${ACME}/people`);
    const plain = await owner.get(`${ACME}/plain`);
    const kpi = await owner.get(`${ACME}/kpi`);
    const rows = await owner.get(`${ACME}/people/rows`);

    expect(people.data).to.deep.equal(PEOPLE);
    expect(plain.data).to.deep.equal([{ id: "x1", tenantId: "nordic" }]);
    expect(kpi.data).to.deep.equal({ value: 9 });
    expect(rowsSchema.parse(rows.data).total).to.equal(2);
  });

  it("answers no row for a tenant the spec does not list, and reads a tenant id the way the URL encodes it (fails when an unknown tenant sees every row, or an encoded id is not decoded)", async () => {
    const ghost = await owner.get(
      `${BASE}/desk/tenants/ghost/pages/orders/fixtures/orders`,
    );
    const spaced = await owner.get(
      `${BASE}/desk/tenants/${encodeURIComponent("blue cargo")}/pages/orders/fixtures/orders`,
    );

    const malformed = await owner.get(
      `${BASE}/desk/tenants/%E0%A4%A/pages/orders/fixtures/orders`,
      { validateStatus: () => true },
    );

    expect(malformed.status).to.equal(404);
    expect(ghost.data).to.deep.equal([]);
    expect(idsOf(spaced.data)).to.deep.equal(["o4"]);
  });

  it("keeps the saves and the archive routes under a tenant, and refuses a fixture, a page or a mockup that is not there (fails when a route stands only at the plain prefix)", async () => {
    const saved = await owner.put(`${ACME}/orders/rows?id=o1`, { total: 99 });
    const archived = await owner.put(`${ACME}/orders/rows/archive`, {});
    const missing = await owner.get(`${ACME}/nothing`, {
      validateStatus: () => true,
    });
    const page = await owner.get(
      `${BASE}/desk/tenants/acme/pages/nowhere/fixtures/orders`,
      { validateStatus: () => true },
    );
    const mockup = await owner.get(
      `${BASE}/other/tenants/acme/pages/orders/fixtures/orders`,
      { validateStatus: () => true },
    );

    expect(saved.data).to.deep.equal({ ...ORDERS[0], total: 99 });
    expect(archived.data).to.deep.equal({});
    expect(missing.status).to.equal(404);
    expect(page.status).to.equal(404);
    expect(mockup.status).to.equal(404);
  });
});
