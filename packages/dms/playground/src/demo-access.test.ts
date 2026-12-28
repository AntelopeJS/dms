import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { test } from "node:test";
import { HTTPResult, type RequestContext } from "@antelopejs/interface-api";
import { ImplementInterface } from "@antelopejs/interface-core";
import { bindVerifiedRequestIdentity } from "@antelopejs/interface-dms/auth";
import { User } from "@antelopejs/interface-dms/auth/db";
import { permissionGuards } from "@antelopejs/interface-dms/internal/permission-guards";
import {
  internal as realtime,
  PublishMessage,
  type RealtimeMessage,
} from "@antelopejs/interface-dms/realtime";
import { CalendarRosterController } from "./calendar/roster/api";
import { addDays, todayKey } from "./calendar/time";
import { FormConfirmAPIController } from "./form/confirm/api";
import { FormFieldTypesAPIController } from "./form/field-types-api";
import { NotificationAPIController } from "./notification/notification-api";
import { PageNotificationTest } from "./notification/test-notification/page";
import { PINGS_TOPIC, RealtimeDemoController } from "./realtime/api";

const LUXEMBOURG_PERSON = "englebert";
const user = new User();

const handlers = new Map<string, (message: RealtimeMessage) => void>();
const published: RealtimeMessage[] = [];

ImplementInterface(
  { PublishMessage },
  {
    PublishMessage: async (topic, type, options) => {
      const message = { topic, type, ts: Date.now(), ...options };
      published.push(message);
      handlers.get(topic)?.(message);
    },
  },
);
realtime.SubscribeMessage.onRegister((_id, topic, handler) => {
  handlers.set(topic, handler);
});

/** A request a member of this workspace signed, for the entries of this month. */
function requestOf(tenantId: string): RequestContext {
  const today = todayKey();
  const query = `from=${addDays(today, -7)}&to=${addDays(today, 21)}`;
  const rawRequest = new IncomingMessage(new Socket());
  const context: RequestContext = {
    rawRequest,
    rawResponse: new ServerResponse(rawRequest),
    url: new URL(`http://playground.test/?${query}`),
    routeParameters: {},
    response: new HTTPResult(),
  };
  bindVerifiedRequestIdentity(context, { id: "member", tenantId });
  return context;
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("the notification routes ask for the permission of their page; fails on a controller guarded by another page or by none", () => {
    const guard = permissionGuards
      .values()
      .find(({ site }) => site.startsWith(NotificationAPIController.name));
    assert.equal(guard?.target, PageNotificationTest);
  }),
  test("a ping and the list of received pings belong to one workspace; fails on a message that names no workspace", async () => {
    const controller = new RealtimeDemoController();
    await controller.ping(requestOf("acme"), user);
    assert.ok(published.length > 0);
    assert.deepEqual(
      new Set(published.map(({ tenantId }) => tenantId)),
      new Set(["acme"]),
    );
    assert.ok(published.some(({ topic }) => topic === PINGS_TOPIC));
    assert.equal(controller.list(requestOf("acme"), user).items.length, 1);
    assert.equal(controller.list(requestOf("globex"), user).items.length, 0);
  }),
  test("a save writes the editable fields of its form; fails when a read-only field changes", async () => {
    const confirm = new FormConfirmAPIController();
    const { owner, status } = confirm.get();
    const saved = await confirm.save({
      name: "Renamed",
      owner: "ines@acme.io",
      status: "Archived",
    });
    assert.deepEqual(
      { name: saved.name, owner: saved.owner, status: saved.status },
      { name: "Renamed", owner, status },
    );
    const types = new FormFieldTypesAPIController();
    const { billingEmail } = types.get();
    await types.save({ billingEmail: "ines@acme.io", region: "us" });
    assert.equal(types.get().billingEmail, billingEmail);
  }),
  test("the Luxembourg roster refuses an update and a delete alike; fails when one of the two is accepted", () => {
    const roster = new CalendarRosterController();
    const entries = () =>
      roster
        .list(requestOf("acme"))
        .events.filter(({ resourceIds }) =>
          resourceIds?.includes(LUXEMBOURG_PERSON),
        );
    const [entry] = entries();
    const held = entries().length;
    assert.ok(entry);
    const day = entry.start.slice(0, 10);
    for (const change of [
      { kind: "delete", id: entry.id },
      { kind: "update", id: entry.id, patch: { title: "Changed" } },
    ]) {
      const { errors } = roster.save(
        { changes: [change], from: day, to: day, view: "weeks" },
        user,
      );
      assert.equal(errors?.[0]?.field, "resourceIds", change.kind);
    }
    assert.equal(entries().length, held);
  }),
]);
