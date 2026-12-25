import {
  Controller,
  Delete,
  JSONBody,
  Parameter,
  Post,
  Put,
} from "@antelopejs/interface-api";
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
  Field,
  LocalizationModifier,
  Localized,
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

export const OUTSIDE_AUDITED_TABLE = "outside-audited";
export const OUTSIDE_AUDITED_LOCATION = "/api/outside-audited/data";
export const OUTSIDE_AUDITED_WRITES = "/api/outside-audited/writes";

/** A table whose table view opts the writes made outside it in to their values. */
@RegisterTable(OUTSIDE_AUDITED_TABLE, CORE_SCHEMA_NAME)
export class OutsideAudited extends Table.with(LocalizationModifier) {
  @Field("string") declare name: string;
  @Localized() @Field("any") declare title?: Record<string, string>;
  @Field("string") declare city?: string;
  @Field("string") declare apiKey?: string;
  @Field("string", { hiddenFromAi: true }) declare internalNote?: string;
  @Field("boolean") declare isArchived?: boolean;
}

export class OutsideAuditedModel extends BasicDataModel(
  OutsideAudited,
  OUTSIDE_AUDITED_TABLE,
) {}

@RegisterDataController()
export class OutsideAuditedDataController extends DataController(
  OutsideAudited,
  TableViewRoutes.All,
  Controller(OUTSIDE_AUDITED_LOCATION),
) {
  @ModelReference()
  @Model(OutsideAuditedModel)
  declare model: OutsideAuditedModel;

  @Parameter("x-content-language", "header")
  @ModifierKey(LocalizationModifier)
  declare language: string;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;

  @Column({ name: "Title", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;

  @Listable()
  @Column({ name: "City", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare city: string;

  @Column({ name: "API key", type: new DefaultDataTypes.SecretType() })
  @Access(AccessMode.ReadWrite)
  declare apiKey: string;

  @Column({ name: "Internal note", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare internalNote: string;

  /** Without `archiveMode`, no built-in row rule guards its archive and delete routes. */
  @ArchiveField()
  declare isArchived: boolean;
}

@RegisterPage()
export class OutsideAuditedPage extends RootPageController("outside-audited", {
  displayName: "Outside audited",
}) {
  static content = TableView(OutsideAuditedDataController, {
    realtime: false,
    labelKey: "name",
    rowActions: { add: true, edit: true, delete: true },
    audit: {
      fields: ["name", "title", "apiKey", "internalNote"],
      outsideWrites: true,
    },
  });
}

const RowBody = z.object({
  name: z.string().optional(),
  title: z.record(z.string(), z.string()).optional(),
  city: z.string().optional(),
  apiKey: z.string().optional(),
  internalNote: z.string().optional(),
});

const TwoNames = z.object({ first: z.string(), second: z.string() });
const ByName = z.object({ name: z.string(), city: z.string() });

/** Custom routes that write the table, none of them its table view's. */
export class OutsideAuditedWritesController extends Controller(
  OUTSIDE_AUDITED_WRITES,
) {
  @Model(OutsideAuditedModel)
  declare rows: OutsideAuditedModel;

  @Post("/")
  async create(
    @AuthUser() _user: User,
    @JSONBody() body: unknown,
  ): Promise<{ id: string }> {
    const [id] = await this.rows.insert(RowBody.parse(body));
    return { id };
  }

  @Put("/:id")
  async update(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
    @JSONBody() body: unknown,
  ): Promise<void> {
    await this.rows.update(id, RowBody.parse(body));
  }

  @Put("/:id/twice")
  async renameTwice(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
    @JSONBody() body: unknown,
  ): Promise<void> {
    const { first, second } = TwoNames.parse(body);
    await this.rows.update(id, { name: first });
    await this.rows.update(id, { name: second });
  }

  @Put("/by-name")
  async moveByName(
    @AuthUser() _user: User,
    @JSONBody() body: unknown,
  ): Promise<void> {
    const { name, city } = ByName.parse(body);
    await this.rows.table
      .filter((row) => row.key("name").eq(name))
      .update({ city })
      .run();
  }

  @Delete("/:id")
  async remove(
    @AuthUser() _user: User,
    @Parameter("id") id: string,
  ): Promise<void> {
    await this.rows.delete(id);
  }
}
