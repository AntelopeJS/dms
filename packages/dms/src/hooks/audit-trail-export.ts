import { RegisterTenantDataExportContributor } from "@antelopejs/interface-dms/hooks";
import type { StoredAuditEvent } from "@antelopejs/interface-dms/audit-trail";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { AuditEventModel } from "../db/models";

/** The archive's namespace for the audit trail: `modules/dms-audit-trail/`. */
export const AUDIT_TRAIL_EXPORT_MODULE_ID = "dms-audit-trail";

const EVENTS_PER_ENTRY = 1000;

function eventJson(event: StoredAuditEvent): JsonValue {
  const { actor, origin } = event;
  return {
    id: event.id,
    table: event.table,
    recordId: event.recordId,
    action: event.action,
    changedFields: event.changedFields,
    before: event.before ?? null,
    after: event.after ?? null,
    actor: { kind: actor.kind, id: actor.id, name: actor.name },
    origin: {
      surface: origin.surface,
      ip: origin.ip ?? null,
      userAgent: origin.userAgent ?? null,
      requestId: origin.requestId ?? null,
      client: origin.client ?? null,
      tokenId: origin.tokenId ?? null,
      runId: origin.runId ?? null,
    },
    page: event.page
      ? { title: event.page.title, path: event.page.path ?? null }
      : null,
    at: event.at.toISOString(),
  };
}

/**
 * Writes the tenant's audit trail to its data export, newest first, as
 * `audit-events/<n>.json` entries of up to 1,000 events each. Each entry
 * reads on from the last event of the one before, so events recorded while
 * the export runs neither shift nor repeat the ones it already wrote.
 */
export async function exportAuditTrail(
  tenantId: string,
  archive: { addJson(path: string, data: JsonValue): Promise<void> },
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  let part = 0;
  for await (const events of new AuditEventModel(tenantId).export(
    EVENTS_PER_ENTRY,
  )) {
    signal.throwIfAborted();
    part += 1;
    await archive.addJson(`audit-events/${part}.json`, events.map(eventJson));
  }
}

export function registerAuditTrailExport(): void {
  RegisterTenantDataExportContributor(
    AUDIT_TRAIL_EXPORT_MODULE_ID,
    async (tenantId, archive, signal) => {
      await exportAuditTrail(tenantId, archive, signal);
    },
  );
}
