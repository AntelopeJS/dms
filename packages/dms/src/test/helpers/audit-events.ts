import { GetModel } from "@antelopejs/interface-database-decorators";
import type { StoredAuditEvent } from "@antelopejs/interface-dms/audit-trail";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { AuditEventModel } from "../../db/models";

const WAIT_MS = 5000;
const POLL_MS = 25;
const HISTORY_LIMIT = 50;

/** The default tenant's events of one record, oldest first. */
export async function auditEventsOf(
  table: string,
  recordId: string,
): Promise<StoredAuditEvent[]> {
  const { events } = await GetModel(AuditEventModel, DEFAULT_TENANT_ID).page({
    tenantId: DEFAULT_TENANT_ID,
    table,
    recordId,
    limit: HISTORY_LIMIT,
  });
  return events.reverse();
}

/** Waits until one record has `count` events, which are recorded after the response, and answers them. */
export async function waitForAuditEvents(
  table: string,
  recordId: string,
  count: number,
): Promise<StoredAuditEvent[]> {
  const deadline = Date.now() + WAIT_MS;
  let events = await auditEventsOf(table, recordId);
  while (events.length < count && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    events = await auditEventsOf(table, recordId);
  }
  expect(events, `events of ${recordId}`).to.have.length(count);
  return events;
}
