import { expect } from "chai";
import {
  compileSpec,
  type Json,
  type JsonObject,
  type MockupIssue,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { agentText } from "../../helpers/mockup";

const DEMO = mockupNameSchema.parse("demo");

const ORDER_FIELDS: JsonObject = {
  customerId: { type: "ref", to: "customers" },
  total: { type: "price" },
};

function page(id: string, fixtures: JsonObject): JsonObject {
  return { id, title: id, fixtures, tree: [] };
}

function rows(entity: string, ...held: JsonObject[]): JsonObject {
  return { entity, rows: held };
}

function specOf(entities: JsonObject, ...pages: JsonObject[]): JsonObject {
  return { version: 1, entities, pages };
}

function issuesOf(spec: Json): MockupIssue[] {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec).issues;
}

const CUSTOMERS: JsonObject = { fields: { name: { type: "string" } } };

const ROW_AT = "/pages/0/fixtures/orders/rows";

describe("[unit] mockup entities: what the checks report of a name", () => {
  it("reports a ref whose target is no entity at its `to`, naming the entities, and the spec still compiles (fails when it is accepted, or refuses the spec)", () => {
    const spec = specOf({
      orders: { fields: { customerId: { type: "ref", to: "clients" } } },
      customers: CUSTOMERS,
    });

    expect(agentText(issuesOf(spec))).to.deep.equal([
      {
        path: "/entities/orders/fields/customerId/to",
        message:
          'no entity is named "clients": the entities are orders, customers',
      },
    ]);
    expect(
      compileSpec(DEMO, parsed(spec)).entities?.map(({ name }) => name),
    ).to.deep.equal(["orders", "customers"]);
  });

  it("reports a fixture whose entity is none, at its `entity`, and says so when the spec has no entities (fails when the fixture is read as plain data)", () => {
    expect(
      agentText(
        issuesOf(
          specOf(
            { orders: { fields: {} } },
            page("orders", { orders: rows("order") }),
          ),
        ),
      ),
    ).to.deep.equal([
      {
        path: "/pages/0/fixtures/orders/entity",
        message: 'no entity is named "order": the entities are orders',
      },
    ]);
    expect(
      agentText(
        issuesOf(specOf({}, page("orders", { orders: rows("orders") }))),
      ),
    ).to.deep.equal([
      {
        path: "/pages/0/fixtures/orders/entity",
        message: 'no entity is named "orders": the spec has no entities',
      },
    ]);
  });

  it("reports a row field its entity does not declare, naming the declared fields, id included (fails when an extra key is let through)", () => {
    const spec = specOf(
      { orders: { fields: ORDER_FIELDS }, customers: CUSTOMERS },
      page("orders", {
        orders: rows("orders", { id: "o1", total: 5 }, { id: "o2", note: "x" }),
      }),
    );

    expect(agentText(issuesOf(spec))).to.deep.equal([
      {
        path: `${ROW_AT}/1/note`,
        message:
          'the entity "orders" has no field "note": its fields are id, customerId, total',
      },
    ]);
  });
});

describe("[unit] mockup entities: a price value", () => {
  it("refuses a price with a fraction of a minor unit and accepts whole minor units (fails when a price takes a decimal amount, or refuses 12050)", () => {
    const spec = specOf(
      { orders: { fields: ORDER_FIELDS }, customers: CUSTOMERS },
      page("orders", {
        orders: rows(
          "orders",
          { id: "o1", total: 12050 },
          { id: "o2", total: 120.5 },
        ),
      }),
    );

    expect(agentText(issuesOf(spec))).to.deep.equal([
      {
        path: `${ROW_AT}/1/total`,
        message:
          "total (price): expected a whole number of minor units (cents), got 120.5",
      },
    ]);
  });
});

describe("[unit] mockup entities: what the checks report of a row value", () => {
  it("reports each value of the wrong type at its row and field, and takes null for any field (fails when a type is not checked, or null is refused)", () => {
    const fields: JsonObject = {
      s: { type: "string" },
      n: { type: "number" },
      p: { type: "price" },
      b: { type: "boolean" },
      d: { type: "date" },
      e: { type: "email" },
      u: { type: "url" },
      k: { type: "enum", values: ["a", "b"] },
      r: { type: "ref", to: "customers" },
    };
    const bad: JsonObject = {
      s: 1,
      n: "1",
      p: "$5",
      b: "true",
      d: "last tuesday",
      e: "acme.test",
      u: "acme.test",
      k: "c",
      r: true,
    };
    const good: JsonObject = {
      s: "text",
      n: 3,
      p: 1250,
      b: false,
      d: "2026-11-13T10:00:00Z",
      e: "ops@acme.test",
      u: "https://acme.test/a?b=1",
      k: "b",
      r: "o1",
    };
    const empty = Object.fromEntries(
      Object.keys(fields).map((key) => [key, null]),
    );
    const spec = specOf(
      { orders: { fields }, customers: CUSTOMERS },
      page("orders", { orders: rows("orders", bad, good, empty) }),
    );

    expect(agentText(issuesOf(spec))).to.deep.equal(
      [
        ["s", "s (string): expected a string, got 1"],
        ["n", 'n (number): expected a finite number, got "1"'],
        [
          "p",
          'p (price): expected a whole number of minor units (cents), got "$5"',
        ],
        ["b", 'b (boolean): expected true or false, got "true"'],
        [
          "d",
          'd (date): expected a date string, as Date.parse reads it, got "last tuesday"',
        ],
        ["e", 'e (email): expected an email address, got "acme.test"'],
        [
          "u",
          'u (url): expected an absolute URL, such as "https://example.com", got "acme.test"',
        ],
        ["k", 'k (enum): expected one of "a", "b", got "c"'],
        ["r", "r (ref): expected a string or number, got true"],
      ].map(([field, message]) => ({ path: `${ROW_AT}/0/${field}`, message })),
    );
  });

  it("checks a ref against the ids of its target's rows in any fixture, ids read as text, and takes any string or number while the target has no rows (fails when an unknown id passes, a row of another page is ignored, or a target without rows refuses)", () => {
    const entities = { orders: { fields: ORDER_FIELDS }, customers: CUSTOMERS };
    const order = (id: string | number, customerId: Json): JsonObject => ({
      id: String(id),
      customerId,
    });
    const known = specOf(
      entities,
      page("orders", {
        orders: rows(
          "orders",
          order(1, "c1"),
          order(2, 7),
          order(3, "c9"),
          order(4, 8),
        ),
      }),
      page("customers", {
        people: rows("customers", { id: "c1" }, { id: "7" }),
      }),
    );
    const unknown = specOf(
      entities,
      page("orders", { orders: rows("orders", order(1, "c9"), order(2, 7)) }),
    );

    expect(agentText(issuesOf(known))).to.deep.equal([
      {
        path: `${ROW_AT}/2/customerId`,
        message: 'customerId (ref): no row of customers has the id "c9"',
      },
      {
        path: `${ROW_AT}/3/customerId`,
        message: "customerId (ref): no row of customers has the id 8",
      },
    ]);
    expect(issuesOf(unknown)).to.deep.equal([]);
  });

  it("checks the implied string id like any declared field (fails when an implied id takes a number)", () => {
    const spec = specOf(
      { orders: { fields: {} } },
      page("orders", { orders: rows("orders", { id: 1042 }) }),
    );

    expect(agentText(issuesOf(spec))).to.deep.equal([
      {
        path: `${ROW_AT}/0/id`,
        message: "id (string): expected a string, got 1042",
      },
    ]);
  });
});

describe("[unit] mockup entities: what the checks report of an entity's own rows", () => {
  const OWN_AT = "/entities/orders/rows";

  it("reports an unknown field and a wrong value of an own row at the entity's rows, as a fixture row's (fails when own rows go unchecked or are reported at a fixture path)", () => {
    const spec = specOf({
      orders: {
        fields: ORDER_FIELDS,
        rows: [
          { id: "o1", total: 5 },
          { id: "o2", total: "free", note: "x" },
        ],
      },
      customers: CUSTOMERS,
    });

    expect(agentText(issuesOf(spec))).to.deep.equal([
      {
        path: `${OWN_AT}/1/total`,
        message:
          'total (price): expected a whole number of minor units (cents), got "free"',
      },
      {
        path: `${OWN_AT}/1/note`,
        message:
          'the entity "orders" has no field "note": its fields are id, customerId, total',
      },
    ]);
  });

  it("checks an own row's ref against the ids of the target's own rows, and accepts an id only an entity's own rows hold (fails when known ids ignore own rows, so a valid ref is refused or a wrong one passes)", () => {
    const entities = (customers: JsonObject[]): JsonObject => ({
      orders: {
        fields: ORDER_FIELDS,
        rows: [
          { id: "o1", customerId: "c1" },
          { id: "o2", customerId: "c9" },
        ],
      },
      customers: { ...CUSTOMERS, rows: customers },
    });

    expect(agentText(issuesOf(specOf(entities([{ id: "c1" }]))))).to.deep.equal(
      [
        {
          path: `${OWN_AT}/1/customerId`,
          message: 'customerId (ref): no row of customers has the id "c9"',
        },
      ],
    );
    expect(
      issuesOf(specOf(entities([{ id: "c1" }, { id: "c9" }]))),
    ).to.deep.equal([]);
  });

  it("reports a fixture's unknown entity at the fixture only, and none for an own row (fails when the unknown-entity issue moves to the own rows)", () => {
    const spec = specOf(
      { orders: { fields: {}, rows: [{ id: "o1" }] } },
      page("p", { ghosts: rows("ghost", { id: "g1" }) }),
    );

    expect(agentText(issuesOf(spec))).to.deep.equal([
      {
        path: "/pages/0/fixtures/ghosts/entity",
        message: 'no entity is named "ghost": the entities are orders',
      },
    ]);
  });
});

function parsed(spec: Json) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return read.spec;
}
