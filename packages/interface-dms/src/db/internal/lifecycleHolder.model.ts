import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  LifecycleHolder,
  lifecycleHoldersTableName,
} from "./lifecycleHolder.table";

/**
 * This process, as the admissions it takes name it. A restart takes another id.
 *
 * @internal
 */
export const LIFECYCLE_HOLDER_ID = randomUUID();

/** @internal */
export class LifecycleHolderModel extends BasicDataModel(
  LifecycleHolder,
  lifecycleHoldersTableName,
) {
  /** Shows this process runs, for at least `staleAfterMs` from now. */
  async renew(staleAfterMs: number): Promise<void> {
    await this.table
      .insert(
        { _id: LIFECYCLE_HOLDER_ID, revision: randomUUID(), staleAfterMs },
        { conflict: "replace" },
      )
      .run();
  }
}
