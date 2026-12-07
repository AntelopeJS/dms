import {
  BasicDataModel,
  GetModel,
} from "@antelopejs/interface-database-decorators";
import { AiDataSettings, aiDataSettingsTableName } from "../tables";

class AiDataSettingsModel extends BasicDataModel(
  AiDataSettings,
  aiDataSettingsTableName,
) {}

/** A workspace's options for what AI reads of its data. */
export interface WorkspaceAiDataSettings {
  /**
   * Whether AI agents see the structure of the workspace's data and no value
   * of it: no row tool, no action tool, and a computed result goes to the
   * user only.
   */
  strict: boolean;
}

/** What a workspace without a row, or without a value, holds: strict mode off. */
export const DEFAULT_WORKSPACE_AI_DATA_SETTINGS: WorkspaceAiDataSettings = {
  strict: false,
};

function withDefaults(
  row: AiDataSettings | undefined,
): WorkspaceAiDataSettings {
  return {
    strict: row?.strict ?? DEFAULT_WORKSPACE_AI_DATA_SETTINGS.strict,
  };
}

/** The workspace's AI data options: its row's values over the defaults. */
export async function readWorkspaceAiDataSettings(
  tenantId: string,
): Promise<WorkspaceAiDataSettings> {
  return withDefaults(
    await GetModel(AiDataSettingsModel, tenantId).get(tenantId),
  );
}

/**
 * Sets the given options of a workspace, keeping the others, and answers all
 * of them. The row is made on the first save.
 */
export async function saveWorkspaceAiDataSettings(
  tenantId: string,
  patch: Partial<WorkspaceAiDataSettings>,
): Promise<WorkspaceAiDataSettings> {
  const model = GetModel(AiDataSettingsModel, tenantId);
  const values = { ...patch };
  if ((await model.update(tenantId, values)) === 0) {
    try {
      await model.insert({ _id: tenantId, ...values });
    } catch (error) {
      if ((await model.get(tenantId)) === undefined) throw error;
      await model.update(tenantId, values);
    }
  }
  return withDefaults(await model.get(tenantId));
}
