import { Controller } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { DataController } from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  type DataAPIMeta,
  type FieldData,
} from "@antelopejs/interface-data-api/metadata";
import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { Searchable } from "@antelopejs/interface-dms/base";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Column, TableView } from "@antelopejs/interface-dms/base/table-view";
import { keysReadingHiddenFields } from "@antelopejs/interface-dms/base/table-view/internal/hidden-fields";
import { TableViewMeta } from "@antelopejs/interface-dms/base/table-view/meta";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

@RegisterTable("hidden-fields-vault", CORE_SCHEMA_NAME)
class VaultEntry extends Table {
  @Field("string") declare label: string;
  @Field("string", { hiddenFromAi: true }) declare code: string;
}

@RegisterTable("hidden-fields-visible", CORE_SCHEMA_NAME)
class Visible extends Table {
  @Field("string") declare label: string;
  @Field("string") declare note: string;
}

type Model = DataAPIMeta["tableClass"];
type Fields = Record<string, FieldData>;

function keysOf(tableClass: Model, fields: Fields): string[] {
  return [...keysReadingHiddenFields({ tableClass, fields })].sort();
}

class VaultAPI extends DataController(
  VaultEntry,
  {},
  Controller("/api/hidden-fields-vault"),
) {
  @Column({ name: "Label", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare label: string;

  @Column({ name: "Code", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare code: string;
}

class VisibleAPI extends DataController(
  Visible,
  {},
  Controller("/api/hidden-fields-visible"),
) {
  @Column({ name: "Note", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare note: string;

  @Column({
    name: "Label",
    type: new DefaultDataTypes.StringType(),
    ai: false,
  })
  @Access(AccessMode.ReadWrite)
  declare label: string;
}

/** Two searches over the vault: one matches the hidden code, which no column serves. */
class SearchedVaultAPI extends DataController(
  VaultEntry,
  {},
  Controller("/api/hidden-fields-searched"),
) {
  @Searchable()
  @Column({ name: "Label", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare label: string;
}

class GuessableVaultAPI extends DataController(
  VaultEntry,
  {},
  Controller("/api/hidden-fields-guessable"),
) {
  @Column({ name: "Label", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare label: string;

  @Searchable()
  @Access(AccessMode.ReadOnly)
  declare code: string;
}

function searchOf(api: typeof SearchedVaultAPI | typeof GuessableVaultAPI) {
  const { options } = TableView(api, { realtime: false }).serializeSync();
  return { searchable: options?.searchable, byAi: options?.searchableByAi };
}

function columnsOf(api: typeof VaultAPI | typeof VisibleAPI) {
  const { columns } = GetMetadata(api, TableViewMeta).config;
  return Object.fromEntries(columns.map((column) => [column.id, column]));
}

describe("[unit] interfaces/dms-base — columns over a field its model hides from AI", () => {
  it("serializes ai: false on a column over a hidden field, with no ai option, and on no other (fails if buildTableConfig reads only options.ai)", () => {
    const columns = columnsOf(VaultAPI);
    expect(columns.code).to.have.property("ai", false);
    expect(columns.label).to.not.have.property("ai");
  });

  it("keeps ai: false of a column that sets it over a visible field, and leaves a visible one as it was (fails if the option stops being read)", () => {
    const columns = columnsOf(VisibleAPI);
    expect(columns.label).to.have.property("ai", false);
    expect(columns.note).to.not.have.property("ai");
  });

  it("tells an agent not to search a table whose search matches a hidden field no column serves, and leaves the members' search on (fails when the served search names no hidden field)", () => {
    expect(searchOf(GuessableVaultAPI)).to.deep.equal({
      searchable: true,
      byAi: false,
    });
    expect(searchOf(SearchedVaultAPI)).to.deep.equal({
      searchable: true,
      byAi: undefined,
    });
  });

  it("names a key whose own table field, or whose dbName, is hidden (fails if the dbName is ignored)", () => {
    expect(
      keysOf(VaultEntry, { code: {}, label: {}, alias: { dbName: "code" } }),
    ).to.deep.equal(["alias", "code"]);
  });

  it("names a key that lists a hidden database field among the ones it reads (fails if listable is ignored)", () => {
    expect(
      keysOf(VaultEntry, {
        summary: { listable: { list: ["label", "code"] } },
        title: { listable: { list: ["label"] } },
      }),
    ).to.deep.equal(["summary"]);
  });

  it("names nothing for a model that hides nothing, or that is absent (fails if a missing model throws or hides)", () => {
    expect(keysOf(Visible, { label: {}, note: {} })).to.deep.equal([]);
    expect(
      keysReadingHiddenFields({ tableClass: undefined, fields: { code: {} } }),
    ).to.have.length(0);
  });

  it("names a joined key whose remote field is hidden on the joined table, and not one whose remote field is shown (fails if joined is ignored)", () => {
    const joined = (remoteField: string): FieldData => ({
      joined: {
        table: "hidden-fields-vault",
        tableClass: VaultEntry,
        localKey: "vaultId",
        remoteField,
        remoteIndex: "_id",
      },
    });
    expect(
      keysOf(Visible, {
        vaultCode: joined("code"),
        vaultLabel: joined("label"),
      }),
    ).to.deep.equal(["vaultCode"]);
  });

  it("names a foreign key with no pluck, or whose pluck keeps a hidden field, and not one that plucks only shown fields (fails if foreign or pluck is ignored)", () => {
    const foreign = (pluck?: string[]): FieldData => ({
      foreign: ["hidden-fields-vault", VaultEntry, "_id", undefined, pluck],
    });
    expect(
      keysOf(Visible, {
        whole: foreign(),
        keepsCode: foreign(["label", "code"]),
        onlyLabel: foreign(["label"]),
      }),
    ).to.deep.equal(["keepsCode", "whole"]);
  });

  it("names a foreign key whose related row carries a @Joined field hidden on its joined table, though the target table hides nothing (fails if the target's joined fields are ignored)", () => {
    const foreign = (remoteField: string): FieldData => ({
      foreign: [
        "hidden-fields-visible",
        Visible,
        "_id",
        undefined,
        ["label", "vaultField"],
        undefined,
        [
          {
            name: "vaultField",
            table: "hidden-fields-vault",
            tableClass: VaultEntry,
            localKey: "vaultId",
            remoteField,
            remoteIndex: "_id",
          },
        ],
      ],
    });
    expect(
      keysOf(Visible, {
        joinsCode: foreign("code"),
        joinsLabel: foreign("label"),
      }),
    ).to.deep.equal(["joinsCode"]);
  });

  it("names no foreign key to a table that hides nothing (fails if every foreign key hides)", () => {
    expect(
      keysOf(VaultEntry, {
        link: { foreign: ["hidden-fields-visible", Visible] },
      }),
    ).to.deep.equal([]);
  });

  it("infers nothing for a computed field, which its column hides with ai: false (fails if a computed field is read as its key)", () => {
    expect(
      keysOf(VaultEntry, { code: { computed: { expr: () => "x" } } }),
    ).to.deep.equal([]);
  });
});
