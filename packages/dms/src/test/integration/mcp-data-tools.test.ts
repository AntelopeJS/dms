import { setTimeout as delay } from "node:timers/promises";
import { expect } from "chai";
import { z } from "zod";
import { revokeMemberToken } from "../../implementations/dms-auth/services";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";
import {
  addSales,
  callTool,
  clientOf,
  freshTenantId,
  type McpMessage,
  mcpPost,
  memberTokenOf,
  newMember,
  type Person,
  readerOf,
  SALES_A,
  SALES_B,
  SALES_PAGE,
  SALES_ROUTE,
  sameUserIn,
} from "../helpers/data-tools";

const LABELS_A = SALES_A.map((sale) => sale.label).sort();
const LABELS_B = SALES_B.map((sale) => sale.label).sort();
const LISTED_FIELDS = ["_id", "amount", "label"];
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const EXPIRED_TTL_MS = 1;
const PAST_EXPIRY_MS = 20;
const TEST_TIMEOUT_MS = 30_000;

const PagesAnswer = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const TablesAnswer = z.object({
  tables: z.array(
    z.object({
      id: z.string(),
      columns: z.array(
        z.object({ field: z.string(), type: z.string().optional() }),
      ),
    }),
  ),
});
const SaleRow = z.looseObject({ _id: z.string(), label: z.string() });
const RowsAnswer = z.object({ rows: z.array(SaleRow), total: z.number() });
const ListAnswer = z.object({ results: z.array(z.looseObject({})) });
const LoadSummary = z.looseObject({
  rowCount: z.number(),
  isPartial: z.boolean(),
});
const Computed = z.object({ result: z.json() });
const LoadAnswer = z.strictObject({
  name: z.string(),
  rowCount: z.number(),
  total: z.number(),
  isPartial: z.boolean(),
  columns: z.array(
    z.strictObject({
      field: z.string(),
      type: z.string().optional(),
      valueTypes: z.array(z.string()),
    }),
  ),
});
const SALE_VALUES = SALES_A.flatMap((sale) => [
  sale.label,
  String(sale.amount),
  String(sale.costPrice),
]);

interface People {
  ownerA: Person;
  readerA: Person;
  pageOnlyA: Person;
  ownerB: Person;
  readerB: Person;
}

let seeding: Promise<People> | undefined;

/** Both tenants' people and sales, seeded once for the whole file. */
function seeded(): Promise<People> {
  seeding ??= resetDatabase().then(seed);
  return seeding;
}

async function seed(): Promise<People> {
  const tenantA = freshTenantId("a");
  const tenantB = freshTenantId("b");
  const ownerA = await newMember(tenantA, "owner");
  const readerA = await newMember(tenantA, readerOf(SALES_PAGE));
  const pageOnlyA = await newMember(tenantA, [SALES_PAGE]);
  const ownerB = await sameUserIn(ownerA, tenantB, "owner");
  const readerB = await newMember(tenantB, readerOf(SALES_PAGE));
  await addSales(ownerA, SALES_A);
  await addSales(ownerB, SALES_B);
  return { ownerA, readerA, pageOnlyA, ownerB, readerB };
}

async function salesTables(token: string) {
  const pages = await callTool(token, "data_list_pages");
  expect(pages.isError, pages.text).to.equal(false);
  const page = PagesAnswer.parse(pages.body).pages.find((p) =>
    p.path.includes(SALES_PAGE),
  );
  expect(page, `the sales page is not readable: ${pages.text}`).to.not.equal(
    undefined,
  );
  const path = page?.path ?? "";
  const tables = await callTool(token, "data_describe_page", { page: path });
  expect(tables.isError, tables.text).to.equal(false);
  return { page: path, tables: TablesAnswer.parse(tables.body).tables };
}

function rowsOf(token: string, page: string, table: string) {
  return callTool(token, "data_read_rows", { page, table });
}

async function readLabels(token: string): Promise<string[]> {
  const { page, tables } = await salesTables(token);
  expect(tables).to.have.length(1);
  const rows = await rowsOf(token, page, tables[0]?.id ?? "");
  expect(rows.isError, rows.text).to.equal(false);
  return RowsAnswer.parse(rows.body)
    .rows.map((row) => row.label)
    .sort();
}

describe("[integration] data tools on /dms/mcp serve a member what their role lets them read", function () {
  this.timeout(TEST_TIMEOUT_MS);
  it("serves the owner the page, its table and every row of their tenant", async () => {
    const token = await memberTokenOf((await seeded()).ownerA);
    const { page, tables } = await salesTables(token);
    expect(
      tables.map((table) => table.columns.map((column) => column.field)),
    ).to.deep.equal([["label", "amount"]]);
    const rows = await rowsOf(token, page, tables[0]?.id ?? "");
    const body = RowsAnswer.parse(rows.body);
    expect(body.total).to.equal(SALES_A.length);
    expect(body.rows.map((row) => row.label).sort()).to.deep.equal(LABELS_A);
  });

  it("gives a member whose role grants the page but not the table's list no table and no rows", async () => {
    const token = await memberTokenOf((await seeded()).pageOnlyA);
    const { page, tables } = await salesTables(token);
    expect(tables).to.deep.equal([]);
    const rows = await rowsOf(token, page, "content");
    expect(rows.isError).to.equal(true);
    expect(rows.text).to.not.match(/A-north|A-south/);
  });
});

describe("[integration] data tools on /dms/mcp keep each tenant's rows to that tenant", function () {
  this.timeout(TEST_TIMEOUT_MS);
  it("shows a tenant A reader tenant A's rows only", async () => {
    expect(
      await readLabels(await memberTokenOf((await seeded()).readerA)),
    ).to.deep.equal(LABELS_A);
  });

  it("shows a tenant B reader tenant B's rows only", async () => {
    expect(
      await readLabels(await memberTokenOf((await seeded()).readerB)),
    ).to.deep.equal(LABELS_B);
  });

  it("shows the owner acting in tenant B tenant B's rows only", async () => {
    expect(
      await readLabels(await memberTokenOf((await seeded()).ownerB)),
    ).to.deep.equal(LABELS_B);
  });
});

describe("[integration] data tools on /dms/mcp read nothing without a live member token", function () {
  this.timeout(TEST_TIMEOUT_MS);
  const list: McpMessage = { jsonrpc: "2.0", id: 1, method: "tools/list" };

  it("refuses no token, a made-up token and a malformed one", async () => {
    const real = await memberTokenOf((await seeded()).ownerA);
    for (const bearer of [
      undefined,
      `dmsm_${"A".repeat(43)}`,
      "dmsm_short",
      `${real}x`,
    ]) {
      const response = await mcpPost(bearer, list);
      expect(response.status, String(bearer)).to.equal(HTTP_UNAUTHORIZED);
      expect(JSON.stringify(response.data)).to.not.match(/data_/);
    }
  });

  it("refuses an expired token", async () => {
    const token = await memberTokenOf(
      (await seeded()).ownerA,
      "read",
      EXPIRED_TTL_MS,
    );
    await delay(PAST_EXPIRY_MS);
    const response = await mcpPost(token, list);
    expect(response.status).to.equal(HTTP_UNAUTHORIZED);
  });

  it("refuses a revoked token at once", async () => {
    const token = await memberTokenOf((await seeded()).ownerA);
    expect((await mcpPost(token, list)).status).to.equal(HTTP_OK);
    await revokeMemberToken(token);
    const response = await mcpPost(token, list);
    expect(response.status).to.equal(HTTP_UNAUTHORIZED);
  });

  it("refuses a token whose sign-in session ended", async () => {
    const person = await newMember(
      (await seeded()).readerA.tenantId,
      readerOf(SALES_PAGE),
    );
    const token = await memberTokenOf(person);
    expect(await readLabels(token)).to.deep.equal(LABELS_A);
    const loggedOut = await clientOf(person).post("/api/auth/logout", {
      token: person.refreshToken,
    });
    expect(loggedOut.status, JSON.stringify(loggedOut.data)).to.be.lessThan(
      300,
    );
    const response = await mcpPost(token, list);
    expect(response.status).to.equal(HTTP_UNAUTHORIZED);
  });
});

describe("[integration] data tools on /dms/mcp carry the listed columns only", function () {
  this.timeout(TEST_TIMEOUT_MS);
  it("leaves out a field the DMS lists but the table view shows no column for", async () => {
    const direct = await clientOf((await seeded()).ownerA).get(
      `${SALES_ROUTE}/list?limit=100`,
    );
    const listed = ListAnswer.parse(direct.data).results;
    expect(listed.every((row) => "costPrice" in row)).to.equal(true);

    const token = await memberTokenOf((await seeded()).ownerA);
    const { page, tables } = await salesTables(token);
    const rows = RowsAnswer.parse(
      (await rowsOf(token, page, tables[0]?.id ?? "")).body,
    ).rows;
    expect(rows).to.have.length(SALES_A.length);
    for (const row of rows) {
      expect(Object.keys(row).sort()).to.deep.equal(LISTED_FIELDS);
    }
  });
});

describe("[integration] data tools on /dms/mcp compute over the rows a session loads", function () {
  this.timeout(TEST_TIMEOUT_MS);
  it("loads the owner's rows and groups them in the sandbox", async () => {
    const token = await memberTokenOf((await seeded()).ownerA);
    const { page, tables } = await salesTables(token);
    const loaded = await callTool(
      token,
      "data_load",
      { name: "sales", page, table: tables[0]?.id ?? "" },
      "compute-owner",
    );
    expect(loaded.isError, loaded.text).to.equal(false);
    const summary = LoadSummary.parse(loaded.body);
    expect(summary.rowCount).to.equal(SALES_A.length);
    expect(summary.isPartial).to.equal(false);
    const computed = await callTool(
      token,
      "data_compute",
      {
        code: `const byLabel = {};
          for (const sale of sales) byLabel[sale.label] = sale.amount;
          return { byLabel, total: sales.reduce((sum, sale) => sum + sale.amount, 0) };`,
      },
      "compute-owner",
    );
    expect(computed.isError, computed.text).to.equal(false);
    expect(Computed.parse(computed.body).result).to.deep.equal({
      byLabel: Object.fromEntries(SALES_A.map((s) => [s.label, s.amount])),
      total: SALES_A.reduce((sum, sale) => sum + sale.amount, 0),
    });
  });

  it("answers a load its counts and typed columns, and no value of a row", async () => {
    const token = await memberTokenOf((await seeded()).ownerA);
    const { page, tables } = await salesTables(token);
    const loaded = await callTool(
      token,
      "data_load",
      { name: "shape", page, table: tables[0]?.id ?? "" },
      "load-shape",
    );
    expect(loaded.isError, loaded.text).to.equal(false);
    const answer = LoadAnswer.parse(loaded.body);
    expect(answer.rowCount).to.equal(SALES_A.length);
    const declared = new Map(
      (tables[0]?.columns ?? []).map((column) => [column.field, column.type]),
    );
    expect(answer.columns).to.deep.equal([
      { field: "label", type: declared.get("label"), valueTypes: ["string"] },
      { field: "amount", type: declared.get("amount"), valueTypes: ["number"] },
      { field: "_id", valueTypes: ["string"] },
    ]);
    for (const value of SALE_VALUES) {
      expect(loaded.text, `data_load answered ${value}`).to.not.include(value);
    }
  });

  it("loads nothing for a member whose role does not list the table", async () => {
    const token = await memberTokenOf((await seeded()).pageOnlyA);
    const { page } = await salesTables(token);
    const loaded = await callTool(
      token,
      "data_load",
      { name: "sales", page, table: "content" },
      "compute-page-only",
    );
    expect(loaded.isError).to.equal(true);
    expect(loaded.text).to.not.match(/A-north|A-south/);
    const seen = await callTool(
      token,
      "data_compute",
      { code: "return Object.keys(datasets)" },
      "compute-page-only",
    );
    expect(Computed.parse(seen.body).result).to.deep.equal([]);
  });

  it("keeps one member's datasets from another member using the same MCP session id", async () => {
    const owner = await memberTokenOf((await seeded()).ownerA);
    const { page, tables } = await salesTables(owner);
    const shared = "shared-session-id";
    const loaded = await callTool(
      owner,
      "data_load",
      { name: "sales", page, table: tables[0]?.id ?? "" },
      shared,
    );
    expect(loaded.isError, loaded.text).to.equal(false);
    const other = await callTool(
      await memberTokenOf((await seeded()).readerB),
      "data_compute",
      { code: "return Object.keys(datasets)" },
      shared,
    );
    expect(Computed.parse(other.body).result).to.deep.equal([]);
  });
});

describe("[integration] data tools on /dms/mcp to an anonymous client", () => {
  it("answers no data tool to an anonymous client, whatever it sends", async () => {
    const response = await createClient().post("/dms/mcp", {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "data_list_pages", arguments: {} },
    });
    expect(response.status).to.equal(HTTP_UNAUTHORIZED);
  });
});
