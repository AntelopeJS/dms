import {
  BasicDataModel,
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import {
  CORE_SCHEMA_NAME,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";

export const OBSERVED_NOTES_TABLE = "observed-notes";

@RegisterTable(OBSERVED_NOTES_TABLE, CORE_SCHEMA_NAME)
export class ObservedNote extends Table {
  @Field("string") declare title: string;
}

export class ObservedNoteModel extends BasicDataModel(
  ObservedNote,
  OBSERVED_NOTES_TABLE,
) {}

export const OBSERVED_TENANT_NOTES_TABLE = "observed-tenant-notes";

@RegisterTable(OBSERVED_TENANT_NOTES_TABLE, TENANT_SCHEMA_NAME)
export class ObservedTenantNote extends Table {
  @Field("string") declare title: string;
}

export class ObservedTenantNoteModel extends BasicDataModel(
  ObservedTenantNote,
  OBSERVED_TENANT_NOTES_TABLE,
) {}
