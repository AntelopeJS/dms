import { describe, expect, it } from "vitest";
import {
  MOCKUP_FIELD_TYPES,
  type MockupEntityState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import {
  entitiesSource,
  entitiesSpec,
} from "../layers/dms-ui/app/entries/utils/mockupSchema";
import { CUSTOMERS, ORDERS } from "./helpers/mockup-entities";

/** One field of every type the spec knows, a ref to `customers` among them. */
const SAMPLES: MockupEntityState = {
  name: "samples",
  fields: [
    { name: "id", type: "string" },
    { name: "label", type: "string" },
    { name: "contact", type: "email" },
    { name: "website", type: "url" },
    { name: "weight", type: "number" },
    { name: "price", type: "price" },
    { name: "active", type: "boolean" },
    { name: "madeAt", type: "date" },
    { name: "size", type: "enum", values: ["s", "m", "l"] },
    { name: "ownerId", type: "ref", to: "customers" },
  ],
  rows: [],
  pages: [],
};

const STRING = { kind: "string" };
const NUMBER = { kind: "number" };

function tableOf(entities: MockupEntityState[], name: string) {
  return entitiesSource(entities).schema.tables.find(
    (table) => table.name === name,
  );
}

describe("the explorer's source for the spec's entities", () => {
  it("describes each field type as the explorer reads it: refinements for email, url and price, a union of literals for an enum, the key's string for a ref (fails when a type is drawn as another)", () => {
    expect(tableOf([CUSTOMERS, SAMPLES], "samples")?.fields).toEqual({
      id: STRING,
      label: STRING,
      contact: { kind: "refinement", base: STRING, name: "email" },
      website: { kind: "refinement", base: STRING, name: "url" },
      weight: NUMBER,
      price: { kind: "refinement", base: NUMBER, name: "price" },
      active: { kind: "boolean" },
      madeAt: { kind: "date" },
      size: {
        kind: "union",
        members: [
          { kind: "literal", value: "s" },
          { kind: "literal", value: "m" },
          { kind: "literal", value: "l" },
        ],
      },
      ownerId: STRING,
    });
  });

  it("is checked against every type the spec knows (fails when a type is added with no field here)", () => {
    expect(new Set(SAMPLES.fields.map((field) => field.type))).toEqual(
      new Set(MOCKUP_FIELD_TYPES),
    );
  });

  it("makes one table per entity in the spec's order, each indexed on its id, in the one `mockup` schema with its counts (fails when a table is dropped or reordered, or the id is not indexed)", () => {
    const { kind, schema } = entitiesSource([CUSTOMERS, ORDERS]);

    expect(kind).toBe("static");
    expect(schema.id).toBe("mockup");
    expect(schema.tables.map((table) => table.name)).toEqual([
      "customers",
      "orders",
    ]);
    expect(schema.tables.map((table) => table.indexes)).toEqual([
      { id: { fields: ["id"] } },
      { id: { fields: ["id"] } },
    ]);
    expect(schema.stats).toEqual({
      tableCount: 2,
      elementCount: 5,
      instanceCount: 0,
    });
    expect(schema.instances).toEqual([]);
  });

  it("declares a relation for a ref, to the id of the entity it points to in the same schema, and none for another field (fails when the relation points to another table or schema, is many, or a plain field gets one)", () => {
    const { schema } = entitiesSource([CUSTOMERS, ORDERS]);

    expect(schema.tables.map((table) => table.relations)).toEqual([
      [],
      [
        {
          fromField: "customerId",
          toSchema: "mockup",
          toTable: "customers",
          toField: "id",
          many: false,
        },
      ],
    ]);
  });

  it("keeps a ref to an entity the spec does not have as a plain key with no relation (fails when the diagram gets an edge to a table that is not drawn)", () => {
    const table = tableOf([SAMPLES], "samples");

    expect(table?.fields.ownerId).toEqual(STRING);
    expect(table?.relations).toEqual([]);
  });

  it("badges a tenant-scoped entity's table, and no other, with no column modifier (fails when the badge is on every table, on none, or the mark is still put on the id column)", () => {
    const { schema } = entitiesSource([CUSTOMERS, ORDERS]);

    expect(schema.tables[1].badges).toEqual(["Tenant-scoped"]);
    expect(schema.tables[1]).not.toHaveProperty("modifiers");
    expect(schema.tables[0]).not.toHaveProperty("badges");
  });

  it("hands each entity's rows over keyed by its name (fails when rows are keyed by position or crossed between entities)", () => {
    const { rows } = entitiesSource([CUSTOMERS, ORDERS]);

    expect(Object.keys(rows)).toEqual(["customers", "orders"]);
    expect(rows.customers.map((row) => row.name)).toEqual([
      "Durand SA",
      "Martin & Co",
    ]);
    expect(rows.orders.map((row) => row.id)).toEqual([1042, 1047, 2003]);
  });
});

describe("the entities as the spec writes them", () => {
  it("keys each entity and each field by its name and keeps only what the spec's fields carry (fails when `to` or `values` leaks onto another type, or tenantScoped shows on an entity that is not)", () => {
    expect(
      JSON.parse(JSON.stringify(entitiesSpec([CUSTOMERS, ORDERS]))),
    ).toEqual({
      customers: {
        fields: {
          id: { type: "string" },
          name: { type: "string" },
          email: { type: "email" },
        },
      },
      orders: {
        tenantScoped: true,
        fields: {
          id: { type: "number" },
          customerId: { type: "ref", to: "customers" },
          total: { type: "price" },
          status: {
            type: "enum",
            values: ["pending", "in_transit", "delivered"],
          },
          placedAt: { type: "date" },
        },
      },
    });
  });
});
