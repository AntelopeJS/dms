import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Controller } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
import type { Parameters } from "@antelopejs/interface-data-api/components";
import {
  Access,
  AccessMode,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import { Schema } from "@antelopejs/interface-database";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Column, Exported } from "@antelopejs/interface-dms/base/table-view";
import { expect } from "chai";
import { generateTableViewExport } from "../../../../implementations/dms-base/table-view";
import { getExporter } from "../../../../utils";
import { minorUnitsAsDecimal } from "../../../../utils/money";
import { requestContextFixture } from "../../../helpers/request-context";
import { userFixture } from "../../../helpers/user-fixture";
import { readText } from "../../../helpers/files";

const SCHEMA = "export-money-test";
const TABLE = "export-money-lines";
const USER = userFixture({ _id: "export-money-user" });
const ctx = requestContextFixture(new URL("http://localhost/export"));
const BYTE_ORDER_MARK = "﻿";

@RegisterTable(TABLE, SCHEMA)
class Line extends Table {
  @Field("number") declare position: number;
  @Field("number") declare eur: number;
  @Field("number") declare yen: number;
  @Field("number") declare dinar: number;
  @Field("number") declare projectWide: number;
  @Field("number") declare statedMajor: number;
  @Field("number") declare plain: number;
}
class LineModel extends BasicDataModel(Line, TABLE) {}

class LineAPI extends DataController(
  Line,
  {},
  Controller("/export-money-test"),
) {
  @ModelReference()
  @Model(LineModel)
  declare model: LineModel;

  @Exported()
  @Access(AccessMode.ReadOnly)
  declare position: number;

  @Exported()
  @Column({
    name: "EUR",
    type: new DefaultDataTypes.PriceType({ unit: "minor", currency: "EUR" }),
  })
  @Access(AccessMode.ReadOnly)
  declare eur: number;

  @Exported()
  @Column({
    name: "JPY",
    type: new DefaultDataTypes.PriceType({ currency: "JPY" }),
  })
  @Access(AccessMode.ReadOnly)
  declare yen: number;

  @Exported()
  @Column({
    name: "KWD",
    type: new DefaultDataTypes.PriceType({ currency: "KWD" }),
  })
  @Access(AccessMode.ReadOnly)
  declare dinar: number;

  @Exported()
  @Column({
    name: "Project currency",
    type: new DefaultDataTypes.PriceType({ unit: "minor" }),
  })
  @Access(AccessMode.ReadOnly)
  declare projectWide: number;

  @Exported()
  @Column({
    name: "Major",
    type: new DefaultDataTypes.PriceType({ unit: "major", currency: "EUR" }),
  })
  @Access(AccessMode.ReadOnly)
  declare statedMajor: number;

  @Exported()
  @Column({ name: "Plain", type: new DefaultDataTypes.NumberType() })
  @Access(AccessMode.ReadOnly)
  declare plain: number;
}

const controller = new LineAPI();
const listParams: Parameters.ListParameters = {
  pluckMode: "export",
  sortKey: "position",
  sortDirection: "asc",
};

const HEADERS = [
  "position",
  "eur",
  "yen",
  "dinar",
  "projectWide",
  "statedMajor",
  "plain",
];

async function exportedCsv(dir: string): Promise<string[][]> {
  const filePath = path.join(dir, "lines.csv");
  const writer = getExporter("csv").createWriter(filePath);
  await generateTableViewExport({
    controller,
    ctx,
    listParams,
    writer,
    ids: undefined,
    user: USER,
    reportProgress: async () => {},
  });
  const text = readText(filePath).replace(BYTE_ORDER_MARK, "");
  return text
    .trim()
    .split("\n")
    .map((line) => line.split(","));
}

describe("[unit] implementations/dms-base/table-view — export of minor-unit prices", () => {
  let dir: string;
  let rows: string[][];
  let header: string[];

  before(async () => {
    await RegisterSchema(SCHEMA);
    const schema = Schema.get(SCHEMA);
    if (!schema) throw new Error("Missing test schema");
    const model = new LineModel(schema.instance());
    controller.model = model;
    await model.insert([
      {
        position: 0,
        eur: 1234,
        yen: 1234,
        dinar: 1234,
        projectWide: 1234,
        statedMajor: 12.34,
        plain: 1234,
      },
      {
        position: 1,
        eur: -5,
        yen: 0,
        dinar: 7,
        projectWide: 100,
        statedMajor: 0.5,
        plain: 7,
      },
      {
        position: 2,
        eur: 12.5,
        yen: 99999,
        dinar: 1000,
        projectWide: 1,
        statedMajor: 12.345,
        plain: 0,
      },
    ]);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dms-export-money-"));
    const [first, ...body] = await exportedCsv(dir);
    header = first ?? [];
    rows = body;
  });

  after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const cell = (row: number, column: string): string | undefined =>
    rows[row]?.[header.indexOf(column)];

  it("keeps every column in the export", () => {
    expect([...header].sort()).to.deep.equal([...HEADERS].sort());
  });

  it("writes a minor price in the main unit of its currency, with that currency's decimals", () => {
    expect(cell(0, "eur")).to.equal("12.34");
    expect(cell(0, "yen")).to.equal("1234");
    expect(cell(0, "dinar")).to.equal("1.234");
  });

  it("pads a small amount and keeps the sign of a negative one", () => {
    expect(cell(1, "eur")).to.equal("-0.05");
    expect(cell(1, "yen")).to.equal("0");
    expect(cell(1, "dinar")).to.equal("0.007");
    expect(cell(2, "dinar")).to.equal("1.000");
    expect(cell(2, "yen")).to.equal("99999");
  });

  it("writes a column without a currency in the project's, EUR by default", () => {
    expect(cell(0, "projectWide")).to.equal("12.34");
    expect(cell(2, "projectWide")).to.equal("0.01");
  });

  it("leaves a major price and a plain number as stored", () => {
    expect(cell(0, "statedMajor")).to.equal("12.34");
    expect(cell(2, "statedMajor")).to.equal("12.345");
    expect(cell(0, "plain")).to.equal("1234");
  });

  it("leaves a stored value that is no whole number of minor units as stored", () => {
    expect(cell(2, "eur")).to.equal("12.5");
  });

  it("shifts digits in the text, where 12.34 * 100 is 1233.9999999999998", () => {
    expect(minorUnitsAsDecimal(1234, "EUR")).to.equal("12.34");
    expect(minorUnitsAsDecimal(Number.MAX_SAFE_INTEGER, "EUR")).to.equal(
      "90071992547409.91",
    );
  });
});
