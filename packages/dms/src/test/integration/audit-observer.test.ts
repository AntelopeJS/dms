import { runWithRequestPrincipal } from "@antelopejs/interface-api";
import { currentAuditSource } from "@antelopejs/interface-dms/audit-trail";
import { bindVerifiedRequestIdentity } from "@antelopejs/interface-dms/auth";
import { USER_INVITES_TABLE_NAME } from "@antelopejs/interface-dms/db";
import {
  type AuditPrincipal,
  isAuditPrincipal,
} from "@antelopejs/interface-dms/internal/audit-principal";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { INVITE_USER_ACTION_ID } from "../../automation";
import {
  generateMemberAccessToken,
  issueMemberToken,
  verifyMemberToken,
} from "../../implementations/dms-auth";
import {
  AUDITED_CONTACTS_LOCATION,
  AUDITED_CONTACTS_TABLE,
} from "../attachment-host/audited";
import {
  OBSERVED_BUSINESS_EVENT,
  OBSERVED_CRON_NAME,
  OBSERVED_NOTES_ROUTE,
  OBSERVED_NOTES_TABLE,
} from "../attachment-host/observed-notes";
import {
  auditEventsOf,
  auditEventsOfTable,
  refuseAuditWrites,
  waitForAuditEvents,
  waitForTableAuditEvents,
} from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";
import { claimsOf } from "../helpers/data-tools";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";
import { requestContextFixture } from "../helpers/request-context";
import { captureErrors } from "../helpers/logging";
import { runAction } from "../helpers/automation-nodes";
import { seedMemberTenants, TENANT } from "../helpers/member-action-fixtures";

const HTTP_OK = 200;
const SETTLE_MS = 300;
const LOG_WAIT_MS = 5000;
const POLL_MS = 25;
const FAILURE_LOG = /\[dms\] the audit trail could not/;

const Created = z.object({ id: z.string() });
const ContactCreated = z.object({ _id: z.string() });
const Refusal = z.object({ refused: z.boolean() });
const Note = z.object({ title: z.string() });

const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
const eventsOf = (id: string) => auditEventsOf(OBSERVED_NOTES_TABLE, id);
const waitForEvents = (id: string, count: number) =>
  waitForAuditEvents(OBSERVED_NOTES_TABLE, id, count);

async function untilLogged(messages: string[]): Promise<void> {
  const deadline = Date.now() + LOG_WAIT_MS;
  while (!messages.some((message) => FAILURE_LOG.test(message))) {
    if (Date.now() > deadline) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

interface Owner {
  client: AxiosInstance;
  id: string;
  token: string;
}

async function registerOwner(): Promise<Owner> {
  await resetDatabase();
  const registered = await registerUser({ owner: true, name: "Owner" });
  return {
    client: authorizedClient(registered.accessToken),
    id: registered.userId,
    token: registered.accessToken,
  };
}

async function createNote(
  client: AxiosInstance,
  title: string,
  route = OBSERVED_NOTES_ROUTE,
): Promise<string> {
  const response = await client.post(route, { title });
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return Created.parse(response.data).id;
}

describe("[integration] a member's writes outside a table view reach the audit trail", () => {
  let owner: Owner;

  before(async () => {
    owner = await registerOwner();
  });

  it("records a custom route's insert once, as the member on the dashboard", async () => {
    const id = await createNote(owner.client, "Draft");

    const [event] = await waitForEvents(id, 1);
    await settle();

    expect(
      await eventsOf(id),
      "an observer recording the write twice",
    ).to.have.length(1);
    expect(event.tenantId).to.equal(DEFAULT_TENANT_ID);
    expect(event.action).to.equal("create");
    expect(event.changedFields).to.include("title");
    expect(event.before, "an observer that captures values").to.equal(
      undefined,
    );
    expect(event.after, "an observer that captures values").to.equal(undefined);
    expect(event.actor).to.deep.equal({
      kind: "user",
      id: owner.id,
      name: "Owner",
    });
    expect(event.origin.surface).to.equal("dashboard");
  });

  it("records a custom route's update with the field it set", async () => {
    const id = await createNote(owner.client, "Before");
    await waitForEvents(id, 1);

    const response = await owner.client.put(
      `${OBSERVED_NOTES_ROUTE}/${id}/title`,
      {
        title: "After",
      },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await waitForEvents(id, 2);
    expect(event.action).to.equal("update");
    expect(event.changedFields).to.deep.equal(["title"]);
    expect(event.actor.id).to.equal(owner.id);
  });

  it("records a custom route's delete as a delete that changed no field", async () => {
    const id = await createNote(owner.client, "Gone");
    await waitForEvents(id, 1);

    const response = await owner.client.delete(`${OBSERVED_NOTES_ROUTE}/${id}`);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await waitForEvents(id, 2);
    expect(event.action).to.equal("delete");
    expect(event.changedFields).to.deep.equal([]);
  });

  it("records the write of a service below the route, after timer hops, as the member", async () => {
    const id = await createNote(owner.client, "Before");
    await waitForEvents(id, 1);

    const response = await owner.client.put(
      `${OBSERVED_NOTES_ROUTE}/${id}/title-later`,
      { title: "Renamed later" },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await waitForEvents(id, 2);
    await settle();
    expect(
      await eventsOf(id),
      "a principal lost across async hops, or recorded twice",
    ).to.have.length(2);
    expect(event.action).to.equal("update");
    expect(event.actor).to.deep.equal({
      kind: "user",
      id: owner.id,
      name: "Owner",
    });
  });

  it("names the agent when the route is called with a member access token", async () => {
    const CLIENT = "audit-observer-client";
    const issued = await issueMemberToken({
      userId: owner.id,
      tenantId: DEFAULT_TENANT_ID,
      scope: "read-write",
      ttlMs: 60_000,
      sessionId: claimsOf(owner.token).sessionId,
      client: CLIENT,
    });
    const principal = await verifyMemberToken(issued.token);
    const agent = authorizedClient(generateMemberAccessToken(principal).token);

    const id = await createNote(agent, "By the agent");

    const [event] = await waitForEvents(id, 1);
    expect(event.actor, "an actor that ignores the agent claim").to.deep.equal({
      kind: "agent",
      id: owner.id,
      name: "Owner",
    });
    expect(event.origin).to.deep.equal({
      surface: "mcp",
      client: CLIENT,
      tokenId: issued.id,
    });
  });
});

describe("[integration] a business event reaches the audit trail", () => {
  let owner: Owner;

  before(async () => {
    owner = await registerOwner();
  });

  it("records a business event as an action named by the event, for the member", async () => {
    const id = await createNote(owner.client, "To publish");
    await waitForEvents(id, 1);

    const response = await owner.client.post(
      `${OBSERVED_NOTES_ROUTE}/${id}/publish`,
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await waitForEvents(id, 2);
    await settle();
    expect(await eventsOf(id)).to.have.length(2);
    expect(event.action).to.equal("action");
    expect(event.actionId).to.equal(OBSERVED_BUSINESS_EVENT);
    expect(event.changedFields).to.deep.equal([]);
    expect(event.recordLabel).to.equal("Published note");
    expect(event.tenantId).to.equal(DEFAULT_TENANT_ID);
    expect(event.actor).to.deep.equal({
      kind: "user",
      id: owner.id,
      name: "Owner",
    });
    expect(event.origin.surface).to.equal("dashboard");
  });

  it("refuses to record a business event that no member, cron or automation made", async () => {
    const response = await createClient().post(
      `${OBSERVED_NOTES_ROUTE}/anonymous-event`,
    );

    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    expect(Refusal.parse(response.data).refused).to.equal(true);
    await settle();
    expect(await eventsOf("anonymous")).to.deep.equal([]);
  });
});

describe("[integration] a write nobody made on a member's behalf", () => {
  let owner: Owner;

  before(async () => {
    owner = await registerOwner();
  });

  it("records an authenticated write and nothing for an unauthenticated one", async () => {
    const attributed = await createNote(owner.client, "Attributed");
    const anonymous = await createNote(
      createClient(),
      "Anonymous",
      `${OBSERVED_NOTES_ROUTE}/anonymous`,
    );

    await waitForEvents(attributed, 1);
    await settle();
    expect(
      await eventsOf(anonymous),
      "an observer that records writes nobody can be named for",
    ).to.deep.equal([]);
    expect(
      (await auditEventsOfTable(OBSERVED_NOTES_TABLE)).map(
        (event) => event.recordId,
      ),
      "the unauthenticated write's row",
    ).to.not.include(anonymous);
  });

  it("records a cron job's write as the system, with the cron's name", async () => {
    const response = await createClient().post(`${OBSERVED_NOTES_ROUTE}/cron`);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    const { id } = Created.parse(response.data);

    const [event] = await waitForEvents(id, 1);
    await settle();

    expect(await eventsOf(id)).to.have.length(1);
    expect(
      event.actor,
      "a cron attributed to nobody or to a member",
    ).to.deep.equal({
      kind: "system",
      id: OBSERVED_CRON_NAME,
      name: OBSERVED_CRON_NAME,
    });
    expect(event.origin).to.deep.equal({ surface: "cron" });
    expect(event.tenantId).to.equal(DEFAULT_TENANT_ID);
    expect(event.action).to.equal("create");
  });

  it("records a write inside a dms-automation step as the procedure, with its run, though no wrapper ran", async () => {
    const response = await createClient().post(
      `${OBSERVED_NOTES_ROUTE}/automation-step`,
      { procedureId: "nightly-digest", runId: "nightly-digest-run-1" },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    const { id } = Created.parse(response.data);

    const [event] = await waitForEvents(id, 1);
    await settle();

    expect(
      await eventsOf(id),
      "a step's write recorded twice or not at all",
    ).to.have.length(1);
    expect(
      event.actor,
      "a step with no wrapper attributed to nobody or to a member",
    ).to.deep.equal({
      kind: "system",
      id: "nightly-digest",
      name: "nightly-digest",
    });
    expect(event.origin, "an origin that drops the run").to.deep.equal({
      surface: "automation",
      runId: "nightly-digest-run-1",
    });
    expect(event.tenantId).to.equal(DEFAULT_TENANT_ID);
    expect(event.action).to.equal("create");
  });

  it("keeps the route's write and logs the failure when the audit trail cannot store the event", async () => {
    const id = await createNote(owner.client, "Kept");
    await waitForEvents(id, 1);
    const logged = captureErrors();
    const allowAuditWrites = await refuseAuditWrites();
    try {
      const response = await owner.client.put(
        `${OBSERVED_NOTES_ROUTE}/${id}/title`,
        {
          title: "Kept anyway",
        },
      );
      expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
      const row = await owner.client.get(`${OBSERVED_NOTES_ROUTE}/${id}`);
      expect(Note.parse(row.data).title).to.equal("Kept anyway");
      await untilLogged(logged.messages);
      expect(
        logged.messages.some((message) => FAILURE_LOG.test(message)),
        `an observer that swallows its failures in silence: ${JSON.stringify(logged.messages)}`,
      ).to.equal(true);
    } finally {
      await allowAuditWrites();
      logged.restore();
    }
  });
});

describe("[integration] a table view's write is recorded once, by the table view", () => {
  let owner: AxiosInstance;

  async function settledEvents(id: string, count: number) {
    await waitForAuditEvents(AUDITED_CONTACTS_TABLE, id, count);
    await settle();
    return auditEventsOf(AUDITED_CONTACTS_TABLE, id);
  }

  before(async () => {
    await resetDatabase();
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = authorizedClient(registered.accessToken);
  });

  it("leaves exactly one event for a create, the table view's own", async () => {
    const response = await owner.post(`${AUDITED_CONTACTS_LOCATION}/new`, {
      name: "Ada",
    });
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    const { _id } = ContactCreated.parse(response.data);

    const events = await settledEvents(_id, 1);

    expect(
      events,
      "an observer duplicating the table view's event",
    ).to.have.length(1);
    expect(
      events[0].after,
      "the observer's value-less event instead of the table view's",
    ).to.deep.equal({ name: "Ada" });
  });

  it("leaves exactly one more event for an edit, the table view's own", async () => {
    const created = await owner.post(`${AUDITED_CONTACTS_LOCATION}/new`, {
      name: "Grace",
    });
    const { _id } = ContactCreated.parse(created.data);
    await settledEvents(_id, 1);

    const response = await owner.put(
      `${AUDITED_CONTACTS_LOCATION}/edit?id=${_id}`,
      { name: "Grace H." },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const events = await settledEvents(_id, 2);
    expect(events.map((event) => event.action)).to.deep.equal([
      "create",
      "update",
    ]);
    expect(events[1].before).to.deep.equal({ name: "Grace" });
  });

  it("leaves exactly one more event for an archive and a delete, the table view's own", async () => {
    const created = await owner.post(`${AUDITED_CONTACTS_LOCATION}/new`, {
      name: "Linus",
    });
    const { _id } = ContactCreated.parse(created.data);
    await settledEvents(_id, 1);

    const archived = await owner.put(
      `${AUDITED_CONTACTS_LOCATION}/archive?ids=${_id}`,
    );
    expect(archived.status, JSON.stringify(archived.data)).to.equal(HTTP_OK);
    await settledEvents(_id, 2);
    const deleted = await owner.delete(
      `${AUDITED_CONTACTS_LOCATION}/delete?id=${_id}`,
    );
    expect(deleted.status, JSON.stringify(deleted.data)).to.equal(HTTP_OK);

    const events = await settledEvents(_id, 3);
    expect(events.map((event) => event.action)).to.deep.equal([
      "create",
      "archive",
      "delete",
    ]);
    expect(events[2].before).to.deep.equal({ name: "Linus" });
  });
});

describe("[integration] an automation's write reaches the audit trail", () => {
  before(seedMemberTenants);

  it("records dms.invite-user's invitation in its tenant, as the procedure, once", async () => {
    await runAction(
      INVITE_USER_ACTION_ID,
      { email: "newcomer@test.local", tenantId: TENANT, sendEmail: false },
      { procedureId: "onboard" },
    );

    const events = await waitForTableAuditEvents(
      USER_INVITES_TABLE_NAME,
      1,
      TENANT,
    );
    await settle();

    expect(
      await auditEventsOfTable(USER_INVITES_TABLE_NAME, TENANT),
      "the invitation recorded twice",
    ).to.have.length(1);
    expect(events[0].action).to.equal("create");
    expect(events[0].tenantId).to.equal(TENANT);
    expect(events[0].actor, "an automation attributed to nobody").to.deep.equal(
      {
        kind: "system",
        id: "onboard",
        name: "onboard",
      },
    );
    expect(
      events[0].origin,
      "an origin that drops the run the action ran in",
    ).to.deep.equal({ surface: "automation", runId: "onboard-run" });
    expect(
      await auditEventsOfTable(USER_INVITES_TABLE_NAME, DEFAULT_TENANT_ID),
      "an invitation filed under the caller's tenant instead of the one written",
    ).to.deep.equal([]);
  });
});

describe("[integration] a request a tenant guard verified reaches the audit trail", () => {
  let owner: Owner;

  before(async () => {
    owner = await registerOwner();
  });

  it("records the write behind AuthTenantMember as the member", async () => {
    const id = await createNote(owner.client, "Before");
    await waitForEvents(id, 1);

    const response = await owner.client.put(
      `${OBSERVED_NOTES_ROUTE}/${id}/title-as-member`,
      { title: "After" },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await waitForEvents(id, 2);
    expect(
      event.actor,
      "a principal bound only by the auth decorators, not by the tenant guards",
    ).to.deep.equal({ kind: "user", id: owner.id, name: "Owner" });
  });
});

describe("[integration] the audit source of an identity the DMS bound", () => {
  const IDENTITY = { id: "environment:preview", tenantId: "preview-tenant" };

  function boundContext(): AuditPrincipal {
    const ctx = requestContextFixture(undefined, "Bearer environment-key");
    bindVerifiedRequestIdentity(ctx, IDENTITY);
    const { principal } = ctx;
    if (!isAuditPrincipal(principal)) {
      throw new Error("the identity bound no audit principal");
    }
    return principal;
  }

  before(resetDatabase);

  it("names a credential that stands for no member as the system", async () => {
    const source = await runWithRequestPrincipal(boundContext(), () =>
      currentAuditSource(),
    );

    expect(source?.tenantId).to.equal(IDENTITY.tenantId);
    expect(
      source?.actor,
      "a credential with no user row attributed to a member",
    ).to.deep.equal({
      kind: "system",
      id: IDENTITY.id,
      name: IDENTITY.id,
    });
    expect(source?.origin.surface).to.equal("dashboard");
  });

  it("resolves the source once, however many writes ask for it", () => {
    const principal = boundContext();

    expect(
      principal.auditSource(),
      "a resolver that reads the member again for each write",
    ).to.equal(principal.auditSource());
  });
});
