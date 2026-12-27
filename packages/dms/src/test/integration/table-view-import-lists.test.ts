import { Controller } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Column, Exported } from "@antelopejs/interface-dms/base/table-view";
import { expect } from "chai";
import { readImportRows } from "../../implementations/dms-base/table-view";
import { requestContextFixture } from "../helpers/request-context";
import { userFixture } from "../helpers/user-fixture";

const TABLE = "import_lists";
const { ArrayType, KeyValueType, NumberType, TagsType } = DefaultDataTypes;

@RegisterTable(TABLE, "import-lists")
class ImportedRow extends Table {
  @Field(["string"]) declare labels: string[];
  @Field("any") declare lines: { quantity: number }[];
  @Field("any") declare settings: Record<string, string>;
}

class ImportedRowModel extends BasicDataModel(ImportedRow, TABLE) {}

class ImportedRowAPI extends DataController(
  ImportedRow,
  {},
  Controller("/import-lists"),
) {
  @ModelReference() @Model(ImportedRowModel) declare model: ImportedRowModel;

  @Listable()
  @Exported()
  @Column({ name: "Labels", type: new TagsType() })
  @Access(AccessMode.ReadWrite)
  declare labels: string[];

  @Listable()
  @Exported()
  @Column({
    name: "Lines",
    type: new ArrayType({ of: { quantity: new NumberType() } }),
  })
  @Access(AccessMode.ReadWrite)
  declare lines: { quantity: number }[];

  @Listable()
  @Exported()
  @Column({ name: "Settings", type: new KeyValueType() })
  @Access(AccessMode.ReadWrite)
  declare settings: Record<string, string>;
}

const quoted = (json: string) => `"${json.replaceAll('"', '""')}"`;

describe("[integration] a table import of lists and settings", () => {
  it("reads back the JSON an export writes (fails when it is kept as a text)", async () => {
    const row = {
      labels: ["x", "y"],
      lines: [{ quantity: 2 }],
      settings: { REGION: "eu" },
    };
    const cells = Object.values(row).map((value) =>
      quoted(JSON.stringify(value)),
    );
    const csv = `labels,lines,settings\r\n${cells.join(",")}\r\n`;

    const { rows, refusals } = await readImportRows(
      new ImportedRowAPI(),
      requestContextFixture(new URL("http://localhost/import-lists")),
      Buffer.from(csv),
      userFixture({ _id: "import-lists" }),
    );

    expect(refusals).to.deep.equal([]);
    expect(rows.map(({ body }) => body)).to.deep.equal([row]);
  });
});
