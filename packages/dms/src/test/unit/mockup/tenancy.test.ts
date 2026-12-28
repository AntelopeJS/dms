import { expect } from "chai";
import {
  type CompiledSpec,
  compileSpec,
  type JsonObject,
  type MockupIssue,
  mockupNameSchema,
  parseSpec,
  tenantRows,
} from "../../../mockup";
import { agentText } from "../../helpers/mockup";

const DEMO = mockupNameSchema.parse("desk");

const TENANTS: JsonObject[] = [
  { id: "acme", name: "Acme Logistics", plan: "Pro" },
  { id: "nordic", name: "Nordic Freight" },
];

const ORDERS: JsonObject[] = [
  { id: "o1", tenantId: "acme", total: 10 },
  { id: "o2", tenantId: "nordic", total: 20 },
  { id: "o3", tenantId: "acme", total: 30 },
];

interface Rows {
  orders?: JsonObject[];
  plans?: JsonObject[];
}

function specOf(extra: JsonObject = {}, rows: Rows = {}): JsonObject {
  return {
    version: 1,
    fixtures: { tenants: TENANTS },
    entities: {
      orders: { tenantScoped: true, fields: { total: { type: "number" } } },
      plans: { fields: { label: { type: "string" } } },
    },
    pages: [
      {
        id: "orders",
        title: "Orders",
        fixtures: {
          orders: { entity: "orders", rows: rows.orders ?? ORDERS },
          plans: {
            entity: "plans",
            rows: rows.plans ?? [{ id: "p1", label: "Pro" }],
          },
          kpi: { value: 9 },
        },
        tree: [],
      },
    ],
    ...extra,
  };
}

function compiled(spec: JsonObject): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

function refused(spec: JsonObject): MockupIssue[] {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues;
}

describe("[unit] mockup tenant filter", () => {
  it("keeps the rows whose tenantId is the tenant's id, in order (fails when another tenant's row stays, or a row without a tenantId is kept for everyone)", () => {
    const rows = [...ORDERS, { id: "o4", total: 1 }];

    expect(tenantRows(rows, "acme").map((row) => row.id)).to.deep.equal([
      "o1",
      "o3",
    ]);
    expect(tenantRows(rows, "ghost")).to.deep.equal([]);
  });

  it("reads a tenantId the entity declares as a number as the tenant's id, and reports one that names no tenant (fails when every tenant of such an entity gets no row, with no issue)", () => {
    const orders = [
      { id: "o1", tenantId: 1, total: 10 },
      { id: "o2", tenantId: 2, total: 20 },
      { id: "o3", tenantId: 9, total: 30 },
    ];
    const numbered = compiled({
      ...specOf({}, { orders }),
      fixtures: {
        tenants: [
          { id: "1", name: "Acme" },
          { id: "2", name: "Nordic" },
        ],
      },
      entities: {
        orders: {
          tenantScoped: true,
          fields: { tenantId: { type: "number" }, total: { type: "number" } },
        },
        plans: { fields: { label: { type: "string" } } },
      },
    });

    expect(tenantRows(orders, "1").map(({ id }) => id)).to.deep.equal(["o1"]);
    expect(numbered.issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/fixtures/orders/rows/2/tenantId",
    ]);
  });
});

describe("[unit] mockup tenants in the spec", () => {
  it("sends the tenants in the state and marks which fixtures answer a tenant-scoped entity (fails when the tenants are dropped, or a plain entity's fixture or a plain fixture is marked)", () => {
    const result = compiled(specOf());

    expect(result.issues).to.deep.equal([]);
    expect(result.tenants).to.deep.equal(TENANTS);
    expect([...(result.tenantFixtures.get("orders") ?? [])]).to.deep.equal([
      "orders",
    ]);
  });

  it("sends no tenants for a spec without fixtures.tenants (fails when an empty list stands in for none)", () => {
    const { fixtures: _tenants, ...plain } = specOf();

    expect(compiled(plain).tenants).to.equal(undefined);
  });

  it("refuses fixtures holding anything but tenants, and a tenant with an empty id or an unknown key (fails when fixtures is open-ended)", () => {
    expect(
      refused(specOf({ fixtures: { tenants: TENANTS, other: [] } })).map(
        (issue) => issue.path,
      ),
    ).to.deep.equal(["/fixtures"]);
    expect(
      refused(specOf({ fixtures: { tenants: [{ id: "", name: "X" }] } })).map(
        (issue) => issue.path,
      ),
    ).to.deep.equal(["/fixtures/tenants/0/id"]);
    expect(
      refused(
        specOf({ fixtures: { tenants: [{ id: "a", name: "A", seats: 3 }] } }),
      ).map((issue) => issue.path),
    ).to.deep.equal(["/fixtures/tenants/0"]);
  });

  it("reports a tenant id another tenant has, at the second tenant (fails when the first is flagged or the issue lands on the list)", () => {
    const result = compiled(
      specOf({
        fixtures: {
          tenants: [...TENANTS, { id: "acme", name: "Acme again" }],
        },
      }),
    );

    expect(agentText(result.issues)).to.deep.equal([
      {
        path: "/fixtures/tenants/2/id",
        message: 'another tenant already has the id "acme"',
      },
    ]);
  });

  it("reports a row of a tenant-scoped entity whose tenantId names no tenant, at the row's tenantId (fails when a plain entity's row, a row of a fixture without tenants, or a known tenant is flagged)", () => {
    const stray = specOf(
      {},
      {
        orders: [...ORDERS, { id: "o4", tenantId: "ghost", total: 4 }],
        plans: [{ id: "p1", label: "Pro", tenantId: "ghost" }],
      },
    );

    const issues = compiled(stray).issues;

    expect(issues.map((issue) => issue.path)).to.include(
      "/pages/0/fixtures/orders/rows/3/tenantId",
    );
    expect(
      issues.find((issue) => issue.path.endsWith("/orders/rows/3/tenantId"))
        ?.message,
    ).to.equal('no tenant has the id "ghost": the tenants are acme, nordic');
    expect(
      issues.filter((issue) => issue.path.includes("/plans/")),
    ).to.have.length(1);
    expect(
      issues.filter((issue) => issue.path.endsWith("/orders/rows/3/tenantId")),
    ).to.have.length(1);

    const { fixtures: _tenants, ...noTenants } = stray;
    expect(
      agentText(
        compiled(noTenants).issues.filter((issue) =>
          issue.path.endsWith("/tenantId"),
        ),
      ),
    ).to.deep.equal([
      {
        path: "/pages/0/fixtures/plans/rows/0/tenantId",
        message:
          'the entity "plans" has no field "tenantId": its fields are id, label',
      },
    ]);
  });
});

describe("[unit] mockup tenants in an entity's own rows", () => {
  it("reports an own row of a tenant-scoped entity whose tenantId names no tenant, at the entity's rows, and none for a plain entity's (fails when own rows skip the tenant check, or a plain entity's are flagged)", () => {
    const spec = specOf({
      entities: {
        orders: {
          tenantScoped: true,
          fields: { total: { type: "number" } },
          rows: [
            { id: "o1", tenantId: "acme", total: 1 },
            { id: "o2", tenantId: "ghost", total: 2 },
          ],
        },
        plans: {
          fields: { label: { type: "string" }, tenantId: { type: "string" } },
          rows: [{ id: "p1", tenantId: "ghost" }],
        },
      },
    });

    expect(agentText(compiled(spec).issues)).to.deep.equal([
      {
        path: "/entities/orders/rows/1/tenantId",
        message: 'no tenant has the id "ghost": the tenants are acme, nordic',
      },
    ]);
  });
});

describe("[unit] mockup tenant-scoped entities", () => {
  it("implies a tenantId string field right after id on a tenant-scoped entity, and keeps a declared one where it is (fails when the implied field is missing, doubled, or a row's tenantId is an undeclared field)", () => {
    const implied = compiled(specOf());
    const orders = implied.entities?.find((entity) => entity.name === "orders");
    const plans = implied.entities?.find((entity) => entity.name === "plans");

    expect(orders?.fields.map((field) => field.name)).to.deep.equal([
      "id",
      "tenantId",
      "total",
    ]);
    expect(orders?.fields[1]).to.deep.equal({
      name: "tenantId",
      type: "string",
    });
    expect(plans?.fields.map((field) => field.name)).to.deep.equal([
      "id",
      "label",
    ]);
    expect(
      implied.issues.filter((issue) => issue.path.endsWith("/tenantId")),
    ).to.deep.equal([]);

    const declared = compiled(
      specOf({
        entities: {
          orders: {
            tenantScoped: true,
            fields: {
              total: { type: "number" },
              tenantId: { type: "enum", values: ["acme", "nordic"] },
            },
          },
          plans: { fields: { label: { type: "string" } } },
        },
      }),
    );
    expect(
      declared.entities?.[0].fields.map(
        (field) => `${field.name}:${field.type}`,
      ),
    ).to.deep.equal(["id:string", "total:number", "tenantId:enum"]);
  });
});
