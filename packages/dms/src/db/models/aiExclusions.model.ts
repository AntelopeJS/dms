import { createHash } from "node:crypto";
import {
  BasicDataModel,
  GetModel,
} from "@antelopejs/interface-database-decorators";
import { AiExclusion, aiExclusionsTableName } from "../tables";

export class AiExclusionModel extends BasicDataModel(
  AiExclusion,
  aiExclusionsTableName,
) {}

/** A data route and the fields a workspace keeps from AI on it, as stored. */
export interface StoredAiExclusion {
  _id: string;
  route: string;
  fields: string[];
}

const ID_SEPARATOR = "\u0000";

/**
 * The id of a workspace's row for a route: the same on every replica, and
 * never another workspace's, as the tenant instances share one id index.
 */
function aiExclusionId(tenantId: string, route: string): string {
  return createHash("sha256")
    .update([tenantId, route].join(ID_SEPARATOR))
    .digest("hex");
}

/** Every route a workspace keeps fields of from AI, and those fields. */
export async function readAiExclusions(
  tenantId: string,
): Promise<StoredAiExclusion[]> {
  const rows = await GetModel(AiExclusionModel, tenantId).getAll();
  return rows.map(({ _id, route, fields }) => ({ _id, route, fields }));
}

/**
 * Sets the fields a workspace keeps from AI on a route: its row made,
 * replaced, or removed when no field is left.
 */
export async function saveAiExclusion(
  tenantId: string,
  route: string,
  fields: readonly string[],
): Promise<void> {
  const model = GetModel(AiExclusionModel, tenantId);
  const id = aiExclusionId(tenantId, route);
  if (fields.length === 0) {
    await model.delete(id);
    return;
  }
  const entry = { _id: id, route, fields: [...fields] };
  if ((await model.update(id, { fields: entry.fields })) > 0) return;
  try {
    await model.insert(entry);
  } catch (error) {
    if ((await model.get(id)) === undefined) throw error;
    await model.update(id, { fields: entry.fields });
  }
}

/** Removes one of a workspace's rows by its id; answers whether one was there. */
export async function removeAiExclusion(
  tenantId: string,
  id: string,
): Promise<boolean> {
  return (await GetModel(AiExclusionModel, tenantId).delete(id)) > 0;
}
