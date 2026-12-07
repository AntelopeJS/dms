import { expect } from "chai";
import {
  compileSpec,
  type Json,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { agentText } from "../../helpers/mockup";

const DEMO = mockupNameSchema.parse("demo");

const RETURNS_AT = "/entities/returns";

const ORDERS: JsonObject = { fields: { total: { type: "price" } } };
const RETURNS: JsonObject = { fields: { reason: { type: "string" } } };

const ENTITIES: JsonObject = { orders: ORDERS, returns: RETURNS };

const ORDERS_FIXTURE: JsonObject = {
  entity: "orders",
  rows: [{ id: "o1", total: 5 }],
};

function warningsOf(spec: Json) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec).warnings;
}

function entityWarningsOf(spec: Json) {
  return agentText(
    warningsOf(spec).filter(
      ({ path }) => path.startsWith("/entities/") || path.includes("/tree/"),
    ),
  );
}

function page(
  id: string,
  fixtures: JsonObject,
  tree: JsonObject[] = [],
  extra: JsonObject = {},
): JsonObject {
  return { id, title: id, description: id, fixtures, tree, ...extra };
}

function form(options: JsonObject): JsonObject {
  return { type: "ResourceForm", options };
}

function table(options: JsonObject): JsonObject {
  return { type: "TableView", options };
}

function specOf(entities: JsonObject, ...pages: JsonObject[]): JsonObject {
  return { version: 1, entities, pages };
}

const ORDERS_ONLY: JsonObject = { orders: ORDERS };

describe("[unit] mockup entity warnings: an entity without rows", () => {
  it("warns at the entity that holds no rows and at no other, with a fix naming both ways out (fails when an entity with rows is flagged, or the warning lands on the fixture)", () => {
    const spec = specOf(ENTITIES, page("orders", { orders: ORDERS_FIXTURE }));

    expect(entityWarningsOf(spec)).to.deep.equal([
      {
        path: RETURNS_AT,
        message:
          'the entity "returns" has no rows: it holds none and no page fixture points at it, so the DB explorer lists it empty',
      },
    ]);
    const [warning] = warningsOf(spec).filter(
      ({ path }) => path === RETURNS_AT,
    );
    expect(warning.fix).to.equal(
      'give it rows, { "op": "add", "path": "/entities/returns/rows", "value": [{ "id": "<id>" }] }, or point a page fixture { "entity": "returns", "rows": [...] } at it',
    );
    expect(warning.title).to.equal('Entity "returns" has no rows');
  });

  it("is cleared by the entity's own rows (fails when only fixture rows count)", () => {
    const spec = specOf({
      returns: { ...RETURNS, rows: [{ id: "r1" }] },
    });

    expect(entityWarningsOf(spec)).to.deep.equal([]);
  });

  it("is cleared by the rows of a page fixture pointing at the entity (fails when only the entity's own rows count)", () => {
    const spec = specOf(
      ENTITIES,
      page("returns", { all: { entity: "returns", rows: [{ id: "r1" }] } }),
      page("orders", { orders: ORDERS_FIXTURE }),
    );

    expect(entityWarningsOf(spec)).to.deep.equal([]);
  });

  it("stays when the only rows lists are empty arrays (fails when a fixture or `rows: []` counts as rows)", () => {
    const spec = specOf(
      { returns: { ...RETURNS, rows: [] } },
      page("returns", { all: { entity: "returns", rows: [] } }),
    );

    expect(entityWarningsOf(spec).map(({ path }) => path)).to.deep.equal([
      RETURNS_AT,
    ]);
  });

  it("warns nothing for a spec with no entities (fails when a spec without a data model is warned about)", () => {
    expect(
      entityWarningsOf({ version: 1, pages: [page("a", {})] }),
    ).to.deep.equal([]);
  });
});

describe("[unit] mockup entity warnings: a block that writes rows to no entity", () => {
  const FORM_AT = "/pages/0/tree/0";

  function unbound(spec: Json) {
    return entityWarningsOf(spec).filter(({ path }) => path.includes("/tree/"));
  }

  it("warns on a ResourceForm in edit mode over a plain-array fixture, at the node, naming the mode (fails when a plain fixture counts as an entity, or the warning lands on the option)", () => {
    const spec = specOf(
      ORDERS_ONLY,
      page("orders", { orders: ORDERS_FIXTURE, notes: [{ id: "n1" }] }, [
        form({ mode: "edit", fetchUrl: "fixture:notes" }),
      ]),
    );

    expect(unbound(spec)).to.deep.equal([
      {
        path: FORM_AT,
        message:
          'this ResourceForm writes rows (mode "edit") to no entity: its fetchUrl names no fixture of one',
      },
    ]);
    const [warning] = warningsOf(spec).filter(({ path }) => path === FORM_AT);
    expect(warning.fix).to.equal(
      'point its fetchUrl at a page fixture { "entity": "<name>", "rows": [...] }, { "op": "replace", "path": "/pages/0/tree/0/options/fetchUrl", "value": "fixture:<key>" }',
    );
    expect(warning.block).to.equal(undefined);
  });

  it("compiles a ResourceForm in new or edit mode over its own page's entity fixture with no warning (fails when the form's record check rejects the entity fixture's rows)", () => {
    for (const mode of ["new", "edit"]) {
      for (const rows of [[], [{ id: "o1", total: 5 }]]) {
        const spec = specOf(
          ORDERS_ONLY,
          page("orders", { orders: { entity: "orders", rows } }, [
            form({ mode, fetchUrl: "fixture:orders" }),
          ]),
        );
        expect(
          agentText(
            warningsOf(spec).filter(
              ({ path }) => !path.startsWith("/entities/"),
            ),
          ),
        ).to.deep.equal([]);
      }
    }
  });

  it("still rejects a first row that is no record, read by a form from a rows fixture (fails when the form's row is not checked)", () => {
    const spec = specOf(
      ORDERS_ONLY,
      page("orders", { orders: ORDERS_FIXTURE, notes: ["n1"] }, [
        form({ fetchUrl: "fixture:notes" }),
      ]),
    );
    const messages = warningsOf(spec)
      .filter(({ path }) => path === "/pages/0/fixtures/notes")
      .map(({ message }) => message);
    expect(messages).to.have.length(1);
    expect(messages[0]).to.contain(
      'read by ResourceForm at /pages/0/tree/0: must be a record object, got "n1"',
    );
  });

  it("adds, rather than replaces, the fetchUrl a form lacks (fails when the fix always says replace)", () => {
    const spec = specOf(
      ORDERS_ONLY,
      page("orders", { orders: ORDERS_FIXTURE }, [form({ mode: "edit" })]),
    );

    const [warning] = warningsOf(spec).filter(({ path }) => path === FORM_AT);
    expect(warning.fix).to.contain('"op": "add"');
  });

  it("does not warn on a form over an entity fixture of its own page (fails when an entity fixture is not recognised)", () => {
    const spec = specOf(
      ORDERS_ONLY,
      page("orders", { orders: ORDERS_FIXTURE }, [
        form({ mode: "edit", fetchUrl: "fixture:orders" }),
      ]),
    );

    expect(unbound(spec)).to.deep.equal([]);
  });

  it("does not warn on a form over an entity fixture of an ancestor page, and does when the page shadows the key with a plain one (fails when ancestors are not walked, or the nearest holder is not the one read)", () => {
    const child = (fixtures: JsonObject) =>
      page(
        "detail",
        fixtures,
        [form({ mode: "edit", fetchUrl: "fixture:orders" })],
        { parent: "orders" },
      );
    const parent = page("orders", { orders: ORDERS_FIXTURE });

    expect(unbound(specOf(ORDERS_ONLY, parent, child({})))).to.deep.equal([]);
    expect(
      unbound(
        specOf(ORDERS_ONLY, parent, child({ orders: [{ id: "o1" }] })),
      ).map(({ path }) => path),
    ).to.deep.equal(["/pages/1/tree/0"]);
  });
});

describe("[unit] mockup entity warnings: the page a table opens, tables and exemptions", () => {
  function unbound(spec: Json) {
    return entityWarningsOf(spec).filter(({ path }) => path.includes("/tree/"));
  }

  it("does not warn on a form in new mode with no fetchUrl on the page a table over an entity opens through its formContainer (fails when the form's table is not followed)", () => {
    const spec = specOf(
      ORDERS_ONLY,
      page("orders", { orders: ORDERS_FIXTURE }, [
        table({
          fetchUrl: "fixture:orders",
          formContainer: {
            type: "page",
            pages: { new: { urlSlug: "page:orders-new" } },
          },
        }),
      ]),
      page("orders-new", {}, [form({ mode: "new" })], { parent: "orders" }),
    );

    expect(unbound(spec)).to.deep.equal([]);
  });

  it("warns on a form in new mode on a page no table opens, and on one whose table reads a plain fixture (fails when any form without a fetchUrl is let through)", () => {
    const tableOver = (fetchUrl: string) =>
      table({
        fetchUrl,
        formContainer: {
          type: "page",
          pages: { new: { urlSlug: "page:orders-new" } },
        },
      });
    const newPage = page("orders-new", {}, [form({ mode: "new" })], {
      parent: "orders",
    });

    expect(
      unbound(
        specOf(
          ORDERS_ONLY,
          page("orders", { orders: ORDERS_FIXTURE }),
          newPage,
        ),
      ).map(({ path }) => path),
    ).to.deep.equal(["/pages/1/tree/0"]);
    expect(
      unbound(
        specOf(
          ORDERS_ONLY,
          page("orders", { orders: ORDERS_FIXTURE, plain: [{ id: 1 }] }, [
            tableOver("fixture:plain"),
          ]),
          newPage,
        ),
      ).map(({ path }) => path),
    ).to.deep.equal(["/pages/1/tree/0"]);
  });

  it("never warns on a form in view mode, or one with no mode (fails when a read-only form counts as writing)", () => {
    const spec = specOf(
      ORDERS_ONLY,
      page("orders", { orders: ORDERS_FIXTURE, notes: [{ id: "n1" }] }, [
        form({ mode: "view", fetchUrl: "fixture:notes" }),
        form({ fetchUrl: "fixture:notes" }),
      ]),
    );

    expect(unbound(spec)).to.deep.equal([]);
  });

  it("warns on a TableView with rowActions.add over a plain fixture, naming the action, and not on one that only lists rows (fails when a table's writing options are ignored, or a reading table is flagged)", () => {
    const spec = specOf(
      ORDERS_ONLY,
      page("orders", { orders: ORDERS_FIXTURE, plain: [{ id: 1 }] }, [
        table({ fetchUrl: "fixture:plain", rowActions: { add: true } }),
        table({ fetchUrl: "fixture:plain", rowActions: { details: true } }),
        table({ fetchUrl: "fixture:orders", rowActions: { add: true } }),
      ]),
    );

    expect(unbound(spec)).to.deep.equal([
      {
        path: "/pages/0/tree/0",
        message:
          "this TableView writes rows (rowActions.add) to no entity: its fetchUrl names no fixture of one",
      },
    ]);
  });

  it("does not also warn about a writer whose fixture names an unknown entity, which is already an issue (fails when the unknown entity is warned about twice)", () => {
    const spec = specOf(
      ORDERS_ONLY,
      page(
        "orders",
        { orders: ORDERS_FIXTURE, ghost: { entity: "ghost", rows: [] } },
        [form({ mode: "edit", fetchUrl: "fixture:ghost" })],
      ),
    );

    expect(unbound(spec)).to.deep.equal([]);
  });

  it("warns on no form when the spec declares no entity (fails when a spec without a data model is warned about)", () => {
    const spec = specOf(
      {},
      page("orders", { notes: [{ id: "n1" }] }, [
        form({ mode: "edit", fetchUrl: "fixture:notes" }),
      ]),
    );

    expect(unbound(spec)).to.deep.equal([]);
  });
});
