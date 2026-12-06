import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const aiDataSettingsTableName = "ai_data_settings";

/**
 * A workspace's options for what AI reads of its data, in the workspace's own
 * tenant instance: no other workspace reads or writes it. One row per
 * workspace, its id the tenant id, as the tenant instances share one id index.
 * A field a row leaves unset takes its default.
 */
@RegisterTable(aiDataSettingsTableName, TENANT_SCHEMA_NAME)
export class AiDataSettings extends Table {
  @Field("string") declare _id: string;

  /** Whether AI agents see the structure of the workspace's data and no value of it. */
  @Field("boolean") declare strict?: boolean;
}
