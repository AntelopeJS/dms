import { expect } from "chai";
import {
  canStillRead,
  DataRefusal,
  type DataTable,
  describePage,
  EXCLUSIONS_UNAVAILABLE,
  type MemberReader,
  readExcludedFields,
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
