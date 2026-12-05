import { describe, expect, it } from "vitest";
import {
  MOCKUP_FIELD_TYPES,
  type MockupEntityState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import {
  columnIcon,
  entitiesRows,
  entitiesSpec,
  entitiesTables,
  parseExplorerTables,
} from "../layers/dms-ui/app/entries/utils/mockupSchema";
import type { JsonValue } from "../layers/dms-core/app/types/json";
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

function tableOf(entities: MockupEntityState[], name: string) {
  return entitiesTables(entities).find((table) => table.name === name);
}

describe("the tables of the spec's entities", () => {
  it("labels each field type as the explorer draws it: the type's own name, an enum's quoted values joined by pipes, a ref the table it points at (fails when a type is drawn as another, or an enum shows its count)", () => {
    expect(
      tableOf([CUSTOMERS, SAMPLES], "samples")?.columns.map(
        ({ name, type }) => [name, type],
      ),
    ).toEqual([
      ["id", "string"],
      ["label", "string"],
      ["contact", "email"],
      ["website", "url"],
      ["weight", "number"],
      ["price", "price"],
      ["active", "boolean"],
      ["madeAt", "date"],
      ["size", '"s" | "m" | "l"'],
      ["ownerId", "customers"],
    ]);
  });

  it("is checked against every type the spec knows (fails when a type is added with no field here)", () => {
    expect(new Set(SAMPLES.fields.map((field) => field.type))).toEqual(
      new Set(MOCKUP_FIELD_TYPES),
    );
  });

  it("makes one table per entity in the spec's order (fails when a table is dropped or reordered)", () => {
    expect(
      entitiesTables([CUSTOMERS, ORDERS]).map((table) => table.name),
    ).toEqual(["customers", "orders"]);
  });

  it("makes `id` the key, even when it is a number, and a ref to another entity a relation to it, no other field either (fails when the key is the first column instead of `id`, a ref to an entity has no `to`, or a plain field gets a role)", () => {
    expect(
      entitiesTables([CUSTOMERS, ORDERS]).map((table) =>
        table.columns.map(({ name, role, to }) => [name, role, to]),
      ),
    ).toEqual([
      [
        ["id", "key", undefined],
        ["name", "plain", undefined],
        ["email", "plain", undefined],
      ],
      [
        ["id", "key", undefined],
        ["customerId", "relation", "customers"],
        ["total", "plain", undefined],
        ["status", "plain", undefined],
        ["placedAt", "plain", undefined],
      ],
    ]);
  });

  it("keeps a ref to an entity the spec does not have as a plain column of the key's string type (fails when the diagram gets a relation to a table that is not drawn)", () => {
    const owner = tableOf([SAMPLES], "samples")?.columns.find(
      (column) => column.name === "ownerId",
    );

    expect(owner).toEqual({ name: "ownerId", type: "string", role: "plain" });
  });

  it("badges a tenant-scoped entity's table, and no other (fails when the badge is on every table, or on none)", () => {
    const [customers, orders] = entitiesTables([CUSTOMERS, ORDERS]);

    expect(orders?.badges).toEqual(["Tenant-scoped"]);
    expect(customers?.badges).toEqual([]);
  });

  it("hands each entity's rows over keyed by its name (fails when rows are keyed by position or crossed between entities)", () => {
    const rows = entitiesRows([CUSTOMERS, ORDERS]);

    expect(Object.keys(rows)).toEqual(["customers", "orders"]);
    expect(rows.customers?.map((row) => row.name)).toEqual([
      "Durand SA",
      "Martin & Co",
    ]);
    expect(rows.orders?.map((row) => row.id)).toEqual([1042, 1047, 2003]);
  });
});

describe("the icon of a column", () => {
  it("is the key's for a key, the arrow for a relation and the type's for a plain column, whatever the type of a key or a relation (fails when a key draws its type's icon, a relation loses its arrow, or a type is drawn with another's)", () => {
    const icons = (columns: Parameters<typeof columnIcon>[0][]) =>
      columns.map(columnIcon);

    expect(
      icons([
        { name: "id", type: "number", role: "key" },
        {
          name: "ownerId",
          type: "customers",
          role: "relation",
          to: "customers",
        },
        ...["string", "number", "price", "boolean", "date", "email", "url"].map(
          (type) => ({ name: type, type, role: "plain" as const }),
        ),
        { name: "size", type: '"s" | "m"', role: "plain" },
      ]),
    ).toEqual([
      "i-ph-key",
      "i-ph-arrow-right",
      "i-ph-text-aa",
      "i-ph-hash",
      "i-ph-hash",
      "i-ph-toggle-left",
      "i-ph-calendar",
      "i-ph-at",
      "i-ph-link",
      "i-ph-list-bullets",
    ]);
  });

  it("is a dot for a type it does not know (fails when an unknown type has no icon, or borrows the text one)", () => {
    expect(columnIcon({ name: "geom", type: "geometry", role: "plain" })).toBe(
      "i-ph-dot-outline",
    );
  });
});

describe("the tables of a connected database", () => {
  const ORDERS_TABLE = {
    name: "public.orders",
    badges: ["Tenant-scoped"],
    columns: [
      { name: "id", type: "uuid", role: "key" },
      {
        name: "customer_id",
        type: "public.customers",
        role: "relation",
        to: "public.customers",
      },
      { name: "total", type: "numeric", role: "plain" },
    ],
  };

  it("reads the tables of the answer `{ tables }` as they are (fails when a column's `to`, a badge or a table is dropped)", () => {
    expect(parseExplorerTables({ tables: [ORDERS_TABLE] })).toEqual([
      ORDERS_TABLE,
    ]);
    expect(parseExplorerTables({ tables: [] })).toEqual([]);
  });

  it("refuses an answer that is not that, down to the column of a table: another shape, an unknown role, a type that is not a string, a badge that is not a string or a `to` that is not a string (fails when only the top level is checked, so a bad column reaches the diagram)", () => {
    const withColumn = (column: JsonValue) => ({
      tables: [{ ...ORDERS_TABLE, columns: [column] }],
    });

    for (const answer of [
      undefined,
      null,
      [ORDERS_TABLE],
      { tables: ORDERS_TABLE },
      { tables: [{ ...ORDERS_TABLE, name: 7 }] },
      { tables: [{ ...ORDERS_TABLE, columns: "id" }] },
      { tables: [{ ...ORDERS_TABLE, badges: [1] }] },
      { tables: [{ ...ORDERS_TABLE, badges: undefined }] },
      withColumn({ name: "id", type: "uuid", role: "primary" }),
      withColumn({ name: "id", type: 4, role: "key" }),
      withColumn({ name: "id", type: "uuid", role: "key", to: 3 }),
      withColumn(null),
    ]) {
      expect(parseExplorerTables(answer)).toBeUndefined();
    }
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
