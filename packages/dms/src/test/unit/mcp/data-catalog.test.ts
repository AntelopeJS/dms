import { expect } from "chai";
import type { MemberReader } from "../../../mcp/data/as-member";
import { readRows, type RowsQuery } from "../../../mcp/data/catalog";
import {
  DATA_PAGE_CONCURRENCY,
  DATA_PAGE_SIZE,
} from "../../../mcp/data/constants";
import type { DataTable } from "../../../mcp/data/layouts";

const ROW_COUNT = 1050;
const ALL_ROWS = Array.from({ length: ROW_COUNT }, (_, i) => ({
  _id: String(i),
}));
const LIST_ROUTE_MAX_LIMIT = 100;

const TABLE_VIEW: DataTable = {
  id: "content",
  location: "/api/orders",
  searchable: false,
  columns: [],
};

const WHOLE_SOURCE: DataTable = {
  ...TABLE_VIEW,
  source: {
    fetchUrl: "/api/feed",
    search: false,
    sort: false,
    paginate: false,
    filter: false,
  },
};

const queryAt: RowsQuery = (offset, limit) =>
  new URLSearchParams({ offset: String(offset), limit: String(limit) });

/** A reader over the routes a test table reads, counting its requests and the most it had in flight. */
function countingReader(paged: boolean) {
  const seen = { requests: 0, inFlight: 0, mostInFlight: 0 };
  const reader: MemberReader = {
    async get(pathAndQuery, schema) {
      seen.requests += 1;
      seen.inFlight += 1;
      seen.mostInFlight = Math.max(seen.mostInFlight, seen.inFlight);
      await new Promise((resolve) => setImmediate(resolve));
      seen.inFlight -= 1;
      const query = new URL(pathAndQuery, "http://dms.test").searchParams;
      const offset = Number(query.get("offset") ?? 0);
      const limit = Math.min(
        Number(query.get("limit") ?? LIST_ROUTE_MAX_LIMIT),
        LIST_ROUTE_MAX_LIMIT,
      );
      const results = paged ? ALL_ROWS.slice(offset, offset + limit) : ALL_ROWS;
      return schema.parse({ results, total: ROW_COUNT });
    },
  };
  return { reader, seen };
}

describe("[unit] data tools read a table's rows", () => {
  it("reads a source route that answers every row once, however many rows are wanted", async () => {
    const { reader, seen } = countingReader(false);
    const read = await readRows(reader, WHOLE_SOURCE, queryAt, {
      start: 10,
      wanted: 500,
    });
    expect(seen.requests).to.equal(1);
    expect(read.rows.map((row) => row._id)).to.deep.equal(
      ALL_ROWS.slice(10, 510).map((row) => row._id),
    );
    expect(read.total).to.equal(ROW_COUNT);
  });

  it("reads a paged list route a page at a time, several pages at once, every row once and in order", async () => {
    const { reader, seen } = countingReader(true);
    const read = await readRows(reader, TABLE_VIEW, queryAt, {
      start: 0,
      wanted: 5000,
    });
    expect(read.rows.map((row) => row._id)).to.deep.equal(
      ALL_ROWS.map((row) => row._id),
    );
    expect(seen.requests).to.equal(Math.ceil(ROW_COUNT / DATA_PAGE_SIZE));
    expect(seen.mostInFlight).to.equal(DATA_PAGE_CONCURRENCY);
  });

  it("stops at the rows wanted", async () => {
    const { reader } = countingReader(true);
    const read = await readRows(reader, TABLE_VIEW, queryAt, {
      start: 5,
      wanted: 250,
    });
    expect(read.rows.map((row) => row._id)).to.deep.equal(
      ALL_ROWS.slice(5, 255).map((row) => row._id),
    );
  });
});
