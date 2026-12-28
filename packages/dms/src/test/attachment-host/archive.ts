import { Controller } from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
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
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  ArchiveField,
  Column,
  Select,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

const TABLE = "archive-notes";

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
export class ArchiveNote extends Table {
  @Field("string") declare title: string;
  @Field(["string"]) declare labels?: string[];
  @Field(["string"]) declare topics?: string[];
  @Field("string") declare postcode?: string;
  @Field("string") declare phone?: string;
  @Field("string") declare grade?: string;
  @Field("number") declare floor?: number;
  @Field("boolean") declare isArchived?: boolean;
}

export class ArchiveNoteModel extends BasicDataModel(ArchiveNote, TABLE) {}

@RegisterDataController()
export class ArchiveNoteController extends DataController(
  ArchiveNote,
  TableViewRoutes.All,
  Controller("/api/archive/notes"),
) {
  @ModelReference()
  @Model(ArchiveNoteModel)
  declare model: ArchiveNoteModel;

  @Listable()
  @Select()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Select()
  @Column({ name: "Title", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;

  @Listable()
  @Column({
    name: "Labels",
    type: new DefaultDataTypes.TagsType(),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare labels: string[];

  @Listable()
  @Column({
    name: "Topics",
    type: new DefaultDataTypes.SelectType({
      multiple: true,
      items: [
        { value: "grid", label: "Grid" },
        { value: "solar", label: "Solar" },
        { value: "2024", label: "2024" },
      ],
    }),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare topics: string[];

  @Listable()
  @Column({
    name: "Postcode",
    type: new DefaultDataTypes.StringType(),
    filterable: true,
  })
  @Access(AccessMode.ReadOnly)
  declare postcode: string;

  @Listable()
  @Column({
    name: "Phone",
    type: new DefaultDataTypes.PhoneType(),
    filterable: true,
  })
  @Access(AccessMode.ReadOnly)
  declare phone: string;

  @Listable()
  @Column({
    name: "Grade",
    type: new DefaultDataTypes.SelectType({
      items: [
        { value: "1", label: "First" },
        { value: "2", label: "Second" },
      ],
    }),
    filterable: true,
  })
  @Access(AccessMode.ReadOnly)
  declare grade: string;

  /** A choice drawn over a column of numbers. */
  @Listable()
  @Column({
    name: "Floor",
    type: new DefaultDataTypes.SelectType({
      items: [
        { value: 1, label: "Ground" },
        { value: 2, label: "Upper" },
      ],
    }),
    filterable: true,
  })
  @Access(AccessMode.ReadOnly)
  declare floor: number;

  @ArchiveField()
  declare isArchived: boolean;
}

@RegisterPage()
export class ArchiveNotesPage extends RootPageController("archive-notes", {
  displayName: "Notes",
}) {
  static content = TableView(ArchiveNoteController, {
    realtime: false,
    archiveMode: true,
    rowActions: { add: true },
    guards: {
      delete: () => undefined,
      archive: () => undefined,
      restore: () => undefined,
    },
  });
}
