import { expect } from "chai";
import { z } from "zod";
import { isToolAllowed } from "../../../mcp/access";
import {
  createDatasetPool,
  createSessionDatasets,
  DATA_PAGE_CONCURRENCY,
  DATA_PAGE_SIZE,
  type DataTable,
  loadRows,
  type MemberReader,
  readRows,
  type RowsQuery,
} from "../../../mcp/data";
import { answerMcpMessage } from "../../../mcp/protocol";
import { MCP_TOOLS } from "../../../mcp/tools";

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
  },
};

const queryAt: RowsQuery = (offset, limit) =>
  new URLSearchParams({ offset: String(offset), limit: String(limit) });

/** A reader over the routes a test table reads, counting its requests and the most it had in flight. */
function countingReader(paged: boolean) {
  const seen = { requests: 0, inFlight: 0, mostInFlight: 0 };
  const reader: MemberReader = {
    excludedFields: async () => new Map(),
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

describe("[unit] data_load stops reading once its rows pass the bytes a session may hold", () => {
  const FIRST_PAGE_BYTES = Buffer.byteLength(
    JSON.stringify(ALL_ROWS.slice(0, DATA_PAGE_SIZE)),
  );

  async function load(bytes: number) {
    const { reader, seen } = countingReader(true);
    const datasets = createSessionDatasets(createDatasetPool(), {
      rows: 50_000,
      bytes,
    });
    const answer = await loadRows(
      reader,
      datasets,
      TABLE_VIEW,
      { page: "/orders", table: "content", name: "orders" },
      false,
    );
    return { answer, requests: seen.requests };
  }

  it("reads one page when the first page passes them", async () => {
    const { answer, requests } = await load(FIRST_PAGE_BYTES - 1);
    expect(requests).to.equal(1);
    expect(answer).to.include({
      rowCount: DATA_PAGE_SIZE - 1,
      total: ROW_COUNT,
      isPartial: true,
    });
  });

  it("reads one batch of pages more when the first page just fits", async () => {
    const { answer, requests } = await load(FIRST_PAGE_BYTES);
    expect(requests).to.equal(1 + DATA_PAGE_CONCURRENCY);
    expect(answer).to.include({ rowCount: DATA_PAGE_SIZE, isPartial: true });
  });

  it("reads every page when they all fit", async () => {
    const { answer, requests } = await load(1_000_000);
    expect(requests).to.equal(Math.ceil(ROW_COUNT / DATA_PAGE_SIZE));
    expect(answer).to.include({ rowCount: ROW_COUNT, isPartial: false });
  });
});

describe("[unit] data tools are gated to member sessions by the MCP protocol", () => {
  const ErrorAnswerSchema = z.object({
    error: z.object({ code: z.number(), message: z.string() }),
  });

  it("refuses every data tool on a local session without a member", async () => {
    const dataTools = MCP_TOOLS.filter((tool) => tool.effect === "data");
    expect(dataTools.length).to.be.greaterThan(0);

    for (const tool of dataTools) {
      expect(isToolAllowed(tool, "safe")).to.equal(false);
      expect(isToolAllowed(tool, "full")).to.equal(false);

      const answer = await answerMcpMessage(
        { tools: MCP_TOOLS, access: "full" },
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: tool.name, arguments: {} },
        },
        "local-session",
      );
      const parsed = ErrorAnswerSchema.parse(answer);
      expect(parsed.error.message).to.include(tool.name);
    }
  });
});
