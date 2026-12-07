import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const agentActionSettingsTableName = "agent_action_settings";

/**
 * A workspace's agent-action options, in the workspace's own tenant instance:
 * no other workspace reads or writes it. One row per workspace, its id the
 * tenant id, as the tenant instances share one id index. A field a row leaves
 * unset takes its default.
 */
@RegisterTable(agentActionSettingsTableName, TENANT_SCHEMA_NAME)
export class AgentActionSettings extends Table {
  @Field("string") declare _id: string;

  /** Whether agents may run dashboard actions in the workspace, within the platform's switch. */
  @Field("boolean") declare enabled?: boolean;

  /**
   * Whether an agent action waits for the member's approval in the dashboard,
   * signed in, instead of an MCP elicitation a client hook can answer.
   */
  @Field("boolean") declare approvalRequired?: boolean;
}
