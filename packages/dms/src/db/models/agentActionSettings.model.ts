import {
  BasicDataModel,
  GetModel,
} from "@antelopejs/interface-database-decorators";
import { AgentActionSettings, agentActionSettingsTableName } from "../tables";

class AgentActionSettingsModel extends BasicDataModel(
  AgentActionSettings,
  agentActionSettingsTableName,
) {}

/** A workspace's agent-action options. */
export interface WorkspaceAgentActionSettings {
  /** Whether agents may run dashboard actions in the workspace, within the platform's switch. */
  enabled: boolean;
  /** Whether an agent action waits for the member's approval in the dashboard, not in an MCP elicitation. */
  approvalRequired: boolean;
}

/**
 * What a workspace without a row, or without a value, holds: agent actions on,
 * so the platform's switch alone decides until an owner turns the workspace's
 * off, and confirmed in an MCP elicitation until an owner requires the
 * dashboard's approval.
 */
export const DEFAULT_WORKSPACE_AGENT_ACTION_SETTINGS: WorkspaceAgentActionSettings =
  { enabled: true, approvalRequired: false };

function withDefaults(
  row: AgentActionSettings | undefined,
): WorkspaceAgentActionSettings {
  return {
    enabled: row?.enabled ?? DEFAULT_WORKSPACE_AGENT_ACTION_SETTINGS.enabled,
    approvalRequired:
      row?.approvalRequired ??
      DEFAULT_WORKSPACE_AGENT_ACTION_SETTINGS.approvalRequired,
  };
}

/** The workspace's agent-action options: its row's values over the defaults. */
export async function readWorkspaceAgentActionSettings(
  tenantId: string,
): Promise<WorkspaceAgentActionSettings> {
  return withDefaults(
    await GetModel(AgentActionSettingsModel, tenantId).get(tenantId),
  );
}

/**
 * Sets the given options of a workspace, keeping the others, and answers all
 * of them. The row is made on the first save.
 */
export async function saveWorkspaceAgentActionSettings(
  tenantId: string,
  patch: Partial<WorkspaceAgentActionSettings>,
): Promise<WorkspaceAgentActionSettings> {
  const model = GetModel(AgentActionSettingsModel, tenantId);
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
