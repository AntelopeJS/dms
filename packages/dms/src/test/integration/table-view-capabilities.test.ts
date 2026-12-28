import type { TableViewOptionsSerialized } from "@antelopejs/interface-dms/base/table-view";
import type { JsonValue } from "@antelopejs/interface-dms/base/types";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import type { InvoiceBulkController } from "../attachment-host/capabilities";
import { authorizedClient, registerUser } from "../helpers/auth";
import { countRawDocuments, resetDatabase } from "../helpers/db";
import { parseBody } from "../helpers/parse-body";
import { defined } from "../helpers/defined";

const LOCATION = "/api/capabilities/invoices";
const BULK_LOCATION = "/api/capabilities/invoice-bulk";
const COLLECTION = "capability-invoices";
const SLUG = "/capability-invoices";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_URI_TOO_LONG = 414;
const MAX_BATCH_COUNT_TARGET_BYTES = 8_192;

function batchUrl(location: string, entries: string[]): string {
  const query = new URLSearchParams();
  entries.forEach((entry) => query.append("query", entry));
  return `${location}/count/batch?${query}`;
}

interface Invoice {
  _id: string;
  number: string;
  status: string;
}

type BulkIds = Awaited<ReturnType<InvoiceBulkController["matching"]>>;

const CountBody = z.object({ total: z.number() });

const CountsBody = z.record(z.string(), z.number());

const BulkIdsBody = z.object({
  ids: z.array(z.string()),
}) satisfies z.ZodType<BulkIds>;

const FooterBody = z.object({
  legend: z.string().optional(),
  summary: z
    .array(
      z
        .object({
          id: z.string(),
          label: z.string(),
          op: z.enum(["sum", "count"]),
          field: z.string().optional(),
        })
        .strict(),
    )
    .optional(),
});

const TableLayoutBody = z.object({
  components: z.object({
    content: z.object({
      options: z
        .object({
          tableId: z.string().optional(),
          isSoleTableView: z.boolean().optional(),
          footer: FooterBody.optional(),
        })
        .optional(),
    }),
  }),
}) satisfies z.ZodType<{
  components: {
    content: {
      options?: Pick<
        TableViewOptionsSerialized,
        "tableId" | "isSoleTableView" | "footer"
      >;
    };
  };
}>;

async function seed(client: AxiosInstance, ownerId: string): Promise<void> {
  const rows = [
    {
      number: "INV-1",
      customer: "Acme",
      status: "open",
      amount: 100,
      ownerId,
      labels: ["urgent", "export"],
    },
    {
      number: "INV-2",
      customer: "Globex",
      status: "open",
      amount: 250,
      ownerId,
      labels: ["export"],
    },
    {
      number: "INV-3",
      customer: "Acme",
      status: "open",
      amount: 50,
      labels: null,
    },
    { number: "INV-4", customer: "Initech", status: "paid", amount: 500 },
    { number: "INV-5", customer: "Globex", status: "paid", amount: 75 },
  ];
  for (const row of rows) {
    const created = await client.post(`${LOCATION}/new`, row);
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  }
}

async function list(client: AxiosInstance, query = ""): Promise<Invoice[]> {
  const response = await client.get<{ results: Invoice[] }>(
    `${LOCATION}/list?limit=50${query}`,
  );
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return response.data.results;
}

let client: AxiosInstance;

let userId: string;

let summaryIds: string[];

const summaryQuery = (filters = "") =>
  `${LOCATION}/summary?${summaryIds.map((id) => `ids=${id}`).join("&")}${filters}`;

async function seedCapabilities() {
  await resetDatabase();
  const owner = await registerUser({ owner: true });
  userId = owner.userId;
  client = authorizedClient(owner.accessToken);
  await seed(client, userId);
  const layout = await client.get("/dms/pagelayout", {
    params: { slug: SLUG },
  });
  expect(layout.status, JSON.stringify(layout.data)).to.equal(HTTP_OK);
  const { options } = parseBody(TableLayoutBody, layout).components.content;
  if (!options?.footer?.summary) throw new Error(`No footer on ${SLUG}`);
  expect(options.tableId).to.equal("content");
  expect(options.isSoleTableView).to.equal(true);
  expect(options.footer.legend).to.equal("status");
  const { summary: summaries } = options.footer;
  expect(summaries.map((summary) => summary.label)).to.deep.equal([
    "Total",
    "Open",
    "Open or large",
  ]);
  expect(JSON.stringify(summaries)).not.to.contain("where");
  summaryIds = summaries.map((summary) => summary.id);
}

describe("[integration] table view capabilities", () => {
  before(seedCapabilities);

  it("computes the footer summaries over every row the filters list", async () => {
    const all = await client.get(summaryQuery());
    expect(all.status, JSON.stringify(all.data)).to.equal(HTTP_OK);
    const [total, open, openOrLarge] = summaryIds;
    expect(all.data).to.deep.equal({
      [defined(total)]: 975,
      [defined(open)]: 3,
      [defined(openOrLarge)]: 900,
    });

    const paid = await client.get(summaryQuery("&filter_status=is:paid"));
    expect(paid.data).to.deep.equal({
      [defined(total)]: 575,
      [defined(open)]: 0,
      [defined(openOrLarge)]: 500,
    });
  });

  it("stores the dates an edit sends as text as dates, and keeps what it leaves out", async () => {
    const [invoice] = await list(client, "&filter_number=is:INV-3");
    const edit = async (body: JsonValue) => {
      const response = await client.put(`${LOCATION}/edit`, body, {
        params: { id: defined(invoice)._id },
      });
      expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    };

    await edit({
      dueAt: "2026-03-31",
      period: { start: "2026-03-01", end: "2026-03-31" },
      ownerId: "accounting",
    });
    await edit({ ownerId: null });

    expect(
      await countRawDocuments(COLLECTION, {
        number: "INV-3",
        status: "open",
        amount: 50,
        ownerId: null,
        dueAt: new Date("2026-03-31"),
        period: { start: new Date("2026-03-01"), end: new Date("2026-03-31") },
      }),
    ).to.equal(1);
  });

  it("refuses an edit clearing a mandatory field, naming it, and keeps the row", async () => {
    const [invoice] = await list(client, "&filter_number=is:INV-4");
    for (const cleared of [null, ""]) {
      const response = await client.put(
        `${LOCATION}/edit`,
        { number: cleared, status: "open" },
        { params: { id: defined(invoice)._id } },
      );
      expect(response.status).to.equal(HTTP_BAD_REQUEST);
      expect(response.data).to.deep.equal({
        code: "missing_mandatory_fields",
        fields: ["number"],
      });
    }
    expect(
      await countRawDocuments(COLLECTION, { number: "INV-4", status: "paid" }),
    ).to.equal(1);
  });

  it("refuses a summary no table view declared", async () => {
    const response = await client.get(`${LOCATION}/summary?ids=999`);
    expect(response.status).to.equal(HTTP_BAD_REQUEST);
  });

  it("searches a searchable field that is not filterable", async () => {
    const byCustomer = await list(client, "&search=Acme");
    expect(byCustomer.map((row) => row.number).sort()).to.deep.equal([
      "INV-1",
      "INV-3",
    ]);

    const byNumber = await list(client, "&search=INV-4");
    expect(byNumber.map((row) => row.number)).to.deep.equal(["INV-4"]);

    const count = await client.get(`${LOCATION}/count?search=Globex`);
    expect(count.status, JSON.stringify(count.data)).to.equal(HTTP_OK);
    expect(count.data).to.deep.equal({ total: 2 });
  });
});

describe("[integration] table view capabilities, counters and batches", () => {
  before(seedCapabilities);

  it("resolves {{user.id}} to the caller in lists and counters", async () => {
    const mine = await list(client, "&filter_ownerId=is:{{user.id}}");
    expect(mine.map((row) => row.number).sort()).to.deep.equal([
      "INV-1",
      "INV-2",
    ]);
    const url = batchUrl(LOCATION, ["mine?filter_ownerId=is:{{user.id}}"]);
    const counts = await client.get(url);
    expect(counts.data).to.deep.equal({ mine: 2 });

    const other = await registerUser({ owner: true });
    const otherCounts = await authorizedClient(other.accessToken).get(url);
    expect(otherCounts.data).to.deep.equal({ mine: 0 });
  });

  it("refuses a filter value that is no number or no day of the calendar (fails when it is read as another day or as 0)", async () => {
    for (const filter of [
      "dueAt=is:2024-02-30",
      "dueAt=less_than:2024-02-30",
      "dueAt=is:soon",
      "amount=greater_than:%20%20",
      "amount=greater_than:abc",
    ]) {
      const refused = await client.get(`${LOCATION}/list?filter_${filter}`, {
        validateStatus: () => true,
      });
      expect(refused.status, filter).to.equal(HTTP_BAD_REQUEST);
      expect(refused.data.message, filter).to.equal(
        "$dms.refusals.table.filter_value_invalid",
      );
    }
  });

  it("refuses a {{now}} token that names no day of a four-digit year (fails when the date it builds throws, which answers 500)", async () => {
    for (const token of ["{{now-999999999d}}", "{{now+9999999d}}"]) {
      const refused = await client.get(
        `${LOCATION}/list?filter_ownerId=is:${encodeURIComponent(token)}`,
        { validateStatus: () => true },
      );
      expect(refused.status, JSON.stringify(refused.data)).to.equal(
        HTTP_BAD_REQUEST,
      );
    }
  });

  it("counts the entries the table view sends, paging parameters included", async () => {
    const counts = await client.get(
      batchUrl(LOCATION, [
        "all?offset=0&limit=0",
        "paid?filter_status=is%3Apaid&offset=0&limit=0",
      ]),
    );
    expect(counts.status, JSON.stringify(counts.data)).to.equal(HTTP_OK);
    expect(counts.data).to.deep.equal({ all: 5, paid: 2 });
  });

  it("keeps a route scope in the tab counters' batch count", async () => {
    const scoped = "/api/capabilities/open-invoices";
    const count = await client.get(`${scoped}/count`);
    expect(count.data).to.deep.equal({ total: 3 });
    const counts = await client.get(
      batchUrl(scoped, ["all?", "mine?filter_ownerId=is:{{user.id}}"]),
    );
    expect(counts.status, JSON.stringify(counts.data)).to.equal(HTTP_OK);
    expect(counts.data).to.deep.equal({ all: 3, mine: 2 });
  });

  it("counts zero and three independently without inheriting the contradictory outer filter", async () => {
    const query = new URLSearchParams({ filter_number: "is:missing" });
    query.append("query", "none?filter_number=is:missing");
    query.append("query", "all?");
    const counts = await client.get(
      `/api/capabilities/open-invoices/count/batch?${query}`,
    );
    expect(counts.status, JSON.stringify(counts.data)).to.equal(HTTP_OK);
    expect(counts.data).to.deep.equal({ none: 0, all: 3 });
  });

  it("decodes an escaped id only once and splits before a nested search question mark", async () => {
    const id = "why?50% & é";
    const search = "Acme? & + % é";
    const query = new URLSearchParams({ search });
    const single = await client.get(`${LOCATION}/count?${query}`);
    const counts = await client.get(
      batchUrl(LOCATION, [
        `${encodeURIComponent(id)}?${query}`,
        "?",
        "duplicate?filter_status=is:missing",
        "duplicate?",
      ]),
    );
    expect(counts.status).to.equal(HTTP_OK);
    expect(counts.data).to.deep.equal({
      [id]: parseBody(CountBody, single).total,
      "": 5,
      duplicate: 5,
    });
  });

  it("accepts empty and fifty-entry batches but rejects fifty-one or malformed entries", async () => {
    const empty = await client.get(batchUrl(LOCATION, []));
    expect(empty.data).to.deep.equal({});
    const fifty = Array.from({ length: 50 }, (_, index) => `${index}?`);
    const accepted = await client.get(batchUrl(LOCATION, fifty));
    expect(accepted.status).to.equal(HTTP_OK);
    expect(Object.values(parseBody(CountsBody, accepted))).to.deep.equal(
      Array(50).fill(5),
    );
    for (const entries of [[...fifty, "extra?"], ["missing"], ["%GG?"]]) {
      const refused = await client.get(batchUrl(LOCATION, entries));
      expect(refused.status, JSON.stringify(entries)).to.equal(
        HTTP_BAD_REQUEST,
      );
    }
    const post = await client.post(`${LOCATION}/count/batch`, { queries: [] });
    expect(post.status).not.to.equal(HTTP_OK);
  });
});

describe("[integration] table view capabilities, filters and bulk routes", () => {
  before(seedCapabilities);

  it("bounds the encoded path plus search at 8192 bytes, not the decoded query size", async () => {
    const prefix = `${batchUrl(LOCATION, ["all?"])}&padding=`;
    const padding = "x".repeat(
      MAX_BATCH_COUNT_TARGET_BYTES - Buffer.byteLength(prefix),
    );
    const accepted = await client.get(prefix + padding);
    expect(accepted.status).to.equal(HTTP_OK);
    expect(accepted.data).to.deep.equal({ all: 5 });
    const refused = await client.get(prefix + padding + "x");
    expect(refused.status).to.equal(HTTP_URI_TOO_LONG);
    const encoded = await client.get(prefix + "%C3%A9".repeat(1400));
    expect(encoded.status).to.equal(HTTP_URI_TOO_LONG);
  });

  it("keeps the rows passing every filter of a column filtered twice", async () => {
    const open = await list(client, "&filter_status=is:open");
    expect(open.length).to.be.greaterThan(0);
    const both = await list(
      client,
      "&filter_status=is_not:paid&filter_status=is:open",
    );
    expect(both.map((row) => row._id).sort()).to.deep.equal(
      open.map((row) => row._id).sort(),
    );
    expect(
      await list(client, "&filter_status=is:open&filter_status=is_not:open"),
    ).to.deep.equal([]);

    const counts = await client.get(
      batchUrl(LOCATION, [
        "both?filter_status=is_not:paid&filter_status=is:open",
        "none?filter_status=is:open&filter_status=is_not:open",
      ]),
    );
    expect(counts.data).to.deep.equal({ both: open.length, none: 0 });
  });

  it("reads a null or missing array as empty in include and exclude filters", async () => {
    const numbers = (rows: Invoice[]) => rows.map((row) => row.number).sort();
    expect(await countRawDocuments(COLLECTION, { labels: null })).to.equal(3);

    const included = await list(client, "&filter_labels=include:export");
    expect(numbers(included)).to.deep.equal(["INV-1", "INV-2"]);
    const excluded = await list(client, "&filter_labels=exclude:export");
    expect(numbers(excluded)).to.deep.equal(["INV-3", "INV-4", "INV-5"]);

    const summary = await client.get(
      summaryQuery("&filter_labels=include:export"),
    );
    expect(summary.status, JSON.stringify(summary.data)).to.equal(HTTP_OK);
    expect(summary.data[defined(summaryIds[0])]).to.equal(350);

    const counts = await client.get(
      batchUrl(LOCATION, [
        "included?filter_labels=include:urgent",
        "excluded?filter_labels=exclude:urgent",
      ]),
    );
    expect(counts.status, JSON.stringify(counts.data)).to.equal(HTTP_OK);
    expect(counts.data).to.deep.equal({ included: 1, excluded: 4 });
  });

  it("hands a bulk route the selected ids, or every row the filters match", async () => {
    const open = await list(client, "&filter_status=is:open");
    const [first] = open;
    const selected = await client.post(
      `${LOCATION}/mark-paid?ids=${defined(first)._id}`,
    );
    expect(parseBody(BulkIdsBody, selected).ids).to.deep.equal([
      defined(first)._id,
    ]);

    const matching = await client.post(
      `${LOCATION}/mark-paid?allMatching=true&filter_status=is:open&search=INV`,
    );
    expect(matching.status, JSON.stringify(matching.data)).to.equal(HTTP_OK);
    expect(parseBody(BulkIdsBody, matching).ids).to.have.length(2);
    expect(await list(client, "&filter_status=is:open")).to.deep.equal([]);
  });

  it("refuses the selected ids to a caller who may not list the rows", async () => {
    const [invoice] = await list(client);
    const member = await registerUser();
    const memberClient = authorizedClient(member.accessToken);
    const listed = await memberClient.get(`${LOCATION}/list`);
    expect(listed.status).to.equal(HTTP_FORBIDDEN);

    const selected = await memberClient.post(
      `${LOCATION}/mark-paid?ids=${defined(invoice)._id}`,
    );
    expect(selected.status, JSON.stringify(selected.data)).to.equal(
      HTTP_FORBIDDEN,
    );
  });

  it("finds a table's rows from a route outside its controller, under its list permission", async () => {
    const sorted = (ids: string[]) =>
      [...ids].sort((a, b) => a.localeCompare(b));
    const idOf = (invoice: Invoice) => invoice._id;
    const mine = await list(client, `&filter_ownerId=is:${userId}`);
    expect(mine).to.have.length(2);
    const matching = await client.post(
      `${BULK_LOCATION}/matching?allMatching=true&filter_ownerId=is:${userId}`,
    );
    expect(matching.status, JSON.stringify(matching.data)).to.equal(HTTP_OK);
    expect(sorted(parseBody(BulkIdsBody, matching).ids)).to.deep.equal(
      sorted(mine.map(idOf)),
    );

    const selected = await client.post(
      `${BULK_LOCATION}/matching?ids=${defined(mine[0])._id}`,
    );
    expect(parseBody(BulkIdsBody, selected).ids).to.deep.equal([
      defined(mine[0])._id,
    ]);

    const member = await registerUser();
    const refused = await authorizedClient(member.accessToken).post(
      `${BULK_LOCATION}/matching?allMatching=true`,
    );
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_FORBIDDEN,
    );
  });
});
