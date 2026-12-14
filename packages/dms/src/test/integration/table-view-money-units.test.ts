import type { JsonValue } from "@antelopejs/interface-dms/base/types";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { authorizedClient, registerUser } from "../helpers/auth";
import { countRawDocuments, resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { parseBody } from "../helpers/parse-body";
import { ownValue } from "../../utils/own-value";

const LOCATION = "/api/money/invoices";
const COLLECTION = "money-invoices";
const SLUG = "/money-invoices";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;

interface Invoice {
  _id: string;
  title: string;
  total: number;
  legacy: number;
}

const ROWS = [
  { title: "Alpha", total: 1234, legacy: 12.34 },
  { title: "Bravo", total: 1, legacy: 0.5 },
  { title: "Charlie", total: 99999, legacy: 99.99 },
  { title: "Delta", total: 20, legacy: 7 },
];

const INTEGER_TOTAL = 1234 + 1 + 99999 + 20;
const DECIMAL_TOTAL = 12.34 + 0.5 + 99.99 + 7;
const DECIMAL_TOLERANCE = 1e-9;

const Layout = z.object({
  components: z.object({
    content: z.object({
      options: z.object({
        columns: z.array(
          z.object({
            id: z.string(),
            type: z.object({
              inputComponent: z.object({
                options: z
                  .object({
                    unit: z.string(),
                    currency: z.string(),
                    step: z.number(),
                  })
                  .partial()
                  .optional(),
              }),
            }),
          }),
        ),
        footer: z.object({
          summary: z.array(z.object({ id: z.string(), label: z.string() })),
        }),
      }),
    }),
  }),
});

const SavedDocument = z.object({ _id: z.string() });

let client: AxiosInstance;
let layout: z.infer<typeof Layout>;
let totalSummary: string;
let legacySummary: string;

const list = async (query = ""): Promise<Invoice[]> => {
  const response = await client.get<{ results: Invoice[] }>(
    `${LOCATION}/list?limit=50${query}`,
  );
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return response.data.results;
};
const titles = (rows: Invoice[]) => rows.map((row) => row.title);
const save = (body: JsonValue) =>
  client.post(`${LOCATION}/new`, body, { validateStatus: () => true });
const input = (column: string) =>
  layout.components.content.options.columns.find((entry) => entry.id === column)
    ?.type.inputComponent.options;
const summary = async (id: string, query = ""): Promise<number> => {
  const response = await client.get<Record<string, number>>(
    `${LOCATION}/summary?ids=${id}${query}`,
  );
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return defined(ownValue(response.data, id));
};

async function seed(): Promise<void> {
  await resetDatabase();
  const owner = await registerUser({ owner: true });
  client = authorizedClient(owner.accessToken);
  for (const row of ROWS) {
    const created = await save(row);
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  }
  const served = await client.get("/dms/pagelayout", {
    params: { slug: SLUG },
  });
  expect(served.status, JSON.stringify(served.data)).to.equal(HTTP_OK);
  layout = parseBody(Layout, served);
  const { summary: summaries } = layout.components.content.options.footer;
  totalSummary = defined(summaries.find((entry) => entry.label === "Total")).id;
  legacySummary = defined(
    summaries.find((entry) => entry.label === "Legacy"),
  ).id;
}

describe("[integration] table view money columns", () => {
  before(seed);

  describe("a price that leaves its unit out", () => {
    minorCases();
  });
  describe("a price that states unit major", () => {
    majorCases();
  });
});

function minorCases(): void {
  it("answers the stored integer, and serves a column type that carries the unit and the currency", async () => {
    const rows = await list();
    expect(
      rows.find((row) => row.title === "Alpha")?.total,
      "raw minor units",
    ).to.equal(1234);
    expect(input("total")).to.deep.include({
      unit: "minor",
      currency: "EUR",
      step: 1,
    });
  });

  it("filters in minor units", async () => {
    expect(
      titles(await list("&filter_total=greater_than:1000")),
    ).to.have.members(["Alpha", "Charlie"]);
    expect(titles(await list("&filter_total=is:1234"))).to.deep.equal([
      "Alpha",
    ]);
  });

  it("sorts by the integers, not by their text", async () => {
    const ascending = await list("&sortKey=total&sortDirection=asc");
    expect(ascending.map((row) => row.total)).to.deep.equal([
      1, 20, 1234, 99999,
    ]);
    const descending = await list("&sortKey=total&sortDirection=desc");
    expect(descending.map((row) => row.total)).to.deep.equal([
      99999, 1234, 20, 1,
    ]);
  });

  it("sums the integers exactly in the footer, over every row and over the filtered ones", async () => {
    expect(await summary(totalSummary)).to.equal(INTEGER_TOTAL);
    expect(
      await summary(totalSummary, "&filter_total=greater_than:20"),
    ).to.equal(1234 + 99999);
  });

  it("stores an integer sent to new and to edit", async () => {
    const created = await save({ title: "Echo", total: 1234 });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const { _id: id } = parseBody(SavedDocument, created);
    expect(
      await countRawDocuments(COLLECTION, { title: "Echo", total: 1234 }),
    ).to.equal(1);

    const edited = await client.put(`${LOCATION}/edit?id=${id}`, {
      total: 5600,
    });
    expect(edited.status, JSON.stringify(edited.data)).to.equal(HTTP_OK);
    expect(
      await countRawDocuments(COLLECTION, { title: "Echo", total: 5600 }),
    ).to.equal(1);
  });

  it("refuses a fraction of a minor unit on new and on edit, naming the column", async () => {
    const refused = await save({ title: "Foxtrot", total: 1234.5 });
    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(refused.data).to.deep.equal({
      code: "invalid_field_types",
      fields: ["total"],
      messages: { total: "$dms.field_errors.too_many_decimals" },
    });
    expect(await countRawDocuments(COLLECTION, { title: "Foxtrot" })).to.equal(
      0,
    );

    const [alpha] = await list("&filter_total=is:1234");
    const editRefused = await client.put(
      `${LOCATION}/edit?id=${defined(alpha)._id}`,
      { total: 1234.5 },
      { validateStatus: () => true },
    );
    expect(editRefused.status).to.equal(HTTP_BAD_REQUEST);
    expect(editRefused.data).to.deep.equal({
      code: "invalid_field_types",
      fields: ["total"],
      messages: { total: "$dms.field_errors.too_many_decimals" },
    });
  });
}

function majorCases(): void {
  it("serves a column type that carries the unit, the currency and the cent step", () => {
    expect(input("legacy")).to.deep.include({
      unit: "major",
      currency: "EUR",
      step: 0.01,
    });
  });

  it("accepts 12.34 and 12.345, as before", async () => {
    for (const legacy of [12.34, 12.345]) {
      const created = await save({ title: `Major ${legacy}`, legacy });
      expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
      expect(
        await countRawDocuments(COLLECTION, {
          title: `Major ${legacy}`,
          legacy,
        }),
      ).to.equal(1);
    }
  });

  it("filters, sorts and sums decimals", async () => {
    expect(titles(await list("&filter_legacy=is:12.34"))).to.deep.equal([
      "Alpha",
      "Major 12.34",
    ]);
    expect(titles(await list("&filter_legacy=greater_than:50"))).to.deep.equal([
      "Charlie",
    ]);
    const sorted = (await list("&sortKey=legacy&sortDirection=asc"))
      .map((row) => row.legacy)
      .filter((legacy) => legacy !== null);
    expect(sorted).to.deep.equal([0.5, 7, 12.34, 12.34, 12.345, 99.99]);
    expect(await summary(legacySummary)).to.be.closeTo(
      DECIMAL_TOTAL + 12.34 + 12.345,
      DECIMAL_TOLERANCE,
    );
  });
}
