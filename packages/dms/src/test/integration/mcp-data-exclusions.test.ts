import { expect } from "chai";
import { z } from "zod";
import {
  type DescribedTable,
  expectRefusedAsRedacted,
  readTableRows as read,
  tableOf,
} from "../helpers/action-world";
import { resetDatabase } from "../helpers/db";
import {
  addCustomers,
  addLedger,
  addSales,
  callTool,
  CUSTOMERS_PAGE,
  CUSTOMERS_ROUTE,
  type CustomerRow,
  freshTenantId,
  hideFromAi,
  LEDGER_PAGE,
  LEDGER_ROUTE,
  newMember,
  type Person,
  SALES_PAGE,
  SALES_ROUTE,
} from "../helpers/data-tools";

const HTTP_OK = 200;
const TEST_TIMEOUT_MS = 60_000;

const SALES = [
  { label: "zq-sale-1", amount: 7713.25, costPrice: 1 },
  { label: "zq-sale-2", amount: 7714.75, costPrice: 2 },
];
const AMOUNTS = SALES.map((sale) => String(sale.amount));

function customersOf(tenant: string): CustomerRow[] {
  return [1, 2].map((n) => ({
    name: `zq-name-${tenant}${n}`,
    email: `zq-mail-${tenant}${n}@example.test`,
    city: `Zqcity-${tenant}${n}`,
  }));
}

const RowsAnswer = z.object({ rows: z.array(z.looseObject({})) });
const LoadAnswer = z.object({
  columns: z.array(z.object({ field: z.string() })),
});
const Revoked = z.object({ revoked: z.array(z.string()).optional() });

function expectNone(text: string, values: readonly string[]): void {
  for (const value of values) expect(text).to.not.include(value);
}

function columnOf(table: DescribedTable, field: string) {
  return table.columns.find((column) => column.field === field);
}

describe("[integration] data tools on /dms/mcp never answer a column its code marks ai: false, in any workspace", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let ownerA: Person;
  let ownerB: Person;
  const emails = [...customersOf("a"), ...customersOf("b")].map((c) => c.email);

  before(async () => {
    await resetDatabase();
    ownerA = await newMember(freshTenantId("code-a"), "owner");
    ownerB = await newMember(freshTenantId("code-b"), "owner");
    await addCustomers(ownerA, customersOf("a"));
    await addCustomers(ownerB, customersOf("b"));
  });

  it("marks it redacted, turns the table's search off, and leaves it out of every row, in both workspaces", async () => {
    for (const owner of [ownerA, ownerB]) {
      const table = await tableOf(owner, CUSTOMERS_PAGE);
      expect(columnOf(table, "email")).to.deep.include({
        redacted: true,
        sortable: false,
        filterModes: [],
      });
      expect(columnOf(table, "city")?.redacted).to.equal(undefined);
      expect(table.searchable).to.equal(false);
      const rows = await read(table);
      expect(rows.isError, rows.text).to.equal(false);
      expect(RowsAnswer.parse(rows.body).rows).to.have.length(2);
      expectNone(rows.text, emails);
    }
  });

  it("refuses a filter, a sort and a search that would reach it", async () => {
    const table = await tableOf(ownerA, CUSTOMERS_PAGE);
    const filter = { field: "email", mode: "contains", value: "zq" };
    expectRefusedAsRedacted(await read(table, { filters: [filter] }));
    expectRefusedAsRedacted(await read(table, { sortField: "email" }));
    expectRefusedAsRedacted(await read(table, { search: "zq-mail" }));
  });
});

describe("[integration] data tools on /dms/mcp never answer a field the member's workspace hides from AI", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let owner: Person;

  before(async () => {
    await resetDatabase();
    owner = await newMember(freshTenantId("hide"), "owner");
    await addSales(owner, SALES);
    await addCustomers(owner, customersOf("h"));
    await addLedger(owner);
    expect(await hideFromAi(owner, SALES_ROUTE, ["amount"])).to.equal(HTTP_OK);
    expect(await hideFromAi(owner, CUSTOMERS_ROUTE, ["city"])).to.equal(
      HTTP_OK,
    );
    expect(await hideFromAi(owner, LEDGER_ROUTE, ["label"])).to.equal(HTTP_OK);
  });

  it("marks it redacted, and answers none of its values from rows, loads or computations", async () => {
    const table = await tableOf(owner, SALES_PAGE);
    expect(columnOf(table, "amount")?.redacted).to.equal(true);
    expect(columnOf(table, "label")?.redacted).to.equal(undefined);
    const rows = await read(table);
    expect(
      RowsAnswer.parse(rows.body).rows.map((r) => Object.keys(r).sort()),
    ).to.deep.equal([
      ["_id", "label"],
      ["_id", "label"],
    ]);
    const where = { page: table.page, table: table.table };
    const loaded = await callTool(table.token, "data_load", {
      name: "sales",
      ...where,
    });
    expect(
      LoadAnswer.parse(loaded.body).columns.map((c) => c.field),
    ).to.deep.equal(["label", "_id"]);
    const computed = await callTool(table.token, "data_compute", {
      code: "return { rows: datasets.sales, amounts: sales.map((row) => row.amount) };",
    });
    expect(computed.isError, computed.text).to.equal(false);
    for (const answer of [rows, loaded, computed])
      expectNone(answer.text, AMOUNTS);
  });

  it("refuses a filter and a sort on it, and a search of its table", async () => {
    const customers = await tableOf(owner, CUSTOMERS_PAGE);
    const filter = { field: "city", mode: "eq", value: "Zqcity-h1" };
    expectRefusedAsRedacted(await read(customers, { filters: [filter] }));
    expectRefusedAsRedacted(await read(customers, { sortField: "city" }));
    const ledger = await tableOf(owner, LEDGER_PAGE);
    expect(ledger.searchable).to.equal(false);
    expectRefusedAsRedacted(await read(ledger, { search: "L-open" }));
  });

  it("drops a dataset loaded before the field was hidden, instead of computing over it", async () => {
    const other = await newMember(freshTenantId("late"), "owner");
    await addSales(other, SALES);
    const table = await tableOf(other, SALES_PAGE);
    const where = { page: table.page, table: table.table };
    const session = "late-hide";
    const loaded = await callTool(
      table.token,
      "data_load",
      { name: "sales", ...where },
      session,
    );
    expect(loaded.isError, loaded.text).to.equal(false);
    expect(await hideFromAi(other, SALES_ROUTE, ["amount"])).to.equal(HTTP_OK);
    const computed = await callTool(
      table.token,
      "data_compute",
      { code: "return typeof sales === 'undefined' ? [] : sales;" },
      session,
    );
    expect(Revoked.parse(computed.body).revoked).to.deep.equal(["sales"]);
    expectNone(computed.text, AMOUNTS);
  });
});
