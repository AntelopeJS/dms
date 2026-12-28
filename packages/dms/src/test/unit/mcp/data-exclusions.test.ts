import { expect } from "chai";
import {
  canStillRead,
  DataRefusal,
  type DataTable,
  describePage,
  type ExcludedFields,
  EXCLUSIONS_UNAVAILABLE,
  findTable,
  type MemberReader,
  readExcludedFields,
  readRows,
  rowsRequest,
  withExclusions,
} from "../../../mcp/data";

const HTTP_SERVICE_UNAVAILABLE = 503;
const PAGE = "/sales";
const LAYOUT_URL = "/dms/pages/sales/layout";

const SALES: DataTable = {
  id: "content",
  location: "/api/sales",
  searchable: true,
  columns: [
    { field: "label", sortable: true, filterModes: ["eq"] },
    { field: "amount", sortable: true, filterModes: ["eq", "gt"] },
  ],
};

const SITE_LAYOUT = {
  siteLayout: {
    pages: {
      sales: { fullSlug: PAGE, layoutUrl: LAYOUT_URL, hasAccess: true },
    },
  },
};

const PAGE_LAYOUT = {
  components: {
    content: {
      componentName: "dms-table-view",
      options: {
        location: "/api/sales",
        columns: [
          { id: "label", accessorKey: "label" },
          { id: "amount", accessorKey: "amount" },
        ],
      },
      children: [],
    },
  },
};

const unreadable = (): DataRefusal =>
  new DataRefusal(HTTP_SERVICE_UNAVAILABLE, EXCLUSIONS_UNAVAILABLE);

/** A reader over one sales page whose workspace exclusions cannot be read. */
const blindReader: MemberReader = {
  excludedFields: () => Promise.reject(unreadable()),
  async get(pathAndQuery, schema) {
    if (pathAndQuery === LAYOUT_URL) return schema.parse(PAGE_LAYOUT);
    if (pathAndQuery.startsWith("/dms/sitelayout")) {
      return schema.parse(SITE_LAYOUT);
    }
    return schema.parse({ results: [{ _id: "1", amount: 7713 }], total: 1 });
  },
};

describe("[unit] data tools fail closed when a workspace's AI exclusions cannot be read", () => {
  it("refuses with exclusions_unavailable rather than answer no exclusion", async () => {
    const failing = () => Promise.reject(new Error("database down"));
    const refusal = await readExcludedFields("tenant", failing).catch(
      (error: unknown) => error,
    );
    expect(refusal).to.be.instanceOf(DataRefusal);
    expect(refusal).to.include({
      status: HTTP_SERVICE_UNAVAILABLE,
      reason: EXCLUSIONS_UNAVAILABLE,
    });
  });

  it("describes no table of a page while they cannot be read", async () => {
    const refusal = await describePage(blindReader, PAGE).catch(
      (error: unknown) => error,
    );
    expect(refusal).to.include({ reason: EXCLUSIONS_UNAVAILABLE });
  });

  it("fails a computation instead of keeping or quietly dropping its datasets", async () => {
    const source = {
      page: PAGE,
      table: "content",
      query: () => new URLSearchParams(),
      fields: ["_id", "label"],
    };
    const refusal = await canStillRead(blindReader, source).catch(
      (error: unknown) => error,
    );
    expect(refusal).to.include({ reason: EXCLUSIONS_UNAVAILABLE });
  });
});

describe("[unit] a loaded dataset outlives a DMS that cannot answer", () => {
  const source = {
    page: PAGE,
    table: "content",
    query: () => new URLSearchParams(),
    fields: ["_id", "label"],
  };
  const LIST_ROUTE = "/api/sales/list";
  const refusingAt = (route: string, status: number): MemberReader => ({
    excludedFields: () => Promise.resolve(new Map()),
    get: (pathAndQuery, schema) =>
      pathAndQuery.startsWith(route)
        ? Promise.reject(new DataRefusal(status, `dms_refused:${status}`))
        : blindReader.get(pathAndQuery, schema),
  });

  it("refuses the computation when a route fails or times out (fails when that reads as the member's access being gone, which drops the dataset)", async () => {
    for (const route of ["/dms/sitelayout", LAYOUT_URL, LIST_ROUTE]) {
      for (const status of [500, 503, 504]) {
        const answer = await canStillRead(
          refusingAt(route, status),
          source,
        ).catch((error: unknown) => error);
        expect(answer, `${route} ${status}`).to.include({ status });
      }
    }
  });

  it("answers that the member may no longer read it when a route refuses them (fails when every refusal keeps the dataset)", async () => {
    for (const status of [401, 403, 404]) {
      expect(
        await canStillRead(refusingAt(LIST_ROUTE, status), source),
        String(status),
      ).to.equal(false);
    }
  });
});

describe("[unit] the archive of a table that keeps none", () => {
  const archivedRows = (table: DataTable, archived: string) =>
    rowsRequest(table, new URLSearchParams({ archived })).pathAndQuery;
  const source = {
    fetchUrl: "/api/feed",
    search: false,
    sort: false,
    paginate: false,
    filter: false,
  };

  it("reads its active rows when they are asked for, from a list route or a module's own, and refuses the archived ones (fails when only a list route takes `active`)", () => {
    for (const table of [SALES, { ...SALES, source }]) {
      expect(archivedRows(table, "active")).to.not.include("rchived");
      expect(() => archivedRows(table, "archived")).to.throw("no_archive");
    }
  });
});

describe("[unit] a workspace's exclusions reach every table reading their route", () => {
  it("marks the excluded column redacted on a route named with a query string, and turns search off", () => {
    const table = withExclusions(
      { ...SALES, location: "/api/sales?view=all" },
      new Map([["/api/sales", new Set(["amount"])]]),
    );
    expect(table.searchable).to.equal(false);
    expect(table.columns).to.deep.equal([
      SALES.columns[0],
      {
        field: "amount",
        header: undefined,
        type: undefined,
        sortable: false,
        filterModes: [],
        redacted: true,
      },
    ]);
  });

  it("refuses a search, of a table view or of a module's route, when the excluded field is no column of the table (fails when only the table's columns are read)", () => {
    const excluded = new Map([["/api/sales", new Set(["margin"])]]);
    const source = {
      fetchUrl: "/api/sales",
      search: true,
      sort: false,
      paginate: true,
      filter: false,
    };
    for (const table of [SALES, { ...SALES, source }]) {
      const query = new URLSearchParams({ search: "42" });
      expect(rowsRequest(table, query).pathAndQuery).to.include("search=42");
      expect(() => rowsRequest(withExclusions(table, excluded), query))
        .to.throw(DataRefusal)
        .with.property("reason", "not_searchable");
    }
  });

  it("leaves a table of another route as it is", () => {
    const excluded = new Map([["/api/orders", new Set(["amount"])]]);
    expect(withExclusions(SALES, excluded)).to.deep.equal(SALES);
  });

  it("refuses a filter on a redacted column even when the query names a mode it once accepted", () => {
    const table = withExclusions(
      SALES,
      new Map([["/api/sales", new Set(["amount"])]]),
    );
    const query = new URLSearchParams({ filter_amount: "gt:10" });
    expect(() => rowsRequest(table, query))
      .to.throw(DataRefusal)
      .with.property("reason", "redacted");
  });
});

describe("[unit] a row id hidden from AI stays out of the rows", () => {
  const ROW = { _id: "jane@corp.example", label: "Jane" };
  const LABEL = { id: "label", accessorKey: "label" };
  const EXCLUDED_ID: ExcludedFields = new Map([
    ["/api/sales", new Set(["_id"])],
  ]);

  function readerOf(
    columns: object[],
    excluded: ExcludedFields = new Map(),
  ): MemberReader {
    const options = { location: "/api/sales", columns };
    const content = { ...PAGE_LAYOUT.components.content, options };
    return {
      excludedFields: async () => excluded,
      async get(pathAndQuery, schema) {
        if (pathAndQuery === LAYOUT_URL) {
          return schema.parse({ components: { content } });
        }
        if (pathAndQuery.startsWith("/dms/sitelayout")) {
          return schema.parse(SITE_LAYOUT);
        }
        return schema.parse({ results: [ROW], total: 1 });
      },
    };
  }

  async function rowsOf(reader: MemberReader) {
    const table = await findTable(reader, PAGE, "content");
    const query = () => new URLSearchParams();
    return (await readRows(reader, table, query, { start: 0, wanted: 20 }))
      .rows;
  }

  const HIDDEN: Array<[string, MemberReader]> = [
    [
      "the workspace excludes a listed `_id`",
      readerOf([{ id: "_id" }, LABEL], EXCLUDED_ID),
    ],
    [
      "the workspace excludes an `_id` the table does not list",
      readerOf([LABEL], EXCLUDED_ID),
    ],
    [
      "the code marks a listed `_id` `ai: false`",
      readerOf([{ id: "_id", ai: false }, LABEL]),
    ],
    [
      "the code marks an unlisted `_id` `ai: false`",
      readerOf([{ id: "_id", ai: false, listable: false }, LABEL]),
    ],
  ];
  for (const [when, reader] of HIDDEN) {
    it(`leaves it out when ${when}`, async () => {
      expect(await rowsOf(reader)).to.deep.equal([{ label: "Jane" }]);
      const { tables } = await describePage(reader, PAGE);
      expect(
        tables[0]?.columns.find(({ field }) => field === "_id"),
      ).to.include({ redacted: true });
    });
  }

  it("still answers an `_id` nothing hides", async () => {
    expect(await rowsOf(readerOf([LABEL]))).to.deep.equal([ROW]);
  });

  it("revokes a dataset that holds an `_id` hidden since it was loaded", async () => {
    const source = {
      page: PAGE,
      table: "content",
      query: () => new URLSearchParams(),
      fields: ["_id", "label"],
    };
    expect(await canStillRead(readerOf([LABEL]), source)).to.equal(true);
    expect(await canStillRead(readerOf([LABEL], EXCLUDED_ID), source)).to.equal(
      false,
    );
  });
});
