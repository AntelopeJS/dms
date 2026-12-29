import { Controller, HTTPResult, Parameter } from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
  ModifierKey,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Encrypted,
  EncryptionModifier,
  Field,
  LocalizationModifier,
  Localized,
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
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

export const AUDITED_NOTES_TABLE = "audited-notes";
export const AUDITED_NOTES_LOCATION = "/api/audited/notes";
export const AUDITED_NOTES_PAGE_TITLE = "Audited notes";
/** The status of a note its `get` route refuses to everyone, while the list still shows it. */
export const SEALED_STATUS = "sealed";
const HTTP_FORBIDDEN = 403;
const NOTE_SECRET_KEY = "audited-notes-test-key-32-bytes!";

@RegisterTable(AUDITED_NOTES_TABLE, CORE_SCHEMA_NAME)
export class AuditedNote extends Table.with(
  LocalizationModifier,
  EncryptionModifier,
) {
  @Localized() @Field("any") declare title: string;
  @Encrypted({ secretKey: NOTE_SECRET_KEY })
  @Field("string")
  declare secretNote?: string;
  @Field("string") declare status?: string;
  @Field("date") declare due?: Date;
  @Field("date") declare reviewOn?: Date;
  @Field("boolean") declare isArchived?: boolean;
}

class AuditedNoteModel extends BasicDataModel(
  AuditedNote,
  AUDITED_NOTES_TABLE,
) {}

@RegisterDataController()
export class AuditedNoteController extends DataController(
  AuditedNote,
  TableViewRoutes.All,
  Controller(AUDITED_NOTES_LOCATION),
) {
  @ModelReference()
  @Model(AuditedNoteModel)
  declare model: AuditedNoteModel;

  @Parameter("x-content-language", "header")
  @ModifierKey(LocalizationModifier)
  declare language: string;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Title", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;

  @Column({ name: "Secret note", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare secretNote: string;

  @Listable()
  @Column({ name: "Status", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare status: string;

  @Column({ name: "Due", type: new DefaultDataTypes.DateType() })
  @Access(AccessMode.ReadWrite)
  declare due: string;

  @Column({
    name: "Review on",
    type: new DefaultDataTypes.DateType({ dayOnly: true }),
  })
  @Access(AccessMode.ReadWrite)
  declare reviewOn: string;

  @ArchiveField()
  declare isArchived: boolean;
}

@RegisterPage()
export class AuditedNotesPage extends RootPageController("audited-notes", {
  displayName: AUDITED_NOTES_PAGE_TITLE,
}) {
  static content = TableView(AuditedNoteController, {
    realtime: false,
    labelKey: "title",
    archiveMode: true,
    rowActions: {
      add: true,
      edit: true,
      delete: true,
      archive: true,
      restore: true,
    },
    audit: { fields: "all" },
    guards: {
      get: (_ctx, { current }) => {
        if (current.status === SEALED_STATUS)
          throw new HTTPResult(HTTP_FORBIDDEN, "$test.note_sealed");
      },
    },
  });
}
