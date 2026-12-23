import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "../../constants";

/** @internal */
export const lifecycleHoldersTableName = "lifecycle_holders";

/**
 * A process that admits work on workspaces, which shows it runs by replacing
 * `revision`. Replicas compare no clocks: it is judged stopped when its
 * revision stays unchanged for `staleAfterMs` of the observer's own time.
 *
 * @internal
 */
@RegisterTable(lifecycleHoldersTableName, CORE_SCHEMA_NAME)
export class LifecycleHolder extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare revision: string;
  @Field("number") declare staleAfterMs: number;
}
