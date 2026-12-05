import { GetModel } from "@antelopejs/interface-database-decorators";
import { RecordAuditEvent } from "@antelopejs/interface-dms/audit-trail";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db/models";
import { withPermissionAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { MongoClient } from "mongodb";
import { z } from "zod";
import {
  AUDITED_CONTACTS_LOCATION,
  AUDITED_CONTACTS_TABLE,
  AUDITED_LOCKED_NAME,
} from "../attachment-host/audited";
import {
  generateMemberAccessToken,
  issueMemberToken,
  verifyMemberToken,
} from "../../implementations/dms-auth";
import { claimsOf } from "../helpers/data-tools";
import { forge } from "../helpers/forged-tokens";
import { authorizedClient, registerUser } from "../helpers/auth";
import { auditEventsOf, waitForAuditEvents } from "../helpers/audit-events";
import { resetDatabase } from "../helpers/db";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const AUDIT_PERMISSION = "settings.workspace.audit";
const EVENTS_URL = pageRoutePath("/settings/workspace/audit", "/events");
const SETTLE_MS = 200;
const DAY_LENGTH = "YYYY-MM-DD".length;
const AUDIT_COLLECTION_SUFFIX = "audit_events";

const Created = z.object({ _id: z.string() });
const AuditLogPage = z.object({
  total: z.number(),
  results: z.array(
    z.object({
      recordId: z.string(),
      action: z.string(),
      actionId: z.string().optional(),
      outcome: z.string().optional(),
      actorId: z.string(),
    }),
  ),
});

const eventsOf = (recordId: string) =>
  auditEventsOf(AUDITED_CONTACTS_TABLE, recordId);
const waitForEvents = (recordId: string, count: number) =>
  waitForAuditEvents(AUDITED_CONTACTS_TABLE, recordId, count);

type CollectionValidator = Record<string, { $exists: boolean }>;

/** Makes every insert into the audit trail's collections fail, until the returned function runs. */
async function refuseAuditWrites(): Promise<() => Promise<void>> {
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

async function createContact(
  client: AxiosInstance,
  body: Record<string, string>,
): Promise<string> {
  const response = await client.post(`${AUDITED_CONTACTS_LOCATION}/new`, body);
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return Created.parse(response.data)._id;
}

describe("[integration] record audit trail", () => {
  let owner: AxiosInstance;
  let ownerId: string;

  const create = (body: Record<string, string>) => createContact(owner, body);

  async function edit(id: string, body: Record<string, string>) {
    const response = await owner.put(
      `${AUDITED_CONTACTS_LOCATION}/edit?id=${id}`,
      body,
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  }

  before(async () => {
    await resetDatabase();
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = authorizedClient(registered.accessToken);
    ownerId = registered.userId;
  });

  it("records a creation with its fields, the member and the dashboard", async () => {
    const id = await create({
      name: "Ada",
      email: "ada@example.test",
      apiKey: "s3cr3t",
    });

    const [event] = await waitForEvents(id, 1);
    expect(event.action).to.equal("create");
    expect(event.changedFields).to.include.members(["name", "email", "apiKey"]);
    expect(event.after).to.deep.equal({ name: "Ada" });
    expect(event.before).to.equal(undefined);
    expect(event.actor).to.deep.equal({
      kind: "user",
      id: ownerId,
      name: "Owner",
    });
    expect(event.origin.surface).to.equal("dashboard");
  });

  it("records an edit of two fields, with values only for the opted-in one", async () => {
    const id = await create({ name: "Grace", email: "grace@example.test" });
    await waitForEvents(id, 1);

    await edit(id, { name: "Grace H.", email: "gh@example.test" });

    const [, event] = await waitForEvents(id, 2);
    expect(event.action).to.equal("update");
    expect(event.changedFields).to.have.members(["name", "email"]);
    expect(event.before).to.deep.equal({ name: "Grace" });
    expect(event.after).to.deep.equal({ name: "Grace H." });
  });

  it("records nothing for an edit that changes no field", async () => {
    const id = await create({ name: "Same" });
    await waitForEvents(id, 1);

    await edit(id, { name: "Same" });

    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    expect((await eventsOf(id)).map((event) => event.action)).to.deep.equal([
      "create",
    ]);
  });

  it("names a changed secret field without ever recording its value", async () => {
    const id = await create({ name: "Linus", apiKey: "first" });
    await waitForEvents(id, 1);

    await edit(id, { apiKey: "second" });

    const [created, updated] = await waitForEvents(id, 2);
    expect(updated.changedFields).to.deep.equal(["apiKey"]);
    expect(updated.before).to.equal(undefined);
    expect(updated.after).to.equal(undefined);
    expect(JSON.stringify([created, updated])).to.not.match(/first|second/);
  });

  it("records one event per row of a bulk archive, then a restore and a delete", async () => {
    const first = await create({ name: "One" });
    const second = await create({ name: "Two" });
    await waitForEvents(first, 1);
    await waitForEvents(second, 1);

    const archived = await owner.put(
      `${AUDITED_CONTACTS_LOCATION}/archive?ids=${first}&ids=${second}`,
    );
    expect(archived.status, JSON.stringify(archived.data)).to.equal(HTTP_OK);
    for (const id of [first, second]) {
      const [, event] = await waitForEvents(id, 2);
      expect(event.action).to.equal("archive");
      expect(event.changedFields).to.deep.equal(["isArchived"]);
      expect(event.before).to.equal(undefined);
      expect(event.actor.id).to.equal(ownerId);
    }

    const restored = await owner.put(
      `${AUDITED_CONTACTS_LOCATION}/restore?ids=${first}`,
    );
    expect(restored.status, JSON.stringify(restored.data)).to.equal(HTTP_OK);
    expect((await waitForEvents(first, 3))[2].action).to.equal("restore");

    const deleted = await owner.delete(
      `${AUDITED_CONTACTS_LOCATION}/delete?id=${second}`,
    );
    expect(deleted.status, JSON.stringify(deleted.data)).to.equal(HTTP_OK);
    const removal = (await waitForEvents(second, 3))[2];
    expect(removal.action).to.equal("delete");
    expect(removal.changedFields).to.deep.equal([]);
  });
});

describe("[integration] audit trail around refused and failed writes", () => {
  let owner: AxiosInstance;

  const create = (body: Record<string, string>) => createContact(owner, body);

  async function edit(id: string, body: Record<string, string>) {
    const response = await owner.put(
      `${AUDITED_CONTACTS_LOCATION}/edit?id=${id}`,
      body,
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  }

  before(async () => {
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = authorizedClient(registered.accessToken);
  });

  it("records only the rows the row rules let a bulk archive or delete write", async () => {
    const locked = await create({ name: AUDITED_LOCKED_NAME });
    const free = await create({ name: "Free" });
    await waitForEvents(locked, 1);
    await waitForEvents(free, 1);

    const archived = await owner.put(
      `${AUDITED_CONTACTS_LOCATION}/archive?ids=${locked}&ids=${free}`,
    );
    expect(archived.status, JSON.stringify(archived.data)).to.equal(HTTP_OK);
    await waitForEvents(free, 2);
    const deleted = await owner.delete(
      `${AUDITED_CONTACTS_LOCATION}/delete?id=${locked}&id=${free}`,
    );
    expect(deleted.status, JSON.stringify(deleted.data)).to.equal(HTTP_OK);
    const refused = await owner.delete(
      `${AUDITED_CONTACTS_LOCATION}/delete?id=${locked}`,
    );
    expect(refused.status, JSON.stringify(refused.data)).to.equal(HTTP_OK);

    const freeEvents = await waitForEvents(free, 3);
    expect(freeEvents.map((event) => event.action)).to.deep.equal([
      "create",
      "archive",
      "delete",
    ]);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    expect((await eventsOf(locked)).map((event) => event.action)).to.deep.equal(
      ["create"],
    );
  });

  it("keeps the member's write when the audit trail cannot store its event", async () => {
    const id = await create({ name: "Kept" });
    await waitForEvents(id, 1);
    const allowAuditWrites = await refuseAuditWrites();
    try {
      await edit(id, { name: "Kept anyway" });
      const row = await owner.get(`${AUDITED_CONTACTS_LOCATION}/get?id=${id}`);
      expect(row.data).to.have.property("name", "Kept anyway");
    } finally {
      await allowAuditWrites();
    }
  });
});

describe("[integration] the audit log page", () => {
  let owner: AxiosInstance;
  let ownerId: string;

  before(async () => {
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = authorizedClient(registered.accessToken);
    ownerId = registered.userId;
  });

  async function memberWith(permissions: string[]): Promise<AxiosInstance> {
    const [roleId] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
      name: `audit-${permissions.join("-") || "none"}`,
      permissions: withPermissionAncestors(permissions),
    });
    const member = await registerUser({ roles_ids: [roleId] });
    return authorizedClient(member.accessToken);
  }

  it("refuses a member without the audit permission", async () => {
    const member = await memberWith([]);
    const events = await member.get(EVENTS_URL, {
      validateStatus: () => true,
    });
    expect(events.status).to.equal(HTTP_FORBIDDEN);
    const page = await member.get(
      pageRoutePath("/settings/workspace/audit", "/pagelayout"),
      { validateStatus: () => true },
    );
    expect(page.status).to.equal(HTTP_FORBIDDEN);
  });

  it("lists the tenant's events to a role granted the audit permission", async () => {
    const id = await createContact(owner, { name: "Listed" });
    await waitForEvents(id, 1);
    const auditor = await memberWith([AUDIT_PERMISSION]);
    const today = new Date().toISOString().slice(0, DAY_LENGTH);

    const response = await auditor.get(
      `${EVENTS_URL}?filter_recordId=contains:${id.toUpperCase()}&filter_at=is:${today}&offset=0&limit=10`,
    );

    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    const page = AuditLogPage.parse(response.data);
    expect(page.total).to.equal(1);
    expect(page.results[0]).to.include({
      recordId: id,
      action: "create",
      actorId: ownerId,
    });
  });

  it("shows the id and the outcome of an agent's action that did not run", async () => {
    const recordId = `declined-${Date.now()}`;
    await RecordAuditEvent({
      tenantId: DEFAULT_TENANT_ID,
      table: AUDITED_CONTACTS_TABLE,
      recordId,
      action: "action",
      actionId: "send-reminder",
      outcome: "declined",
      changedFields: [],
      actor: { kind: "agent", id: ownerId, name: "Owner" },
      origin: { surface: "mcp" },
    });

    const response = await owner.get(
      `${EVENTS_URL}?filter_recordId=is:${recordId}&offset=0&limit=10`,
    );

    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    const page = AuditLogPage.parse(response.data);
    expect(page.results).to.have.length(1);
    expect(page.results[0]).to.include({
      action: "action",
      actionId: "send-reminder",
      outcome: "declined",
    });
  });
});

describe("[integration] an agent's writes through a member token", () => {
  const CLIENT = "audit-test-client";
  let owner: AxiosInstance;
  let ownerToken: string;
  let ownerId: string;
  let memberTokenId: string | undefined;
  let agent: AxiosInstance;

  before(async () => {
    const registered = await registerUser({ owner: true, name: "Owner" });
    ownerToken = registered.accessToken;
    owner = authorizedClient(ownerToken);
    ownerId = registered.userId;
    const issued = await issueMemberToken({
      userId: ownerId,
      tenantId: DEFAULT_TENANT_ID,
      scope: "read-write",
      ttlMs: 60_000,
      sessionId: claimsOf(ownerToken).sessionId,
      client: CLIENT,
    });
    memberTokenId = issued.id;
    const principal = await verifyMemberToken(issued.token);
    agent = authorizedClient(generateMemberAccessToken(principal).token);
  });

  it("records a write made with the data tools' token as the member's agent", async () => {
    const id = await createContact(owner, { name: "Before" });
    await waitForEvents(id, 1);

    const response = await agent.put(
      `${AUDITED_CONTACTS_LOCATION}/edit?id=${id}`,
      { name: "After" },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await waitForEvents(id, 2);
    expect(memberTokenId).to.be.a("string");
    expect(event.actor).to.deep.equal({
      kind: "agent",
      id: ownerId,
      name: "Owner",
    });
    expect(event.origin).to.deep.equal({
      surface: "mcp",
      client: CLIENT,
      tokenId: memberTokenId,
    });
  });

  it("refuses a token that claims to be an agent's without the DMS's signature", async () => {
    const id = await createContact(owner, { name: "Untouched" });
    await waitForEvents(id, 1);
    const forged = forge({
      ...claimsOf(ownerToken),
      id: ownerId,
      agent: { client: "forged", tokenId: "forged" },
    });

    const response = await authorizedClient(forged).put(
      `${AUDITED_CONTACTS_LOCATION}/edit?id=${id}`,
      { name: "Forged" },
    );

    expect(response.status).to.equal(HTTP_UNAUTHORIZED);
    const events = await eventsOf(id);
    expect(events.map((event) => event.actor.kind)).to.deep.equal(["user"]);
  });
});
