import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const aiExclusionsTableName = "ai_exclusions";

/**
 * The fields of one data route a workspace keeps from every AI agent, in the
 * workspace's own tenant instance: no other workspace reads or writes it. Its
 * id is derived from the route, so one route has one row.
 */
@RegisterTable(aiExclusionsTableName, TENANT_SCHEMA_NAME)
export class AiExclusion extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare route: string;
  @Field(["string"]) declare fields: string[];
}
