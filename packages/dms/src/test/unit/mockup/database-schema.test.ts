import type {
  ColumnDescription,
  Reference,
  RelationDescription,
} from "@antelopejs/interface-database-catalog";
import { expect } from "chai";
import { catalogSchema } from "../../../mockup/database-schema";

const WRITES = { insert: false, update: false, delete: false };

function column(name: string, native: string): ColumnDescription {
  return {
    name,
    native,
    nullable: false,
    hasDefault: false,
    generated: false,
    identity: null,
    accepts: [],
    comment: null,
  };
}

function reference(
  from: string,
  fromColumns: string[],
  to: string,
  toColumns: string[],
): Reference {
  return {
    name: `${from}_fk`,
    from: { relation: from, columns: fromColumns },
    to: { relation: to, columns: toColumns },
  };
}

function relation(
  schema: string,
  name: string,
  columns: ColumnDescription[],
  key: string[] | null,
  references: Reference[] = [],
): RelationDescription {
  return {
    schema,
    name,
    kind: "table",
    estimatedRows: null,
    estimate: null,
    key: key && { columns: key, source: "primary" },
    writes: WRITES,
    comment: null,
    columns,
    indexes: [],
    references,
    referencedBy: [],
  };
}

const CUSTOMERS = relation(
  "public",
  "customers",
  [column("id", "integer"), column("name", "text")],
  ["id"],
);
const ORDERS = relation(
  "public",
  "orders",
  [
    column("id", "integer"),
    column("customer_id", "integer"),
    column("total", "numeric(10,2)"),
  ],
  ["id"],
  [reference("public.orders", ["customer_id"], "public.customers", ["id"])],
);

describe("[unit] catalogSchema: a database's relations as the explorer draws them", () => {
  it("names a table by its schema and name and gives each column its native type, in the catalog's order (fails when the name drops the schema or the columns are sorted)", () => {
    const [orders] = catalogSchema([ORDERS]);

    expect(orders.name).to.equal("public.orders");
    expect(orders.badges).to.deep.equal([]);
    expect(orders.columns.map(({ name, type }) => [name, type])).to.deep.equal([
      ["id", "integer"],
      ["customer_id", "integer"],
      ["total", "numeric(10,2)"],
    ]);
  });

  it("marks a key column, a single-column foreign key with the table it points at, and any other column plain (fails when a key column reads as plain, a relation has no `to`, or a plain column carries one)", () => {
    const [orders] = catalogSchema([ORDERS]);

    expect(orders.columns.map(({ role }) => role)).to.deep.equal([
      "key",
      "relation",
      "plain",
    ]);
    expect(orders.columns[1].to).to.equal("public.customers");
    expect(orders.columns[0]).to.not.have.property("to");
    expect(orders.columns[2]).to.not.have.property("to");
  });

  it("marks a column that is both key and foreign key as key and keeps its target (fails when the relation role wins over the key, or the key loses the arrow of a join table)", () => {
    const link = relation(
      "public",
      "link",
      [column("customer_id", "integer")],
      ["customer_id"],
      [reference("public.link", ["customer_id"], "public.customers", ["id"])],
    );

    expect(catalogSchema([link])[0].columns[0]).to.deep.equal({
      name: "customer_id",
      type: "integer",
      role: "key",
      to: "public.customers",
    });
  });

  it("leaves the columns of a composite foreign key plain (fails when each column of the reference becomes a relation)", () => {
    const line = relation(
      "public",
      "lines",
      [column("order_id", "integer"), column("order_no", "integer")],
      null,
      [
        reference("public.lines", ["order_id", "order_no"], "public.orders", [
          "id",
          "no",
        ]),
      ],
    );

    expect(
      catalogSchema([line])[0].columns.map(({ role }) => role),
    ).to.deep.equal(["plain", "plain"]);
  });

  it("sorts the tables by name, across schemas (fails when the catalog's order is kept or only the table name sorts)", () => {
    const audit = relation("audit", "zeta", [], null);

    expect(
      catalogSchema([ORDERS, audit, CUSTOMERS]).map(({ name }) => name),
    ).to.deep.equal(["audit.zeta", "public.customers", "public.orders"]);
  });
});
