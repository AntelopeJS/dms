import { HTTPResult } from "@antelopejs/interface-api";
import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import type { ComposedText } from "@antelopejs/interface-dms/base/types";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { AgentConnectionModel } from "../../../db/models";
import type { AgentConnection } from "../../../db/tables";
import { revokeAgentConnection } from "../../../implementations/dms-auth/services";

const HTTP_NOT_FOUND = 404;
const CONNECTION_GONE = "$page.settings.connected_agents.error.gone";
const SUMMARY_KEY = "$page.settings.connected_agents.summary";

/** One agent connection, as the Connected agents tables list it. */
export interface AgentConnectionRow {
  _id: string;
  clientName: string;
  workspace: string;
  /** The line under the agent's name: its workspace and when it was connected. */
  summary: ComposedText;
  scope: MemberTokenScope;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  memberName?: string;
  memberEmail?: string;
}

/** The rows of a Connected agents table, as `TableView.fromSource` reads them. */
export interface AgentConnectionRows {
  results: AgentConnectionRow[];
  total: number;
}

function isLive(connection: AgentConnection, now: Date): boolean {
  return connection.expiresAt.getTime() > now.getTime();
}

async function workspaceNames(
  connections: AgentConnection[],
): Promise<Map<string, string>> {
  const tenantIds = [...new Set(connections.map(({ tenantId }) => tenantId))];
  const tenants = await GetModel(TenantModel).getMany(tenantIds);
  return new Map(tenants.map((tenant) => [tenant._id, tenant.name]));
}

function rowOf(
  connection: AgentConnection,
  workspaces: Map<string, string>,
): AgentConnectionRow {
  const workspace = workspaces.get(connection.tenantId) ?? connection.tenantId;
  return {
    _id: connection._id,
    clientName: connection.clientName,
    workspace,
    summary: {
      key: SUMMARY_KEY,
      params: {
        workspace,
        date: {
          type: "date",
          value: connection.createdAt.toISOString(),
          format: "day",
        },
      },
    },
    scope: connection.scope,
    createdAt: connection.createdAt.toISOString(),
    lastUsedAt: connection.lastUsedAt.toISOString(),
    expiresAt: connection.expiresAt.toISOString(),
  };
}

function newestFirst(left: AgentConnection, right: AgentConnection): number {
  return right.createdAt.getTime() - left.createdAt.getTime();
}

async function rowsOf(
  connections: AgentConnection[],
  now: Date,
): Promise<AgentConnectionRow[]> {
  const live = connections.filter((connection) => isLive(connection, now));
  live.sort(newestFirst);
  const workspaces = await workspaceNames(live);
  return live.map((connection) => rowOf(connection, workspaces));
}

/** The live agent connections of `userId`, in every workspace, newest first. */
export async function listMemberConnections(
  userId: string,
  now = new Date(),
): Promise<AgentConnectionRows> {
  const connections = await GetModel(AgentConnectionModel).listByUser(userId);
  const results = await rowsOf(connections, now);
  return { results, total: results.length };
}

/** The live agent connections into `tenantId`, with the member each acts as, newest first. */
export async function listWorkspaceConnections(
  tenantId: string,
  now = new Date(),
): Promise<AgentConnectionRows> {
  const connections =
    await GetModel(AgentConnectionModel).listByTenant(tenantId);
  const rows = await rowsOf(connections, now);
  const byId = new Map(
    connections.map((connection) => [connection._id, connection]),
  );
  const userIds = [...new Set(connections.map(({ userId }) => userId))];
  const users = new Map(
    (await GetModel(UserModel).getBy("_id", ...userIds)).map((user) => [
      String(user._id),
      user,
    ]),
  );
  const results = rows.map((row) => {
    const user = users.get(byId.get(row._id)?.userId ?? "");
    return {
      ...row,
      memberName: user?.name ?? "",
      memberEmail: user?.email ?? "",
    };
  });
  return { results, total: results.length };
}

/**
 * Revokes the connection when `owns` accepts it: its tokens stop working at once.
 *
 * @throws HTTPResult(404) when there is no such connection, or `owns` refuses it
 */
async function revokeIf(
  connectionId: string,
  owns: (connection: AgentConnection) => boolean,
): Promise<{ revoked: true }> {
  const connection = await GetModel(AgentConnectionModel).get(connectionId);
  if (!connection || !owns(connection)) {
    throw new HTTPResult(HTTP_NOT_FOUND, CONNECTION_GONE);
  }
  await revokeAgentConnection(connectionId);
  return { revoked: true };
}

/** Revokes one of the member's own connections. */
export function revokeMemberConnection(
  userId: string,
  connectionId: string,
): Promise<{ revoked: true }> {
  return revokeIf(connectionId, (connection) => connection.userId === userId);
}

/** Revokes a connection into the workspace, whichever member it acts as. */
export function revokeWorkspaceConnection(
  tenantId: string,
  connectionId: string,
): Promise<{ revoked: true }> {
  return revokeIf(
    connectionId,
    (connection) => connection.tenantId === tenantId,
  );
}
