import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Controller } from "@antelopejs/interface-api";
import {
  type DataControllerInstance,
  DataController,
} from "@antelopejs/interface-data-api";
import type { Parameters } from "@antelopejs/interface-data-api/components";
import {
  Access,
  AccessMode,
  Listable,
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
import {
  decimalAsMinorUnits,
  getExporter,
  minorUnitsAsDecimal,
} from "../../../../utils";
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
  @Field("number") declare misspelled: number;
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
    type: new DefaultDataTypes.PriceType({ currency: "jpy" }),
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
    name: "Misspelled currency",
    type: new DefaultDataTypes.PriceType({ unit: "minor", currency: "EURO" }),
  })
  @Access(AccessMode.ReadOnly)
  declare misspelled: number;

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

const YEN_TABLE = "export-money-yen-lines";
const MIXED_TABLE = "export-money-mixed-lines";

@RegisterTable(YEN_TABLE, SCHEMA)
class YenLine extends Table {
  @Field("number") declare position: number;
  @Field("string") declare code: string;
  @Field("number") declare amount: number;
}
class YenLineModel extends BasicDataModel(YenLine, YEN_TABLE) {}

@RegisterTable(MIXED_TABLE, SCHEMA)
class MixedLine extends Table {
  @Field("number") declare position: number;
  @Field("string") declare code: string;
  @Field("number") declare amount: number;
}
class MixedLineModel extends BasicDataModel(MixedLine, MIXED_TABLE) {}

const AMOUNT_FROM_CODE = new DefaultDataTypes.PriceType({
  unit: "minor",
  currencyFrom: { column: "code" },
});

class YenLineAPI extends DataController(
  YenLine,
  {},
  Controller("/export-money-yen-test"),
) {
  @ModelReference()
  @Model(YenLineModel)
  declare model: YenLineModel;

  @Exported()
  @Access(AccessMode.ReadOnly)
  declare position: number;

  @Exported()
  @Listable()
  @Column({ name: "Code", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadOnly)
  declare code: string;

  @Exported()
  @Column({ name: "Amount", type: AMOUNT_FROM_CODE })
  @Access(AccessMode.ReadOnly)
  declare amount: number;
}

class MixedLineAPI extends DataController(
  MixedLine,
  {},
  Controller("/export-money-mixed-test"),
) {
  @ModelReference()
  @Model(MixedLineModel)
  declare model: MixedLineModel;

  @Exported()
  @Access(AccessMode.ReadOnly)
  declare position: number;

  @Exported()
  @Listable()
  @Column({ name: "Code", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadOnly)
  declare code: string;

  @Exported()
  @Column({ name: "Amount", type: AMOUNT_FROM_CODE })
  @Access(AccessMode.ReadOnly)
  declare amount: number;
}

const yenController = new YenLineAPI();
const mixedController = new MixedLineAPI();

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
  "misspelled",
  "statedMajor",
  "plain",
];

async function exportedCsv(
  dir: string,
  exporting: DataControllerInstance = controller,
  ids?: string[],
): Promise<string[][]> {
  const filePath = path.join(dir, "lines.csv");
  const writer = getExporter("csv").createWriter(filePath);
  await generateTableViewExport({
    controller: exporting,
    ctx,
    listParams,
    writer,
    ids,
    user: USER,
    reportProgress: async () => {},
  });
  const text = readText(filePath).replace(BYTE_ORDER_MARK, "");
  return text
    .trim()
    .split("\n")
    .map((line) => line.split(","));
}

async function exportedAmounts(
  dir: string,
  exporting: DataControllerInstance,
  ids?: string[],
): Promise<string> {
  const [head, ...body] = await exportedCsv(dir, exporting, ids);
  const column = (head ?? []).indexOf("amount");
  return body.map((row) => row[column]).join(" ");
}

async function storedAfterImport(
  dir: string,
  exporting: DataControllerInstance,
): Promise<number[]> {
  const [head, ...body] = await exportedCsv(dir, exporting);
  const amount = (head ?? []).indexOf("amount");
  const code = (head ?? []).indexOf("code");
  return body.map((row) =>
    decimalAsMinorUnits(row[amount] ?? "", row[code] ?? ""),
  );
}

describe("[unit] implementations/dms-base/table-view — export of minor-unit prices", () => {
  let dir: string;
  let rows: string[][];
  let header: string[];
  let mixedIds: string[];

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
        misspelled: 1234,
        statedMajor: 12.34,
        plain: 1234,
      },
      {
        position: 1,
        eur: -5,
        yen: 0,
        dinar: 7,
        projectWide: 100,
        misspelled: 100,
        statedMajor: 0.5,
        plain: 7,
      },
      {
        position: 2,
        eur: 12.5,
        yen: 99999,
        dinar: 1000,
        projectWide: 1,
        misspelled: 1,
        statedMajor: 12.345,
        plain: 0,
      },
    ]);
    const yen = new YenLineModel(schema.instance());
    yenController.model = yen;
    await yen.insert([
      { position: 0, code: "JPY", amount: 1234 },
      { position: 1, code: "JPY", amount: 50 },
    ]);
    const mixed = new MixedLineModel(schema.instance());
    mixedController.model = mixed;
    mixedIds = await mixed.insert([
      { position: 0, code: "JPY", amount: 1234 },
      { position: 1, code: "USD", amount: 1234 },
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

  it("writes a minor price in the main unit of its currency, with that currency's decimals, a lower-case code included (fails when jpy falls back to the project's two decimals)", () => {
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

  it("reads a currency that is no ISO 4217 code as none, so the export still runs in the project's", () => {
    expect(cell(0, "misspelled")).to.equal("12.34");
    expect(cell(2, "misspelled")).to.equal("0.01");
  });

  it("leaves a major price, a plain number and a value that is no whole number of minor units as stored", () => {
    expect(cell(2, "eur")).to.equal("12.5");
    expect(cell(0, "statedMajor")).to.equal("12.34");
    expect(cell(2, "statedMajor")).to.equal("12.345");
    expect(cell(0, "plain")).to.equal("1234");
  });

  it("writes a currencyFrom column in the one currency its rows hold: 1234 is 1234 when every row holds JPY", async () => {
    expect(await exportedAmounts(dir, yenController)).to.equal("1234 50");
  });

  it("writes each row of a mixed currencyFrom column in its own row's currency: 1234 yen is 1234, 1234 cents is 12.34 (fails when the table shares one currency)", async () => {
    expect(await exportedAmounts(dir, mixedController)).to.equal("1234 12.34");
    expect(await storedAfterImport(dir, mixedController)).to.deep.equal([
      1234, 1234,
    ]);
  });

  it("reads the currency of a currencyFrom column over every row the table lists, so the yen row of a mixed table exported alone reads as the table shows it (fails when the export reads only the selected rows)", async () => {
    const dollarRow = mixedIds.slice(1);
    expect(await exportedAmounts(dir, mixedController, dollarRow)).to.equal(
      "12.34",
    );
    const yenRow = mixedIds.slice(0, 1);
    expect(await exportedAmounts(dir, mixedController, yenRow)).to.equal(
      "1234",
    );
  });

  it("shifts digits in the text, where 12.34 * 100 is 1233.9999999999998", () => {
    expect(minorUnitsAsDecimal(1234, "EUR")).to.equal("12.34");
    expect(minorUnitsAsDecimal(Number.MAX_SAFE_INTEGER, "EUR")).to.equal(
      "90071992547409.91",
    );
  });
});
