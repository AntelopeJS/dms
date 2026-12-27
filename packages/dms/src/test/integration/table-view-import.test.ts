import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db/models";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { authorizedClient, registerUser } from "../helpers/auth";
import { countRawDocuments, resetDatabase } from "../helpers/db";
import { parseBody } from "../helpers/parse-body";
import {
  BY_REFERENCE_LOCATION,
  LOCKED_REFERENCE,
} from "../attachment-host/import";

const LOCATION = "/api/import/orders";
const COLLECTION = "import-orders";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const POLL_ATTEMPTS = 50;
const POLL_INTERVAL_MS = 100;
const BOM = "﻿";
const REFUSAL_PREFIX = "$dms.refusals.table.";
const MAX_ROWS = 1000;

const SEEDED_ROWS = [
  {
    reference: "ORD-1",
    note: 'Fragile, "handle" with care\nsecond line',
    quantity: 3,
    paid: true,
    status: "open",
    labels: ["urgent", "export"],
    dueAt: "2026-03-04T10:15:30.000Z",
    period: { start: "2026-01-01", end: "2026-01-31" },
    currency: "EUR",
    total: 1234,
    legacy: 12.5,
    fee: 99,
  },
  {
    reference: "ORD-2",
    note: "Zoë – café",
    quantity: 0,
    paid: false,
    status: "paid",
    currency: "EUR",
    total: 1,
    legacy: 0,
    fee: 1500,
  },
  { reference: "ORD-3" },
];

const StartBody = z.object({ jobId: z.string() });
const StatusBody = z.object({ status: z.string() });
const Listed = z.object({
  total: z.number(),
  results: z.array(z.object({ _id: z.string() })),
});
const Created = z.object({ created: z.number(), ids: z.array(z.string()) });
const Refused = z.object({
  message: z.string(),
  params: z.object({ count: z.number() }),
  refusals: z.array(
    z.object({
      row: z.number(),
      column: z.string().optional(),
      reason: z.string(),
      params: z
        .record(z.string(), z.union([z.string(), z.number()]))
        .optional(),
    }),
  ),
});

let owner: AxiosInstance;

const refusalKey = (name: string) => `${REFUSAL_PREFIX}${name}`;

async function listAll() {
  const response = await owner.get(`${LOCATION}/list`, {
    params: { limit: 100 },
  });
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return parseBody(Listed, response);
}

async function emptyTable(): Promise<void> {
  const { results } = await listAll();
  if (results.length === 0) return;
  const ids = results.map((row) => `id=${row._id}`).join("&");
  const deleted = await owner.delete(`${LOCATION}/delete?${ids}`);
  expect(deleted.status, JSON.stringify(deleted.data)).to.equal(HTTP_OK);
  expect((await listAll()).total).to.equal(0);
}

async function seed(rows: readonly object[]): Promise<void> {
  for (const row of rows) {
    const created = await owner.post(`${LOCATION}/new`, row);
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  }
}

async function exportCsv(): Promise<string> {
  const started = await owner.get(`${LOCATION}/export/start`, {
    params: { format: "csv" },
  });
  expect(started.status, JSON.stringify(started.data)).to.equal(HTTP_OK);
  const { jobId } = parseBody(StartBody, started);
  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
    const status = await owner.get(`${LOCATION}/export/status/${jobId}`);
    const { status: state } = parseBody(StatusBody, status);
    if (state === "completed") {
      const file = await owner.get<string>(
        `${LOCATION}/export/download/${jobId}`,
        { responseType: "text" },
      );
      expect(file.status).to.equal(HTTP_OK);
      return file.data;
    }
    expect(state).to.equal("pending");
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error("The export never completed");
}

/** The exported rows by reference, without the ids a re-import renews. */
function exportedRows(csv: string): Record<string, string>[] {
  const rows: Record<string, string>[] = parse(csv, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
  });
  return rows
    .map(({ _id: _renewed, ...row }) => row)
    .sort((a, b) => (a.reference ?? "").localeCompare(b.reference ?? ""));
}

const importCsv = (client: AxiosInstance, csv: string, location = LOCATION) =>
  client.post(`${location}/import`, csv, {
    headers: { "Content-Type": "text/csv" },
    validateStatus: () => true,
  });

const storedWith = (filter: Record<string, string | number>) =>
  countRawDocuments(COLLECTION, filter);

describe("[integration] table view import", () => {
  before(async () => {
    await resetDatabase();
    owner = authorizedClient((await registerUser({ owner: true })).accessToken);
    await seed([{ reference: "WARM-UP" }]);
  });

  beforeEach(emptyTable);

  roundTripCases();
  moneyCases();
  refusalCases();
  lineCases();
  accessCases();
});

function roundTripCases(): void {
  it("gives back, in every exported column, the rows an export wrote: a reader that misreads a boolean, a date, a JSON cell, a quoted line break or the BOM does not", async () => {
    await seed(SEEDED_ROWS);
    const exported = await exportCsv();
    expect(exportedRows(exported)).to.have.length(SEEDED_ROWS.length);
    await emptyTable();

    const imported = await importCsv(owner, `${BOM}${exported}`);
    expect(imported.status, JSON.stringify(imported.data)).to.equal(HTTP_OK);
    const { created, ids } = parseBody(Created, imported);
    expect(created).to.equal(SEEDED_ROWS.length);
    expect(ids).to.have.length(SEEDED_ROWS.length);

    expect(exportedRows(await exportCsv())).to.deep.equal(
      exportedRows(exported),
    );
  });

  it("gives back a note that starts like a formula, written so that a spreadsheet reads it as text: an export that leaves it bare, or an import that keeps the apostrophe, does not", async () => {
    const notes = ["=1+1", "'=1+1", "-12.34", "'tis", "@here", "+a"];
    await seed(
      notes.map((note, index) => ({ reference: `ORD-${index}`, note })),
    );
    const exported = await exportCsv();
    expect(exportedRows(exported).map(({ note }) => note)).to.deep.equal([
      "'=1+1",
      "''=1+1",
      "-12.34",
      "'tis",
      "'@here",
      "'+a",
    ]);
    await emptyTable();

    const imported = await importCsv(owner, exported);
    expect(imported.status, JSON.stringify(imported.data)).to.equal(HTTP_OK);
    for (const note of notes) {
      expect(await storedWith({ note }), note).to.equal(1);
    }
  });
}

function moneyCases(): void {
  it("stores a minor price column's 12.34 as 1234 and a major one as written: a float multiply, or a store of the text, does not", async () => {
    const csv = [
      "reference,currency,total,legacy,fee",
      "P-1,EUR,12.34,12.5,1.15",
      "P-2,JPY,0.29,3,1500",
    ].join("\n");
    const imported = await importCsv(owner, csv);
    expect(imported.status, JSON.stringify(imported.data)).to.equal(HTTP_OK);

    expect(
      await storedWith({
        reference: "P-1",
        total: 1234,
        legacy: 12.5,
        fee: 115,
      }),
    ).to.equal(1);
    expect(
      await storedWith({ reference: "P-2", total: 29, legacy: 3, fee: 1500 }),
    ).to.equal(1);
  });

  it("refuses 12.345 in a minor price column, naming its row and column, and stores none of the file's rows: one that rounds, or stores the valid rows before it, does not", async () => {
    const csv = ["reference,total", "GOOD-1,12.34", "BAD-1,12.345"].join("\n");
    const refused = await importCsv(owner, csv);
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
    expect(parseBody(Refused, refused)).to.deep.equal({
      message: refusalKey("import_refused"),
      params: { count: 1 },
      refusals: [
        {
          row: 3,
          column: "total",
          reason: refusalKey("import_too_many_decimals"),
          params: { currency: "EUR", decimals: 2 },
        },
      ],
    });
    expect((await listAll()).total).to.equal(0);
    expect(await storedWith({ reference: "GOOD-1" })).to.equal(0);
  });

  it("reads a currencyFrom column in its own row's currency: JPY has no decimals, so 12.5 is refused there and stored as 1250 in EUR", async () => {
    const csv = [
      "reference,currency,fee",
      "EUR-ROW,EUR,12.5",
      "JPY-ROW,JPY,12.5",
    ].join("\n");
    const refused = await importCsv(owner, csv);
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
    expect(parseBody(Refused, refused).refusals).to.deep.equal([
      {
        row: 3,
        column: "fee",
        reason: refusalKey("import_too_many_decimals"),
        params: { currency: "JPY", decimals: 0 },
      },
    ]);

    const accepted = await importCsv(
      owner,
      ["reference,currency,fee", "EUR-ROW,EUR,12.5"].join("\n"),
    );
    expect(accepted.status, JSON.stringify(accepted.data)).to.equal(HTTP_OK);
    expect(await storedWith({ reference: "EUR-ROW", fee: 1250 })).to.equal(1);
  });
}

function refusalCases(): void {
  it("names every refused row, column and reason in one answer: an import that stops at the first refused row, or checks only the types, does not", async () => {
    const csv = [
      "reference,status,quantity",
      ",open,1",
      "B-1,bogus,1",
      "B-2,open,abc",
      "OK-1,paid,2",
    ].join("\n");
    const refused = await importCsv(owner, csv);
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
    const body = parseBody(Refused, refused);
    expect(body.params.count).to.equal(3);
    expect(body.refusals).to.deep.equal([
      {
        row: 2,
        column: "reference",
        reason: refusalKey("import_missing_mandatory"),
      },
      { row: 3, column: "status", reason: refusalKey("import_invalid_value") },
      {
        row: 4,
        column: "quantity",
        reason: refusalKey("import_not_a_number"),
      },
    ]);
    expect((await listAll()).total).to.equal(0);
  });

  it("strips only a leading byte order mark: a file with none keeps the one inside a cell in its value", async () => {
    const imported = await importCsv(owner, `reference,note\nBOM-1,a${BOM}b`);
    expect(imported.status, JSON.stringify(imported.data)).to.equal(HTTP_OK);
    expect(await storedWith({ reference: "BOM-1", note: `a${BOM}b` })).to.equal(
      1,
    );
  });

  it("refuses a header that names no exported column, a repeated one and a short line, on the line they sit on", async () => {
    const unknown = await importCsv(owner, "reference,bogus\nA,1");
    expect(parseBody(Refused, unknown).refusals).to.deep.equal([
      { row: 1, column: "bogus", reason: refusalKey("import_unknown_column") },
    ]);

    const repeated = await importCsv(owner, "reference,note,reference\nA,x,B");
    expect(parseBody(Refused, repeated).refusals).to.deep.equal([
      {
        row: 1,
        column: "reference",
        reason: refusalKey("import_duplicate_column"),
      },
    ]);

    const ragged = await importCsv(owner, "reference,note\nA,x\nB,y,z");
    expect(parseBody(Refused, ragged).refusals).to.deep.equal([
      { row: 3, reason: refusalKey("import_malformed_csv") },
    ]);
    expect((await listAll()).total).to.equal(0);
  });

  it("refuses a file of more than 1,000 rows whole, at the first row over the cap", async () => {
    const lines = ["reference"];
    for (let row = 0; row <= MAX_ROWS; row++) lines.push(`BULK-${row}`);
    const refused = await importCsv(owner, lines.join("\n"));
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
    expect(parseBody(Refused, refused).refusals).to.deep.equal([
      {
        row: MAX_ROWS + 2,
        reason: refusalKey("import_too_many_rows"),
        params: { max: MAX_ROWS },
      },
    ]);
    expect((await listAll()).total).to.equal(0);
  });

  it("deletes the rows it already created when a later row is refused where the row is written, and names that row: an import that keeps them does not", async () => {
    const csv = [
      "reference,quantity",
      "KEEP-1,1",
      "KEEP-2,2",
      `${LOCKED_REFERENCE},3`,
    ].join("\n");
    const refused = await importCsv(owner, csv);
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
    expect(parseBody(Refused, refused).refusals).to.deep.equal([
      {
        row: 4,
        reason: refusalKey("edit_not_allowed"),
      },
    ]);
    expect((await listAll()).total).to.equal(0);
    expect(await storedWith({ reference: "KEEP-1" })).to.equal(0);
  });

  it("deletes only the rows it created when a later row is refused: an import that deletes by a row id value two rows share takes the older row too", async () => {
    await seed([{ reference: "SHARED", note: "older" }]);
    const refused = await importCsv(
      owner,
      ["reference", "SHARED", LOCKED_REFERENCE].join("\n"),
      BY_REFERENCE_LOCATION,
    );
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
    expect(await storedWith({ reference: "SHARED" })).to.equal(1);
    expect(await storedWith({ reference: "SHARED", note: "older" })).to.equal(
      1,
    );
  });
}

function lineCases(): void {
  it("names the line of a bad cell after a cell that holds a line break, whichever kind (fails when a CRLF in a cell counts as two lines)", async () => {
    for (const lineBreak of ["\n", "\r\n"]) {
      const refused = await importCsv(
        owner,
        `reference,note,quantity\r\nA,"x${lineBreak}y",1\r\n\r\nB,z,abc\r\n`,
      );
      expect(parseBody(Refused, refused).refusals).to.deep.equal([
        {
          row: 5,
          column: "quantity",
          reason: refusalKey("import_not_a_number"),
        },
      ]);
    }
  });
}

function accessCases(): void {
  it("refuses a member who may list the table but not add to it, and stores nothing: an import gated on the list permission does not", async () => {
    const [roleId] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
      name: "Lists orders",
      permissions: [
        "import-orders",
        "import-orders.content",
        "import-orders.content.list",
      ],
    });
    const member = authorizedClient(
      (await registerUser({ roles_ids: [roleId] })).accessToken,
    );
    const listed = await member.get(`${LOCATION}/list`);
    expect(listed.status, JSON.stringify(listed.data)).to.equal(HTTP_OK);

    const refused = await importCsv(member, "reference\nSNEAK-1");
    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_FORBIDDEN,
    );
    expect((await listAll()).total).to.equal(0);
  });
}
