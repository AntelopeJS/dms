import { expect } from "chai";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";

const DEMO = mockupNameSchema.parse("demo");

const STATUSES = ["pending", "in_transit", "delivered"];

const ENTITIES: JsonObject = {
  customers: {
    fields: {
      name: { type: "string" },
      email: { type: "email" },
    },
  },
  orders: {
    tenantScoped: true,
    fields: {
      customerId: { type: "ref", to: "customers" },
      id: { type: "number" },
      total: { type: "price" },
      status: { type: "enum", values: STATUSES },
    },
  },
  shipments: { tenantScoped: false, fields: {} },
};

const order = (id: number, customerId: string): JsonObject => ({
  id,
  customerId,
  total: 120.5,
  status: "pending",
});

const SPEC: JsonObject = {
  version: 1,
  entities: ENTITIES,
  pages: [
    {
      id: "customers",
      title: "Customers",
      fixtures: {
        people: {
          entity: "customers",
          rows: [
            { id: "c1", name: "Acme", email: "ops@acme.test" },
            { id: "c2", name: "Brightline", email: "hi@brightline.test" },
          ],
        },
        more: {
          entity: "customers",
          rows: [{ id: "c2", name: "Dropped" }, { name: "Has no id" }],
        },
      },
      tree: [],
    },
    {
      id: "orders",
      title: "Orders",
      fixtures: {
        orders: {
          entity: "orders",
          rows: [order(1042, "c1"), order(1043, "c2")],
        },
        notes: [{ id: "n1" }],
      },
      tree: [],
    },
    {
      id: "archive",
      title: "Archive",
      fixtures: {
        closed: {
          entity: "orders",
          rows: [order(1042, "c2"), order(1001, "c1")],
        },
      },
      tree: [],
    },
  ],
};

function compiled(spec: Json): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

function parseIssues(spec: Json) {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues;
}

function withEntities(entities: JsonObject): JsonObject {
  return { version: 1, entities, pages: [] };
}

describe("[unit] mockup entities: the compiled state", () => {
  it("puts id first (declared or implied), keeps the other fields in spec order, and lists the rows of every pointing fixture once per id, with the pages holding them (fails when id stays where it was declared, an implied id is missing, a repeated id row stays, a page repeats or tenantScoped false is kept)", () => {
    const result = compiled(SPEC);

    expect(result.issues).to.deep.equal([]);
    expect(result.entities).to.deep.equal([
      {
        name: "customers",
        fields: [
          { name: "id", type: "string" },
          { name: "name", type: "string" },
          { name: "email", type: "email" },
        ],
        rows: [
          { id: "c1", name: "Acme", email: "ops@acme.test" },
          { id: "c2", name: "Brightline", email: "hi@brightline.test" },
          { name: "Has no id" },
        ],
        pages: ["customers"],
      },
      {
        name: "orders",
        tenantScoped: true,
        fields: [
          { name: "id", type: "number" },
          { name: "tenantId", type: "string" },
          { name: "customerId", type: "ref", to: "customers" },
          { name: "total", type: "price" },
          { name: "status", type: "enum", values: STATUSES },
        ],
        rows: [order(1042, "c1"), order(1043, "c2"), order(1001, "c1")],
        pages: ["orders", "archive"],
      },
      {
        name: "shipments",
        fields: [{ name: "id", type: "string" }],
        rows: [],
        pages: [],
      },
    ]);
  });

  it("joins an entity's own rows ahead of its fixtures' rows, once per id, and leaves its pages to the fixtures (fails when own rows come last, a fixture row repeating an own id stays, or an own row adds a page)", () => {
    const result = compiled({
      version: 1,
      entities: {
        customers: {
          fields: { name: { type: "string" } },
          rows: [
            { id: "c0", name: "Own" },
            { id: "c1", name: "Own wins" },
          ],
        },
      },
      pages: [
        {
          id: "customers",
          title: "Customers",
          fixtures: {
            people: {
              entity: "customers",
              rows: [
                { id: "c1", name: "Dropped" },
                { id: "c2", name: "Fixture" },
              ],
            },
          },
          tree: [],
        },
      ],
    });

    expect(result.entities?.[0].rows).to.deep.equal([
      { id: "c0", name: "Own" },
      { id: "c1", name: "Own wins" },
      { id: "c2", name: "Fixture" },
    ]);
    expect(result.entities?.[0].pages).to.deep.equal(["customers"]);
  });

  it("has no entities for a spec that declares none, and none for an empty block (fails when it answers an empty list)", () => {
    expect(compiled({ version: 1, pages: [] })).to.not.have.property(
      "entities",
    );
    expect(compiled(withEntities({}))).to.not.have.property("entities");
  });

  it("carries data.connection for the explorer to introspect, and nothing for a spec without data (fails when the connection is dropped)", () => {
    expect(
      compiled({ version: 1, data: { connection: "crm" }, pages: [] })
        .connection,
    ).to.equal("crm");
    expect(compiled(SPEC)).to.not.have.property("connection");
  });
});

describe("[unit] mockup entities: reading the spec", () => {
  it("reads a field of each type, and an entity fixture of rows", () => {
    const fields = Object.fromEntries(
      ["string", "number", "price", "boolean", "date", "email", "url"].map(
        (type) => [type, { type }],
      ),
    );

    expect(parseIssues(withEntities({ all: { fields } }))).to.deep.equal([]);
    expect(parseIssues(SPEC)).to.deep.equal([]);
  });

  it("refuses a ref without its target and an enum without its values, each at the field (fails when the field is a loose object)", () => {
    const issues = parseIssues(
      withEntities({
        orders: {
          fields: {
            customerId: { type: "ref" },
            status: { type: "enum" },
            tag: { type: "enum", values: [] },
          },
        },
      }),
    );

    expect(issues.map(({ path }) => path)).to.deep.equal([
      "/entities/orders/fields/customerId/to",
      "/entities/orders/fields/status/values",
      "/entities/orders/fields/tag/values",
    ]);
  });

  it("refuses a field that holds what its type takes none of, an unknown type, and a name or key that is not one", () => {
    const refused = (entity: JsonObject) =>
      parseIssues(withEntities({ orders: entity })).map(({ path }) => path);

    expect(refused({ fields: { total: { type: "price", to: "x" } } })).to.eql([
      "/entities/orders/fields/total",
    ]);
    expect(
      refused({ fields: { name: { type: "string", values: ["a"] } } }),
    ).to.eql(["/entities/orders/fields/name"]);
    expect(
      refused({ fields: { name: { type: "ref", to: "x", values: ["a"] } } }),
    ).to.eql(["/entities/orders/fields/name"]);
    expect(refused({ fields: { name: { type: "text" } } })).to.eql([
      "/entities/orders/fields/name/type",
    ]);
    expect(refused({ fields: { "bad name": { type: "string" } } })).to.eql([
      "/entities/orders/fields/bad name",
    ]);
    expect(refused({ fields: {}, extra: true })).to.eql(["/entities/orders"]);
    expect(refused({})).to.eql(["/entities/orders/fields"]);
    expect(
      parseIssues(withEntities({ "bad name": { fields: {} } })).map(
        ({ path }) => path,
      ),
    ).to.eql(["/entities/bad name"]);
  });

  it("refuses an entity fixture with a key of its own or a row that is not an object, each at the fixture, and keeps a record with an entity field and no rows as plain data (fails when a malformed one is read as plain data, or when any entity key makes an entity fixture)", () => {
    const refused = (fixture: JsonObject) =>
      parseIssues({
        version: 1,
        entities: { orders: { fields: {} } },
        pages: [{ id: "orders", title: "Orders", fixtures: { x: fixture } }],
      }).map(({ path }) => path);

    expect(refused({ id: 1, entity: "invoice", action: "update" })).to.eql([]);
    expect(refused({ entity: "orders", rows: [], extra: 1 })).to.eql([
      "/pages/0/fixtures/x",
    ]);
    expect(refused({ entity: "orders", rows: [{ id: "a" }, 3] })).to.eql([
      "/pages/0/fixtures/x/rows/1",
    ]);
    expect(refused({ rows: [] })).to.eql([]);
  });
});
