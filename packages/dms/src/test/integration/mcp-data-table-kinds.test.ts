import { expect } from "chai";
import { z } from "zod";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { createClient } from "../helpers/http";
import {
  addLedger,
  addSales,
  callTool,
  clientOf,
  FEED_PAGE,
  FEED_REQUESTS,
  freshTenantId,
  LEDGER_ACTIVE,
  LEDGER_ARCHIVED,
  LEDGER_PAGE,
  LEDGER_ROUTE,
  memberTokenOf,
  newMember,
  type Person,
  readerOf,
  SALES_A,
  SALES_PAGE,
  type ToolAnswer,
} from "../helpers/data-tools";

const FEED_FIELDS = ["_id", "amount", "kind"];
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const TEST_TIMEOUT_MS = 30_000;

const PagesAnswer = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const Column = z.object({
  field: z.string(),
  sortable: z.boolean(),
  filterModes: z.array(z.string()),
});
const TablesAnswer = z.object({
  tables: z.array(
    z.looseObject({
      id: z.string(),
      searchable: z.boolean(),
      columns: z.array(Column),
      hasArchive: z.boolean(),
      canViewArchived: z.boolean().optional(),
    }),
  ),
});
const Row = z.looseObject({ _id: z.string() });
const RowsAnswer = z.object({ rows: z.array(Row), total: z.number() });
const Refusal = z.object({
  ok: z.literal(false),
  status: z.number(),
  error: z.object({ error: z.string(), detail: z.string().optional() }),
});
const ListAnswer = z.object({
  results: z.array(z.object({ _id: z.string(), label: z.string() })),
});
const FeedRequests = z.object({ queries: z.array(z.string()) });

interface RowsArgs {
  filters?: Array<{ field: string; mode: string; value?: string }>;
  search?: string;
  sortField?: string;
  archived?: "active" | "archived";
  offset?: number;
  limit?: number;
}

interface Seeded {
  owner: Person;
  ledgerReader: Person;
}

let seeding: Promise<Seeded> | undefined;

async function seed(): Promise<Seeded> {
  await resetDatabase();
  const tenant = freshTenantId("kinds");
  const owner = await newMember(tenant, "owner");
  const ledgerReader = await newMember(tenant, readerOf(LEDGER_PAGE));
  await addSales(owner, SALES_A);
  await addLedger(owner);
  return { owner, ledgerReader };
}

/** The owner, a ledger reader and their rows, seeded once for the whole file. */
function seeded(): Promise<Seeded> {
  seeding ??= seed();
  return seeding;
}

async function tablesOf(token: string, pageId: string) {
  const pages = PagesAnswer.parse(
    (await callTool(token, "data_list_pages")).body,
  );
  const page = pages.pages.find((p) => p.path.includes(pageId));
  expect(page, `${pageId} is not readable`).to.not.equal(undefined);
  const path = page?.path ?? "";
  const described = await callTool(token, "data_describe_page", {
    page: path,
  });
  const [table] = TablesAnswer.parse(described.body).tables;
  return { page: path, table: defined(table) };
}

async function rowsOf(token: string, pageId: string, args: RowsArgs = {}) {
  const { page, table } = await tablesOf(token, pageId);
  return callTool(token, "data_read_rows", { page, table: table.id, ...args });
}

function valuesOf(rows: ToolAnswer, field: string): string[] {
  expect(rows.isError, rows.text).to.equal(false);
  return RowsAnswer.parse(rows.body)
    .rows.map((row) =>
      String(Object.hasOwn(row, field) ? row[field] : undefined),
    )
    .sort();
}

function expectRefused(rows: ToolAnswer, status: number, error: string) {
  expect(rows.isError, rows.text).to.equal(true);
  const refusal = Refusal.parse(rows.body);
  expect(refusal.status, rows.text).to.equal(status);
  expect(refusal.error.error, rows.text).to.equal(error);
  return refusal;
}

async function lastFeedQuery(): Promise<string | undefined> {
  const seen = FeedRequests.parse(
    (await createClient().get(FEED_REQUESTS)).data,
  );
  return seen.queries.at(-1);
}

describe("[integration] data tools read a table in archive mode, one side at a time", function () {
  this.timeout(TEST_TIMEOUT_MS);
  it("lists the owner the active rows by default and the archived ones when asked, though the list route alone mixes them", async () => {
    const direct = ListAnswer.parse(
      (
        await clientOf((await seeded()).owner).get(
          `${LEDGER_ROUTE}/list?limit=100`,
        )
      ).data,
    );
    expect(direct.results.map((row) => row.label).sort()).to.deep.equal(
      [...LEDGER_ACTIVE, ...LEDGER_ARCHIVED].sort(),
    );

    const token = await memberTokenOf((await seeded()).owner);
    const { table } = await tablesOf(token, LEDGER_PAGE);
    expect(table.hasArchive).to.equal(true);
    expect(table.canViewArchived).to.equal(true);
    const active = await rowsOf(token, LEDGER_PAGE);
    expect(valuesOf(active, "label")).to.deep.equal(LEDGER_ACTIVE);
    expect(RowsAnswer.parse(active.body).total).to.equal(LEDGER_ACTIVE.length);
    const explicit = await rowsOf(token, LEDGER_PAGE, { archived: "active" });
    expect(valuesOf(explicit, "label")).to.deep.equal(LEDGER_ACTIVE);
    const archived = await rowsOf(token, LEDGER_PAGE, {
      archived: "archived",
    });
    expect(valuesOf(archived, "label")).to.deep.equal(LEDGER_ARCHIVED);
    expect(RowsAnswer.parse(archived.body).total).to.equal(
      LEDGER_ARCHIVED.length,
    );
  });

  it("gives a role that lists the table but may not view its archive the active rows and refuses the archived ones", async () => {
    const token = await memberTokenOf((await seeded()).ledgerReader);
    const { table } = await tablesOf(token, LEDGER_PAGE);
    expect(table.hasArchive).to.equal(true);
    expect(table.canViewArchived).to.equal(false);
    expect(valuesOf(await rowsOf(token, LEDGER_PAGE), "label")).to.deep.equal(
      LEDGER_ACTIVE,
    );
    const refused = await rowsOf(token, LEDGER_PAGE, {
      archived: "archived",
    });
    expectRefused(refused, HTTP_FORBIDDEN, "archive_forbidden");
    expect(refused.text).to.not.match(/L-old/);
  });

  it("refuses archived rows of a table that has no archive, and reads its rows as active", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    const { table } = await tablesOf(token, SALES_PAGE);
    expect(table.hasArchive).to.equal(false);
    expectRefused(
      await rowsOf(token, SALES_PAGE, { archived: "archived" }),
      HTTP_BAD_REQUEST,
      "no_archive",
    );
    const active = await rowsOf(token, SALES_PAGE, { archived: "active" });
    expect(active.isError, active.text).to.equal(false);
  });
});

describe("[integration] data tools read a filter the table does not serve", function () {
  this.timeout(TEST_TIMEOUT_MS);
  it("refuses a field with no column, naming it, and still applies a real filter", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    const { table } = await tablesOf(token, LEDGER_PAGE);
    const label = table.columns.find((column) => column.field === "label");
    expect(label?.filterModes, JSON.stringify(table)).to.include("is");
    const unknown = await rowsOf(token, LEDGER_PAGE, {
      filters: [{ field: "isArchived", mode: "is", value: "true" }],
    });
    const refusal = expectRefused(unknown, HTTP_BAD_REQUEST, "unknown_filter");
    expect(refusal.error.detail).to.match(/isArchived/);
    const filtered = await rowsOf(token, LEDGER_PAGE, {
      filters: [{ field: "label", mode: "is", value: "L-open" }],
    });
    expect(valuesOf(filtered, "label")).to.deep.equal(["L-open"]);
  });

  it("refuses a mode the column does not list, and a column that does not filter", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    expectRefused(
      await rowsOf(token, LEDGER_PAGE, {
        filters: [{ field: "label", mode: "no_such_mode", value: "L-open" }],
      }),
      HTTP_BAD_REQUEST,
      "unknown_filter_mode",
    );
    expectRefused(
      await rowsOf(token, SALES_PAGE, {
        filters: [{ field: "label", mode: "is", value: "A-north" }],
      }),
      HTTP_BAD_REQUEST,
      "not_filterable",
    );
  });
});

describe("[integration] data tools read a search the list route applies, and refuse one it would ignore", function () {
  this.timeout(TEST_TIMEOUT_MS);
  it("searches a searchable table", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    const { table } = await tablesOf(token, LEDGER_PAGE);
    expect(table.searchable).to.equal(true);
    const found = await rowsOf(token, LEDGER_PAGE, { search: "L-open" });
    expect(valuesOf(found, "label")).to.deep.equal(["L-open"]);
  });

  it("refuses a search on a table that cannot be searched, where the route answers every row", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    const { table } = await tablesOf(token, SALES_PAGE);
    expect(table.searchable).to.equal(false);
    const refused = expectRefused(
      await rowsOf(token, SALES_PAGE, { search: "A-north" }),
      HTTP_BAD_REQUEST,
      "not_searchable",
    );
    expect(refused.error.detail).to.match(/data_load.*data_compute/);
  });

  it("refuses a search shorter than the route applies, where it answers every row", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    for (const search of ["", "L"]) {
      const refused = expectRefused(
        await rowsOf(token, LEDGER_PAGE, { search }),
        HTTP_BAD_REQUEST,
        "search_too_short",
      );
      expect(refused.error.detail).to.match(/at least 2 characters/);
    }
  });
});

describe("[integration] data tools read a source table, through its own route", function () {
  this.timeout(TEST_TIMEOUT_MS);
  it("pages the rows the route answers whole, with only the listed columns", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    const { table } = await tablesOf(token, FEED_PAGE);
    expect(table.hasArchive).to.equal(false);
    expect(table.searchable).to.equal(false);
    expect(table.columns.every((column) => !column.sortable)).to.equal(true);
    const page = await rowsOf(token, FEED_PAGE, { offset: 1, limit: 2 });
    expect(valuesOf(page, "_id")).to.deep.equal(["feed-1", "feed-2"]);
    const body = RowsAnswer.parse(page.body);
    expect(body.total).to.equal(5);
    for (const row of body.rows) {
      expect(Object.keys(row).sort()).to.deep.equal(FEED_FIELDS);
    }
    expect(await lastFeedQuery()).to.equal("");
  });

  it("hands the route the filter it applies", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    const filtered = await rowsOf(token, FEED_PAGE, {
      filters: [{ field: "kind", mode: "is", value: "in" }],
      limit: 10,
    });
    expect(valuesOf(filtered, "kind")).to.deep.equal(["in", "in", "in"]);
    expect(RowsAnswer.parse(filtered.body).total).to.equal(3);
    expect(await lastFeedQuery()).to.equal("filter_kind=is%3Ain");
  });

  it("refuses a sort, a search or an archive the route does not do", async () => {
    const token = await memberTokenOf((await seeded()).owner);
    const sorted = expectRefused(
      await rowsOf(token, FEED_PAGE, { sortField: "kind" }),
      HTTP_BAD_REQUEST,
      "not_supported",
    );
    expect(sorted.error.detail).to.match(/data_load.*data_compute/);
    expectRefused(
      await rowsOf(token, FEED_PAGE, { search: "in" }),
      HTTP_BAD_REQUEST,
      "not_supported",
    );
    expectRefused(
      await rowsOf(token, FEED_PAGE, { archived: "archived" }),
      HTTP_BAD_REQUEST,
      "no_archive",
    );
  });
});
