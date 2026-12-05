import type { RequestContext } from "@antelopejs/interface-api";
import type { DataControllerCallback } from "@antelopejs/interface-data-api";
import type { Parameters as DataParameters } from "@antelopejs/interface-data-api/components";
import { GetMetadata } from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { z } from "zod";
import {
  type AuditAction,
  type AuditEvent,
  type AuditOrigin,
  type AuditPage,
  RecordAuditEvents,
} from "../../../audit-trail";
import { internal as authInternal } from "../../../auth";
import {
  AGENT_TOKEN_CLAIM,
  type AgentTokenClaim,
  AgentTokenClaimSchema,
} from "../../../auth/internal/agent-claim";
import { getClientIp } from "../../../client-ip";
import { getRequestTenantId } from "../../../request-tenant";
import { fetchRowForGuard } from "../data-functions";
import type { TableViewMeta } from "../meta";
import { DEFAULT_ROW_ID_FIELD } from "../options";
import {
  type AuditedFieldKinds,
  type AuditedRow,
  auditedFieldKindsOf,
  auditedRowOf,
  changedFieldsOf,
  recordFieldsOf,
  valuesOf,
} from "./audit-rows";
import { getAuthorizedRequestUser } from "./auth";
import { getTableViewMetaFor } from "./meta";
import { writingTableViewPage } from "./writer";

const USER_AGENT_MAX_LENGTH = 512;
const SNAPSHOT_READS_AT_ONCE = 16;
const PATH_PARAMETER = ":";

const BEARER = /^Bearer\s+(?<token>\S+)$/i;
const AGENT_CLAIMS = z.object({ [AGENT_TOKEN_CLAIM]: AgentTokenClaimSchema });
const ROW_ID = z.union([z.string(), z.number()]).transform(String);
/**
 * The answer of a `new` route, as far as the audit trail reads it: the
 * created row's primary key, a text or a number.
 *
 * @internal
 */
export const CREATED_ROW = z.object({ _id: ROW_ID });

/** The controller a guarded route runs on, whose class carries the table view's metadata. */
type AuditedController = globalThis.Parameters<typeof fetchRowForGuard>[0] & {
  constructor: ConstructorParameters<typeof TableViewMeta>[0];
};

/** What a table view's write route needs to record one write. */
interface AuditedTable {
  table: string;
  idField: string;
  archiveField?: string;
  page?: AuditPage;
  fieldKinds: AuditedFieldKinds;
  /** Whether the table view opted any field's values in. */
  recordsValues: boolean;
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

function auditPageOf(meta: TableViewMeta): AuditPage | undefined {
  const info = writingTableViewPage(meta);
  if (!info) return undefined;
  const page: AuditPage = { title: info.displayName };
  if (!info.fullSlug.includes(PATH_PARAMETER)) page.path = info.fullSlug;
  return page;
}

function auditedTableOf(controller: AuditedController): AuditedTable {
  const dataMeta = GetMetadata(controller.constructor, DataAPIMeta);
  const meta = getTableViewMetaFor(controller);
  const fieldKinds = auditedFieldKindsOf(dataMeta.tableClass, meta);
  const fields = meta.options.audit?.fields ?? "none";
  const listed = new Set(Array.isArray(fields) ? fields : []);
  return {
    table: dataMeta.tableName || dataMeta.target.name,
    idField: meta.options.rowIdKey || DEFAULT_ROW_ID_FIELD,
    archiveField: meta.archiveField,
    page: auditPageOf(meta),
    fieldKinds,
    recordsValues: fields === "all" || listed.size > 0,
    valueFields: (field) =>
      !fieldKinds.secrets.has(field) && (fields === "all" || listed.has(field)),
  };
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

/** A write as the audit trail records it: the request, the table, the action and when it began. */
interface WriteContext {
  ctx: RequestContext;
  audited: AuditedTable;
  action: AuditAction;
  at: Date;
}

async function eventBaseOf({
  ctx,
  audited,
  action,
  at,
}: WriteContext): Promise<EventBase | undefined> {
  const user = getAuthorizedRequestUser(ctx);
  if (!user) return undefined;
  const agent = await agentClaimOf(ctx);
  const base: EventBase = {
    tenantId: getRequestTenantId(ctx),
    table: audited.table,
    action,
    actor: { kind: agent ? "agent" : "user", id: user._id, name: user.name },
    origin: agent ? agentOriginOf(agent) : await originOf(ctx),
    at,
  };
  if (audited.page) base.page = audited.page;
  return base;
}

async function readRow(
  controller: AuditedController,
  audited: AuditedTable,
  id: string,
): Promise<AuditedRow | undefined> {
  const row = await fetchRowForGuard(controller, id, DEFAULT_ROW_ID_FIELD);
  return row ? auditedRowOf(row, audited.fieldKinds) : undefined;
}

function logFailure(what: string, error: Error | string): void {
  Logging.Error(`[dms] the audit trail could not ${what}: ${String(error)}`);
}

function recordInBackground(
  action: AuditAction,
  build: () => Promise<AuditEvent[]>,
): void {
  void (async () => {
    const events = await build();
    if (events.length > 0) await RecordAuditEvents(events);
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
    return await readRow(controller, audited, id);
  } catch (error) {
    logFailure(
      "read the row before a write",
      error instanceof Error ? error : String(error),
    );
    return undefined;
  }
}

function rowWriteEvent(
  base: EventBase,
  audited: AuditedTable,
  rows: { before?: AuditedRow; after: AuditedRow; key: string },
): AuditEvent | undefined {
  const { before, after, key } = rows;
  const changedFields = changedFieldsOf(before, after);
  if (base.action === "update" && changedFields.length === 0) return undefined;
  const valueFields = changedFields.filter(audited.valueFields);
  const recordId = rowIdOf(after, audited.idField) ?? key;
  const event: AuditEvent = { ...base, recordId, changedFields };
  const beforeValues = before && valuesOf(before, valueFields);
  const afterValues = valuesOf(after, valueFields);
  if (beforeValues) event.before = beforeValues;
  if (afterValues) event.after = afterValues;
  return event;
}

/**
 * A `new` or `edit` a table view's write route is about to run. An `edit`
 * reads the row before the write; both read it back once the route answered,
 * and record one event naming the fields that changed, dated when the write
 * began.
 *
 * @internal
 */
export async function beginAuditedRowWrite(
  controller: AuditedController,
  ctx: RequestContext,
  action: "create" | "update",
  id: string | undefined,
): Promise<AuditedWrite> {
  const at = new Date();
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
        const base = await eventBaseOf({ ctx, audited, action, at });
        const key =
          action === "create"
            ? createdKey
            : rowIdOf(before, DEFAULT_ROW_ID_FIELD);
        if (!base || key === undefined) return [];
        const after = await readRow(controller, audited, key);
        if (!after) return [];
        const event = rowWriteEvent(base, audited, { before, after, key });
        return event ? [event] : [];
      });
    },
  };
}

/** The rows a delete is about to remove, by id, when the table view records values. */
async function snapshotsBefore(
  controller: AuditedController,
  audited: AuditedTable,
  ids: string[],
): Promise<Map<string, AuditedRow>> {
  const snapshots = new Map<string, AuditedRow>();
  if (!audited.recordsValues) return snapshots;
  for (let start = 0; start < ids.length; start += SNAPSHOT_READS_AT_ONCE) {
    const batch = ids.slice(start, start + SNAPSHOT_READS_AT_ONCE);
    const rows = await Promise.all(
      batch.map((id) => rowBefore(controller, audited, id)),
    );
    rows.forEach((row, index) => {
      if (row) snapshots.set(batch[index], row);
    });
  }
  return snapshots;
}

/** What a `delete`, `archive` or `restore` hands the audit trail once it answered. */
interface RowsWrite extends WriteContext {
  ids: string[];
  snapshots: Map<string, AuditedRow>;
}

function rowsWriteEvents(base: EventBase, write: RowsWrite): AuditEvent[] {
  const { audited, action, ids, snapshots } = write;
  const changedFields =
    action !== "delete" && audited.archiveField ? [audited.archiveField] : [];
  return ids.map((id) => {
    const snapshot = snapshots.get(id);
    const recordId = rowIdOf(snapshot, audited.idField) ?? id;
    const event: AuditEvent = { ...base, recordId, changedFields };
    const fields = snapshot
      ? recordFieldsOf(snapshot).filter(
          (field) => audited.valueFields(field) && snapshot.get(field) !== null,
        )
      : [];
    const before = snapshot && valuesOf(snapshot, fields);
    if (before) event.before = before;
    return event;
  });
}

function writtenRowIds(
  params: DataParameters.DeleteParameters | string[],
): string[] {
  if (Array.isArray(params)) return params;
  return Array.isArray(params.id) ? params.id : [params.id];
}

async function prepareRowsWrite(
  controller: AuditedController,
  ctx: RequestContext,
  action: "delete" | "archive" | "restore",
  ids: string[],
): Promise<RowsWrite | undefined> {
  const at = new Date();
  try {
    const audited = auditedTableOf(controller);
    const snapshots =
      action === "delete"
        ? await snapshotsBefore(controller, audited, ids)
        : new Map<string, AuditedRow>();
    return { ctx, audited, action, at, ids, snapshots };
  } catch (error) {
    logFailure(
      `prepare a ${action}`,
      error instanceof Error ? error : String(error),
    );
    return undefined;
  }
}

/**
 * `baseRoute`, the write of a `delete`, `archive` or `restore`, recording one
 * event per row it was handed once it answered, dated when the write began.
 * It sits below the row rules, so a row they refused is never recorded. A
 * delete on a table view that records values reads the rows first, and
 * records their opted-in values as `before`.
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
      const write = await prepareRowsWrite(
        this,
        ctx,
        action,
        writtenRowIds(params),
      );
      const result = await baseRoute.func.call(this, ctx, params);
      if (write) {
        recordInBackground(action, async () => {
          const base = await eventBaseOf(write);
          return base ? rowsWriteEvents(base, write) : [];
        });
      }
      return result;
    },
    args: baseRoute.args,
    method: baseRoute.method,
  };
}
