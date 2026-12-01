import type { RequestContext } from "@antelopejs/interface-api";
import type { DataControllerCallback } from "@antelopejs/interface-data-api";
import type { Parameters as DataParameters } from "@antelopejs/interface-data-api/components";
import { GetMetadata } from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import {
  EncryptionModifier,
  getModifiedFields,
  HashModifier,
} from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import {
  type AuditAction,
  type AuditEvent,
  type AuditOrigin,
  RecordAuditEvent,
} from "../../../audit-trail";
import { internal as authInternal } from "../../../auth";
import {
  AGENT_TOKEN_CLAIM,
  type AgentTokenClaim,
  AgentTokenClaimSchema,
} from "../../../auth/internal/agent-claim";
import { getClientIp } from "../../../client-ip";
import type { JsonValue } from "../../../json";
import { getRequestTenantId } from "../../../request-tenant";
import { SecretType } from "../../data-types/field-types";
import { fetchRowForGuard } from "../data-functions";
import type { TableViewMeta } from "../meta";
import { DEFAULT_ROW_ID_FIELD } from "../options";
import { getAuthorizedRequestUser } from "./auth";
import { getTableViewMetaFor } from "./meta";

const USER_AGENT_MAX_LENGTH = 512;
const INTERNAL_FIELD_PREFIX = "_";

const JSON_VALUE: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JSON_VALUE),
    z.record(z.string(), JSON_VALUE),
  ]),
);
const JSON_ROW = z.record(z.string(), JSON_VALUE);
const BEARER = /^Bearer\s+(?<token>\S+)$/i;
const AGENT_CLAIMS = z.object({ [AGENT_TOKEN_CLAIM]: AgentTokenClaimSchema });
const ROW_ID = z.union([z.string(), z.number()]).transform(String);
/**
 * The answer of a `new` route, as far as the audit trail reads it.
 *
 * @internal
 */
export const CREATED_ROW = z.object({ _id: z.string() });

/** A row as the audit trail compares it: its fields as JSON, by name. */
type AuditedRow = Map<string, JsonValue>;

/** The controller a guarded route runs on, whose class carries the table view's metadata. */
type AuditedController = globalThis.Parameters<typeof fetchRowForGuard>[0] & {
  constructor: ConstructorParameters<typeof TableViewMeta>[0];
};

/** What a table view's write route needs to record one write. */
interface AuditedTable {
  table: string;
  idField: string;
  archiveField?: string;
  valueFields: (field: string) => boolean;
}

/** A guarded write as the audit trail records it, before the route runs. */
export interface AuditedWrite {
  /**
   * Records the write once the route answered, `createdKey` the primary key
   * a `new` answered (read with {@link CREATED_ROW}); never throws.
   */
  written(createdKey: string | undefined): void;
}

const NOT_AUDITED: AuditedWrite = { written: () => undefined };

function secretFieldsOf(
  tableClass: { prototype: object } | undefined,
  meta: TableViewMeta,
): Set<string> {
  const secrets = new Set<string>();
  if (tableClass) {
    for (const modifier of [HashModifier, EncryptionModifier]) {
      for (const field of getModifiedFields(tableClass.prototype, modifier)) {
        secrets.add(String(field));
      }
    }
  }
  for (const [field, column] of Object.entries(meta.columns)) {
    if (column.type instanceof SecretType) secrets.add(field);
  }
  return secrets;
}

function auditedTableOf(controller: AuditedController): AuditedTable {
  const dataMeta = GetMetadata(controller.constructor, DataAPIMeta);
  const meta = getTableViewMetaFor(controller);
  const secrets = secretFieldsOf(dataMeta.tableClass, meta);
  const fields = meta.options.audit?.fields ?? "none";
  const listed = new Set(Array.isArray(fields) ? fields : []);
  return {
    table: dataMeta.tableName || dataMeta.target.name,
    idField: meta.options.rowIdKey || DEFAULT_ROW_ID_FIELD,
    archiveField: meta.archiveField,
    valueFields: (field) =>
      !secrets.has(field) && (fields === "all" || listed.has(field)),
  };
}

function sameValue(
  left: JsonValue | undefined,
  right: JsonValue | undefined,
): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function recordFields(row: AuditedRow): string[] {
  return [...row.keys()].filter(
    (field) => !field.startsWith(INTERNAL_FIELD_PREFIX),
  );
}

function changedFieldsOf(
  before: AuditedRow | undefined,
  after: AuditedRow,
): string[] {
  if (!before) {
    return recordFields(after).filter((field) => after.get(field) !== null);
  }
  const fields = new Set([...recordFields(before), ...recordFields(after)]);
  return [...fields].filter(
    (field) => !sameValue(before.get(field), after.get(field)),
  );
}

function valuesOf(
  row: AuditedRow,
  fields: string[],
): Record<string, JsonValue> | undefined {
  if (fields.length === 0) return undefined;
  return Object.fromEntries(
    fields.map((field) => [field, row.get(field) ?? null]),
  );
}

/**
 * The agent claim of the request's access token, once the DMS verified the
 * token's signature: a request without one, or with a token that fails it,
 * is the member's own.
 */
async function agentClaimOf(
  ctx: RequestContext,
): Promise<AgentTokenClaim | undefined> {
  const header = ctx.rawRequest.headers.authorization;
  const token = header ? BEARER.exec(header)?.groups?.token : undefined;
  if (!token) return undefined;
  const verified = await authInternal.IfAuthUserAuthenticator(token);
  return AGENT_CLAIMS.safeParse(verified).data?.[AGENT_TOKEN_CLAIM];
}

function agentOriginOf(agent: AgentTokenClaim): AuditOrigin {
  const origin: AuditOrigin = { surface: "mcp" };
  if (agent.client) origin.client = agent.client;
  if (agent.tokenId) origin.tokenId = agent.tokenId;
  return origin;
}

async function originOf(ctx: RequestContext): Promise<AuditOrigin> {
  const origin: AuditOrigin = { surface: "dashboard" };
  const ip = await getClientIp(ctx);
  if (ip) origin.ip = ip;
  const userAgent = ctx.rawRequest.headers["user-agent"];
  if (userAgent) origin.userAgent = userAgent.slice(0, USER_AGENT_MAX_LENGTH);
  return origin;
}

/** The event common to every record a request writes, without the record. */
type EventBase = Omit<
  AuditEvent,
  "recordId" | "changedFields" | "before" | "after"
>;

async function eventBaseOf(
  ctx: RequestContext,
  table: string,
  action: AuditAction,
): Promise<EventBase | undefined> {
  const user = getAuthorizedRequestUser(ctx);
  if (!user) return undefined;
  const agent = await agentClaimOf(ctx);
  return {
    tenantId: getRequestTenantId(ctx),
    table,
    action,
    actor: { kind: agent ? "agent" : "user", id: user._id, name: user.name },
    origin: agent ? agentOriginOf(agent) : await originOf(ctx),
    at: new Date(),
  };
}

async function readRow(
  controller: AuditedController,
  id: string,
  idField: string,
): Promise<AuditedRow | undefined> {
  const row = await fetchRowForGuard(controller, id, idField);
  if (!row) return undefined;
  const json = JSON_ROW.parse(JSON.parse(JSON.stringify(row)));
  return new Map(Object.entries(json));
}

function logFailure(what: string, error: Error | string): void {
  Logging.Error(`[dms] the audit trail could not ${what}: ${String(error)}`);
}

function recordInBackground(
  action: AuditAction,
  build: () => Promise<AuditEvent[]>,
): void {
  void (async () => {
    for (const event of await build()) await RecordAuditEvent(event);
  })().catch((error: unknown) => {
    logFailure(
      `record a ${action}`,
      error instanceof Error ? error : String(error),
    );
  });
}

function rowIdOf(
  row: AuditedRow | undefined,
  idField: string,
): string | undefined {
  return ROW_ID.safeParse(row?.get(idField)).data;
}

async function rowBefore(
  controller: AuditedController,
  audited: AuditedTable,
  id: string,
): Promise<AuditedRow | undefined> {
  try {
    return await readRow(controller, id, audited.idField);
  } catch (error) {
    logFailure(
      "read the row before an update",
      error instanceof Error ? error : String(error),
    );
    return undefined;
  }
}

/**
 * A `new` or `edit` a table view's write route is about to run. An `edit`
 * reads the row before the write; both read it back once the route answered,
 * and record one event naming the fields that changed.
 *
 * @internal
 */
export async function beginAuditedRowWrite(
  controller: AuditedController,
  ctx: RequestContext,
  action: "create" | "update",
  id: string | undefined,
): Promise<AuditedWrite> {
  let audited: AuditedTable;
  try {
    audited = auditedTableOf(controller);
  } catch (error) {
    logFailure(
      `prepare a ${action}`,
      error instanceof Error ? error : String(error),
    );
    return NOT_AUDITED;
  }
  const before =
    action === "update" && id !== undefined
      ? await rowBefore(controller, audited, id)
      : undefined;
  return {
    written(createdKey) {
      recordInBackground(action, async () => {
        const base = await eventBaseOf(ctx, audited.table, action);
        const key =
          action === "create"
            ? createdKey
            : rowIdOf(before, DEFAULT_ROW_ID_FIELD);
        if (!base || key === undefined) return [];
        const after = await readRow(controller, key, DEFAULT_ROW_ID_FIELD);
        if (!after) return [];
        const recordId = rowIdOf(after, audited.idField) ?? key;
        const changedFields = changedFieldsOf(before, after);
        if (action === "update" && changedFields.length === 0) return [];
        const valueFields = changedFields.filter(audited.valueFields);
        const event: AuditEvent = { ...base, recordId, changedFields };
        const beforeValues = before && valuesOf(before, valueFields);
        const afterValues = valuesOf(after, valueFields);
        if (beforeValues) event.before = beforeValues;
        if (afterValues) event.after = afterValues;
        return [event];
      });
    },
  };
}

/**
 * `baseRoute`, the write of a `delete`, `archive` or `restore`, recording one
 * event per row it was handed once it answered. It sits below the row rules,
 * so a row they refused is never recorded.
 *
 * @internal
 */
export function withAuditedRows<
  P extends DataParameters.DeleteParameters | string[],
  O,
  R,
>(
  baseRoute: DataControllerCallback<O, R, [RequestContext, P]>,
  action: "delete" | "archive" | "restore",
): DataControllerCallback<O, R, [RequestContext, P]> {
  return {
    func: async function (
      this: AuditedController,
      ctx: RequestContext,
      params: P,
    ) {
      const result = await baseRoute.func.call(this, ctx, params);
      recordAuditedRowsWrite(this, ctx, action, writtenRowIds(params));
      return result;
    },
    args: baseRoute.args,
    method: baseRoute.method,
  };
}

function writtenRowIds(
  params: DataParameters.DeleteParameters | string[],
): string[] {
  if (Array.isArray(params)) return params;
  return Array.isArray(params.id) ? params.id : [params.id];
}

function recordAuditedRowsWrite(
  controller: AuditedController,
  ctx: RequestContext,
  action: "delete" | "archive" | "restore",
  ids: string[],
): void {
  recordInBackground(action, async () => {
    const audited = auditedTableOf(controller);
    const base = await eventBaseOf(ctx, audited.table, action);
    if (!base) return [];
    const changedFields =
      action !== "delete" && audited.archiveField ? [audited.archiveField] : [];
    return ids.map((recordId) => ({ ...base, recordId, changedFields }));
  });
}
