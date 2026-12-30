import type { StoredAuditEvent } from "@antelopejs/interface-dms/audit-trail";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { MongoClient } from "mongodb";
import { AuditEventModel } from "../../db/models";
import {
  generateMemberAccessToken,
  issueMemberToken,
  verifyMemberToken,
} from "../../implementations/dms-auth";
import { authorizedClient } from "./auth";
import { claimsOf } from "./data-tools";

const WAIT_MS = 5000;
const POLL_MS = 25;
const HISTORY_LIMIT = 50;
const TRAIL_LIMIT = 100;
const AUDIT_COLLECTION_SUFFIX = "audit_events";

type CollectionValidator = Record<string, { $exists: boolean }>;

/** A tenant's events of one record, oldest first; the default tenant's unless `tenantId` says otherwise. */
export async function auditEventsOf(
  table: string,
  recordId: string,
  tenantId = DEFAULT_TENANT_ID,
): Promise<StoredAuditEvent[]> {
  const { events } = await new AuditEventModel(tenantId).page({
    tenantId,
    table,
    recordId,
    limit: HISTORY_LIMIT,
  });
  return events.reverse();
}

/** Every event of a tenant's trail, oldest first. */
export async function auditEventsOfTenant(
  tenantId: string,
): Promise<StoredAuditEvent[]> {
  const { events } = await new AuditEventModel(tenantId).page({
    tenantId,
    limit: HISTORY_LIMIT,
  });
  return events.reverse();
}

/** A tenant's events of one table, oldest first. */
export async function auditEventsOfTable(
  table: string,
  tenantId = DEFAULT_TENANT_ID,
): Promise<StoredAuditEvent[]> {
  const { events } = await new AuditEventModel(tenantId).page({
    tenantId,
    table,
    limit: HISTORY_LIMIT,
  });
  return events.reverse();
}

/** Waits until one record has `count` events, which are recorded after the response, and answers them. */
export async function waitForAuditEvents(
  table: string,
  recordId: string,
  count: number,
  tenantId = DEFAULT_TENANT_ID,
): Promise<StoredAuditEvent[]> {
  const deadline = Date.now() + WAIT_MS;
  let events = await auditEventsOf(table, recordId, tenantId);
  while (events.length < count && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    events = await auditEventsOf(table, recordId, tenantId);
  }
  expect(events, `events of ${recordId}`).to.have.length(count);
  return events;
}

/**
 * The events of a tenant's trail that `wanted` keeps, newest first, once there
 * are `count`: an agent's actions are recorded in the background. Answers what
 * it found when `waitMs` passed first.
 */
export async function tenantEventsOnce(
  tenantId: string,
  count: number,
  wanted: (event: StoredAuditEvent) => boolean,
  waitMs = WAIT_MS,
): Promise<StoredAuditEvent[]> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    const { events } = await new AuditEventModel(tenantId).page({
      tenantId,
      limit: TRAIL_LIMIT,
    });
    const found = events.filter(wanted);
    if (found.length >= count || Date.now() >= deadline) return found;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** Waits until a table has `count` events in a tenant, and answers them. */
export async function waitForTableAuditEvents(
  table: string,
  count: number,
  tenantId = DEFAULT_TENANT_ID,
): Promise<StoredAuditEvent[]> {
  const deadline = Date.now() + WAIT_MS;
  let events = await auditEventsOfTable(table, tenantId);
  while (events.length < count && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    events = await auditEventsOfTable(table, tenantId);
  }
  expect(events, `events of ${table}`).to.have.length(count);
  return events;
}

/** Makes every insert into the audit trail's collections fail, until the returned function runs. */
export async function refuseAuditWrites(): Promise<() => Promise<void>> {
  const url = process.env.TEST_MONGO_URL;
  if (!url) throw new Error("TEST_MONGO_URL is not set");
  const client = await MongoClient.connect(url);
  const targets: { db: string; collection: string }[] = [];
  const { databases } = await client.db().admin().listDatabases();
  for (const { name } of databases) {
    const collections = await client.db(name).listCollections().toArray();
    for (const collection of collections) {
      if (collection.name.endsWith(AUDIT_COLLECTION_SUFFIX)) {
        targets.push({ db: name, collection: collection.name });
      }
    }
  }
  expect(targets, "audit trail collections").to.have.length.above(0);
  const setValidator = (validator: CollectionValidator) =>
    Promise.all(
      targets.map(({ db, collection }) =>
        client.db(db).command({
          collMod: collection,
          validator,
          validationAction: "error",
        }),
      ),
    );
  await setValidator({ refusedByTheAuditTest: { $exists: true } });
  return async () => {
    await setValidator({});
    await client.close();
  };
}

/** Issues a read-write member token for `userId` and returns an authorized client with its member access token. */
export async function agentClientOf(
  userId: string,
  accessToken: string,
  client: string,
): Promise<{ client: AxiosInstance; tokenId: string | undefined }> {
  const issued = await issueMemberToken({
    userId,
    tenantId: DEFAULT_TENANT_ID,
    scope: "read-write",
    ttlMs: 60_000,
    sessionId: claimsOf(accessToken).sessionId,
    client,
  });
  const principal = await verifyMemberToken(issued.token);
  return {
    client: authorizedClient(generateMemberAccessToken(principal).token),
    tokenId: issued.id,
  };
}
