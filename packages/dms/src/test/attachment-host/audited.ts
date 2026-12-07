import { Controller, JSONBody, Post } from "@antelopejs/interface-api";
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
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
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
import { z } from "zod";

export const AUDITED_CONTACTS_TABLE = "audited-contacts";
export const AUDITED_CONTACTS_LOCATION = "/api/audited/contacts";
export const AUDITED_CONTACTS_WRITES = "/api/audited/contacts-writes";
/** The name of a contact the row rules refuse to delete or archive. */
export const AUDITED_LOCKED_NAME = "Locked";

@RegisterTable(AUDITED_CONTACTS_TABLE, CORE_SCHEMA_NAME)
export class AuditedContact extends Table {
  @Field("string") declare name: string;
  @Field("string") declare email?: string;
  @Field("string") declare apiKey?: string;
  @Field("boolean") declare isArchived?: boolean;
}

export class AuditedContactModel extends BasicDataModel(
  AuditedContact,
  AUDITED_CONTACTS_TABLE,
) {}

@RegisterDataController()
export class AuditedContactController extends DataController(
  AuditedContact,
  TableViewRoutes.All,
  Controller(AUDITED_CONTACTS_LOCATION),
) {
  @ModelReference()
  @Model(AuditedContactModel)
  declare model: AuditedContactModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;

  @Listable()
  @Column({ name: "Email", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare email: string;

  @Column({ name: "API key", type: new DefaultDataTypes.SecretType() })
  @Access(AccessMode.ReadWrite)
  declare apiKey: string;

  @ArchiveField()
  declare isArchived: boolean;
}

@RegisterPage()
export class AuditedContactsPage extends RootPageController(
  "audited-contacts",
  { displayName: "Audited contacts" },
) {
  static content = TableView(AuditedContactController, {
    realtime: false,
    archiveMode: true,
    rowActions: {
      add: true,
      delete: { rule: { field: "name", notEquals: AUDITED_LOCKED_NAME } },
      archive: { rule: { field: "name", notEquals: AUDITED_LOCKED_NAME } },
    },
    audit: { fields: ["name", "apiKey"] },
  });
}

const ContactBody = z.object({ name: z.string(), apiKey: z.string() });

/**
 * A custom route that writes the table, outside its table view. The table
 * view lists `audit.fields` and does not set `audit.outsideWrites`.
 */
export class AuditedContactWritesController extends Controller(
  AUDITED_CONTACTS_WRITES,
) {
  @Model(AuditedContactModel)
  declare contacts: AuditedContactModel;

  @Post("/")
  async create(
    @AuthUser() _user: User,
    @JSONBody() body: unknown,
  ): Promise<{ id: string }> {
    const [id] = await this.contacts.insert(ContactBody.parse(body));
    return { id };
  }
}
