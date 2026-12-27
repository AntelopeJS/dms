import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Controller, Parameter } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
  ModifierKey,
} from "@antelopejs/interface-data-api/metadata";
import { Schema } from "@antelopejs/interface-database";
import {
  BasicDataModel,
  Field,
  LocalizationModifier,
  Localized,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Column, Exported } from "@antelopejs/interface-dms/base/table-view";
import { expect } from "chai";
import { parse } from "csv-parse/sync";
import { generateTableViewExport } from "../../implementations/dms-base/table-view";
import { getExporter } from "../../utils";
import { defined } from "../helpers/defined";
import { requestContextFixture } from "../helpers/request-context";
import { userFixture } from "../helpers/user-fixture";

const SCHEMA = "export-cells";
const TABLE = "export_cells";
const { PriceType, StringType } = DefaultDataTypes;

@RegisterTable(TABLE, SCHEMA)
class ExportedRow extends Table.with(LocalizationModifier) {
  @Field("string") declare reference: string;
  @Localized() @Field("string") declare title: string;
  @Field("string") declare currency: string;
  @Field("number") declare total: number;
}

class ExportedRowModel extends BasicDataModel(ExportedRow, TABLE) {}

class ExportedRowAPI extends DataController(
  ExportedRow,
  {},
  Controller("/export-cells"),
) {
  @ModelReference() @Model(ExportedRowModel) declare model: ExportedRowModel;

  @Parameter("x-content-language", "header")
  @ModifierKey(LocalizationModifier)
  declare language: string;

  @Listable()
  @Exported()
  @Column({ name: "Reference", type: new StringType() })
  @Access(AccessMode.ReadWrite)
  declare reference: string;

  @Listable()
  @Exported()
  @Column({ name: "Title", type: new StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;

  /** Listed and not exported: the amounts of the file still read it. */
  @Listable()
  @Column({ name: "Currency", type: new StringType() })
  @Access(AccessMode.ReadWrite)
  declare currency: string;

  @Listable()
  @Exported()
  @Column({
    name: "Total",
    type: new PriceType({ currencyFrom: { column: "currency" } }),
  })
  @Access(AccessMode.ReadWrite)
  declare total: number;
}

const context = requestContextFixture(new URL("http://localhost/export-cells"));
const user = userFixture({ _id: "export-cells" });

describe("[integration] what the cells of a table export hold", () => {
  let controller: ExportedRowAPI;
  let csv: string;

  before(async () => {
    await RegisterSchema(SCHEMA);
    controller = new ExportedRowAPI();
    controller.model = new ExportedRowModel(
      defined(Schema.get(SCHEMA)).instance(),
    );
    controller.language = "en";
    for (const [reference, currency] of [
      ["IN-EUROS", "EUR"],
      ["IN-YEN", "JPY"],
    ]) {
      const row = Object.assign(new ExportedRow(), {
        reference,
        currency,
        total: 1500,
      });
      row.localize("en");
      row.title = "Hello";
      row.localize("fr");
      row.title = "Bonjour";
      await controller.model.insert(row);
    }
    const folder = await mkdtemp(path.join(tmpdir(), "export-cells-"));
    const file = path.join(folder, "rows.csv");
    try {
      await generateTableViewExport({
        controller,
        ctx: context,
        listParams: { pluckMode: "export" },
        writer: getExporter("csv").createWriter(file),
        ids: undefined,
        user,
        reportProgress: async () => undefined,
      });
      csv = await readFile(file, "utf8");
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  const cellsOf = (reference: string) =>
    parse<Record<string, string>>(csv, { columns: true, bom: true }).find(
      (row) => row.reference === reference,
    );

  it("holds a localized value in the language of the request (fails when the locked value is written, an empty cell)", () => {
    expect(cellsOf("IN-EUROS")?.title).to.equal("Hello");
  });

  it("holds each amount in the currency of its row, when the file leaves the currency out (fails when every amount takes the column's own)", () => {
    expect(cellsOf("IN-EUROS")?.total).to.equal("15.00");
    expect(cellsOf("IN-YEN")?.total).to.equal("1500");
    expect(cellsOf("IN-YEN")).to.not.have.property("currency");
  });
});
