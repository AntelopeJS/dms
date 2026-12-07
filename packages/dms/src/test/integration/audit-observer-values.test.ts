import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  AUDITED_CONTACTS_TABLE,
  AUDITED_CONTACTS_WRITES,
} from "../attachment-host/audited";
import {
  OUTSIDE_AUDITED_LOCATION,
  OUTSIDE_AUDITED_TABLE,
  OUTSIDE_AUDITED_WRITES,
} from "../attachment-host/audited-outside";
import { auditEventsOf, waitForAuditEvents } from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const HTTP_OK = 200;
const SETTLE_MS = 300;

const Created = z.object({ id: z.string() });
const RowCreated = z.object({ _id: z.string() });

const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

const eventsOfRow = (id: string, count: number) =>
  waitForAuditEvents(OUTSIDE_AUDITED_TABLE, id, count);

async function registerOwner(): Promise<AxiosInstance> {
  await resetDatabase();
  const registered = await registerUser({ owner: true, name: "Owner" });
  return authorizedClient(registered.accessToken);
}

async function insertRow(
  owner: AxiosInstance,
  body: Record<string, string>,
): Promise<string> {
  const response = await owner.post(OUTSIDE_AUDITED_WRITES, body);
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return Created.parse(response.data).id;
}

describe("[integration] the writes made outside a table view that opted in to their values", () => {
  let owner: AxiosInstance;

  before(async () => {
    owner = await registerOwner();
  });

  it("records an outside create's after values, and no secret or hidden field's", async () => {
    const id = await insertRow(owner, {
      name: "Ada",
      city: "London",
      apiKey: "key-create-1",
      internalNote: "note-create-1",
    });

    const [event] = await eventsOfRow(id, 1);
    await settle();

    expect(
      await auditEventsOf(OUTSIDE_AUDITED_TABLE, id),
      "an observer recording the write twice",
    ).to.have.length(1);
    expect(event.action).to.equal("create");
    expect(
      event.after,
      "an observer that records no value for an opted-in table, or one that records a field audit.fields does not list",
    ).to.deep.equal({ name: "Ada" });
    expect(event.before).to.equal(undefined);
    expect(
      event.changedFields,
      "a changed secret or hidden field left out of the names",
    ).to.include.members(["name", "city", "apiKey", "internalNote"]);
    expect(
      event.valueKinds,
      "a secret and a hidden field not marked as secrets",
    ).to.deep.equal({ apiKey: "secret", internalNote: "secret" });
    expect(event.recordLabel, "a record with no label").to.equal("Ada");
    expect(
      JSON.stringify(event),
      "a secret or hidden value in the stored event",
    ).to.not.match(/key-create-1|note-create-1/);
    expect(event.actor.kind).to.equal("user");
    expect(event.origin.surface).to.equal("dashboard");
  });

  it("records an outside update's before and after values for the field it set", async () => {
    const id = await insertRow(owner, { name: "Grace" });
    await eventsOfRow(id, 1);

    const response = await owner.put(`${OUTSIDE_AUDITED_WRITES}/${id}`, {
      name: "Grace H.",
      apiKey: "key-update-1",
      internalNote: "note-update-1",
    });
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await eventsOfRow(id, 2);
    await settle();

    expect(await auditEventsOf(OUTSIDE_AUDITED_TABLE, id)).to.have.length(2);
    expect(event.action).to.equal("update");
    expect(event.changedFields).to.have.members([
      "name",
      "apiKey",
      "internalNote",
    ]);
    expect(
      event.before,
      "an update that never asked the database for the row before it, or that records a secret or hidden value",
    ).to.deep.equal({ name: "Grace" });
    expect(
      event.after,
      "an update that records no value, or one that records a secret or hidden value",
    ).to.deep.equal({ name: "Grace H." });
    expect(event.valueKinds).to.deep.equal({
      apiKey: "secret",
      internalNote: "secret",
    });
    expect(
      event.recordLabel,
      "a label read from the row before the write",
    ).to.equal("Grace H.");
    expect(JSON.stringify(event)).to.not.match(/key-update-1|note-update-1/);
  });

  it("records an outside update that sets only a hidden field as a name with no value", async () => {
    const id = await insertRow(owner, { name: "Linus" });
    await eventsOfRow(id, 1);

    const response = await owner.put(`${OUTSIDE_AUDITED_WRITES}/${id}`, {
      internalNote: "note-hidden-only",
    });
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await eventsOfRow(id, 2);
    expect(event.changedFields).to.deep.equal(["internalNote"]);
    expect(
      event.after,
      "a hidden field's value recorded because audit.fields lists it",
    ).to.equal(undefined);
    expect(event.valueKinds).to.deep.equal({ internalNote: "secret" });
    expect(JSON.stringify(event)).to.not.match(/note-hidden-only/);
  });
});

describe("[integration] a delete made outside a table view that opted in to its values", () => {
  let owner: AxiosInstance;

  before(async () => {
    owner = await registerOwner();
  });

  it("records an outside delete as one delete event with the opted-in values the row had", async () => {
    const id = await insertRow(owner, {
      name: "Gone",
      city: "Paris",
      apiKey: "key-delete-1",
      internalNote: "note-delete-1",
    });
    await eventsOfRow(id, 1);

    const response = await owner.delete(`${OUTSIDE_AUDITED_WRITES}/${id}`);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, event] = await eventsOfRow(id, 2);
    await settle();

    expect(
      await auditEventsOf(OUTSIDE_AUDITED_TABLE, id),
      "a delete recorded twice",
    ).to.have.length(2);
    expect(event.action).to.equal("delete");
    expect(event.changedFields).to.deep.equal([]);
    expect(
      event.after,
      "a delete that records the values of a row that is gone",
    ).to.equal(undefined);
    expect(
      event.before,
      "a delete that never asked the database for the row before it, or that records a field audit.fields does not list",
    ).to.deep.equal({ name: "Gone" });
    expect(event.recordLabel, "a deleted record with no label").to.equal(
      "Gone",
    );
    expect(JSON.stringify(event)).to.not.match(/key-delete-1|note-delete-1/);
  });
});

describe("[integration] the table view of an opted-in table records its own writes once, without hidden values", () => {
  let owner: AxiosInstance;

  before(async () => {
    owner = await registerOwner();
  });

  it("leaves one event for a write of its own table view, with no hidden value", async () => {
    const created = await owner.post(`${OUTSIDE_AUDITED_LOCATION}/new`, {
      name: "Hopper",
      apiKey: "key-view-1",
      internalNote: "note-view-1",
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const { _id } = RowCreated.parse(created.data);
    await eventsOfRow(_id, 1);

    const edited = await owner.put(
      `${OUTSIDE_AUDITED_LOCATION}/edit?id=${_id}`,
      { name: "Hopper G.", internalNote: "note-view-2" },
    );
    expect(edited.status, JSON.stringify(edited.data)).to.equal(HTTP_OK);

    const events = await eventsOfRow(_id, 2);
    await settle();

    expect(
      await auditEventsOf(OUTSIDE_AUDITED_TABLE, _id),
      "the observer recording the table view's writes again",
    ).to.have.length(2);
    expect(events.map((event) => event.after)).to.deep.equal([
      { name: "Hopper" },
      { name: "Hopper G." },
    ]);
    expect(
      events[1].before,
      "a table view that records a hidden field's value",
    ).to.deep.equal({ name: "Hopper" });
    expect(events[0].valueKinds).to.deep.equal({
      apiKey: "secret",
      internalNote: "secret",
    });
    expect(events[1].valueKinds).to.deep.equal({ internalNote: "secret" });
    expect(JSON.stringify(events)).to.not.match(
      /key-view-1|note-view-1|note-view-2/,
    );
  });
});

describe("[integration] the writes made outside a table view that did not opt in", () => {
  let owner: AxiosInstance;

  before(async () => {
    owner = await registerOwner();
  });

  it("names the fields of an outside write and records no value, though the table view lists audit.fields", async () => {
    const response = await owner.post(AUDITED_CONTACTS_WRITES, {
      name: "Ada",
      apiKey: "key-not-opted-in",
    });
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    const { id } = Created.parse(response.data);

    const [event] = await waitForAuditEvents(AUDITED_CONTACTS_TABLE, id, 1);
    await settle();

    expect(event.action).to.equal("create");
    expect(event.changedFields).to.include.members(["name", "apiKey"]);
    expect(
      event.after,
      "a table that records the values of writes it did not opt in",
    ).to.equal(undefined);
    expect(event.before).to.equal(undefined);
    expect(
      event.valueKinds,
      "a table that reads the row it did not opt in",
    ).to.equal(undefined);
    expect(event.recordLabel).to.equal(undefined);
    expect(JSON.stringify(event)).to.not.match(/key-not-opted-in/);
  });
});
