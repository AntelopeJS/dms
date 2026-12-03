import type {
  RelationDescription,
  RelationSummary,
} from "@antelopejs/interface-database-catalog";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { setCatalogConnectionsForTests } from "../../../implementations/dms-builder/engine/catalog-connection";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const NOT_THERE = { validateStatus: () => true };
const WRITES = { insert: false, update: false, delete: false };

/** A relation of `count` plain columns after its `id` key. */
function relation(name: string, count = 0): RelationDescription {
  return {
    schema: "public",
    name,
    kind: "table",
    estimatedRows: null,
    estimate: null,
    key: { columns: ["id"], source: "primary" },
    writes: WRITES,
    comment: null,
    columns: ["id", ...Array.from({ length: count }, (_, i) => `c${i}`)].map(
      (column) => ({
        name: column,
        native: "text",
        nullable: false,
        hasDefault: false,
        generated: false,
        identity: null,
        accepts: [],
        comment: null,
      }),
    ),
    indexes: [],
    references: [],
    referencedBy: [],
  };
}

const withReference: RelationDescription = {
  ...relation("orders"),
  columns: [
    ...relation("orders").columns,
    { ...relation("x").columns[0], name: "customer_id" },
  ],
  references: [
    {
      name: "orders_customer",
      from: { relation: "public.orders", columns: ["customer_id"] },
      to: { relation: "public.customers", columns: ["id"] },
    },
  ],
};

/** A fake catalog over `relations` that records the batches `DescribeRelations` was asked for. */
function fakeCatalog(relations: RelationDescription[]) {
  const batches: string[][] = [];
  return {
    batches,
    catalog: {
      ListRelations: async (): Promise<RelationSummary[]> => relations,
      DescribeRelations: async (names: string[]) => {
        batches.push(names);
        return relations.filter(({ schema, name }) =>
          names.includes(`${schema}.${name}`),
        );
      },
    },
  };
}

const specWith = (data?: { connection: string }) =>
  JSON.stringify({ version: 1, ...(data && { data }), pages: [] });

describe("[unit] mockup database route: the schema of a mockup's connection", () => {
  const served = serveMockupRoutes(specWith({ connection: "erp" }));
  let owner: AxiosInstance;
  const url = `${MOCKUP_API}/desk/database`;

  before(() => {
    ({ owner } = served());
  });
  afterEach(() => {
    setCatalogConnectionsForTests();
  });

  it("answers the introspected tables of the spec's data.connection, mapped as the explorer reads them (fails when the connection is read from another id or the answer is the raw catalog)", async () => {
    const { catalog } = fakeCatalog([withReference, relation("customers", 1)]);
    setCatalogConnectionsForTests({ erp: catalog });

    const response = await owner.get(url);

    expect(response.status).to.equal(200);
    expect(response.data).to.deep.equal({
      tables: [
        {
          name: "public.customers",
          badges: [],
          columns: [
            { name: "id", type: "text", role: "key" },
            { name: "c0", type: "text", role: "plain" },
          ],
        },
        {
          name: "public.orders",
          badges: [],
          columns: [
            { name: "id", type: "text", role: "key" },
            {
              name: "customer_id",
              type: "text",
              role: "relation",
              to: "public.customers",
            },
          ],
        },
      ],
    });
  });

  it("describes the relations in batches of 20 (fails when one call asks for every relation, or a relation past the first batch is dropped)", async () => {
    const many = Array.from({ length: 45 }, (_, i) =>
      relation(`t${String(i).padStart(2, "0")}`),
    );
    const { catalog, batches } = fakeCatalog(many);
    setCatalogConnectionsForTests({ erp: catalog });

    const response = await owner.get(url);

    expect(batches.map((batch) => batch.length)).to.deep.equal([20, 20, 5]);
    expect(response.data.tables).to.have.length(45);
  });

  it("answers 404 for a connection the catalog does not know (fails when an unknown id answers 200 with no tables)", async () => {
    setCatalogConnectionsForTests({ other: fakeCatalog([]).catalog });

    const response = await owner.get(url, NOT_THERE);

    expect(response.status).to.equal(404);
    expect(response.data.message).to.equal(
      "$dms.refusals.mockup.connection_not_found",
    );
  });

  it("answers 404 for a mockup that does not exist (fails when it answers the connection's schema or the connection refusal)", async () => {
    setCatalogConnectionsForTests({ erp: fakeCatalog([]).catalog });

    const response = await owner.get(
      `${MOCKUP_API}/nowhere/database`,
      NOT_THERE,
    );

    expect(response.status).to.equal(404);
    expect(response.data.message).to.equal("$dms.refusals.mockup.not_found");
  });
});

describe("[unit] mockup database route: a spec with no connection", () => {
  const served = serveMockupRoutes(specWith());
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("answers the connection refusal when the spec has no data.connection (fails when it answers 200 with no tables, or the mockup refusal)", async () => {
    setCatalogConnectionsForTests({ erp: fakeCatalog([]).catalog });

    const response = await owner.get(`${MOCKUP_API}/desk/database`, NOT_THERE);
    setCatalogConnectionsForTests();

    expect(response.status).to.equal(404);
    expect(response.data.message).to.equal(
      "$dms.refusals.mockup.connection_not_found",
    );
  });
});
