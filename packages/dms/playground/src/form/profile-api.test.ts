import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { mock, test } from "node:test";
import {
  HTTPResult,
  IsHTTPResult,
  type RequestContext,
} from "@antelopejs/interface-api";
import { ImplementInterface } from "@antelopejs/interface-core";
import {
  GetModel,
  RegisterSchema,
} from "@antelopejs/interface-database-decorators";
import { SaveComponentFiles } from "@antelopejs/interface-dms/attachments";
import { ToE164 } from "@antelopejs/interface-dms/base/data-types/internal/phone-number";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import { ProfileAPIController } from "./profile-api";
import { type Profile, ProfileModel } from "./profile-database";

fireAndForget(RegisterSchema(CORE_SCHEMA_NAME), "demo schema");

const HTTP_BAD_REQUEST = 400;

ImplementInterface(
  { SaveComponentFiles },
  {
    SaveComponentFiles: async (request, save) =>
      (await save({ ...request.submitted })).result,
  },
);

ImplementInterface({ ToE164 }, { ToE164: (text) => text });

const isBadRequest = (error: Error) =>
  IsHTTPResult(error) && error.getStatus() === HTTP_BAD_REQUEST;

function requestContext(): RequestContext {
  const rawRequest = new IncomingMessage(new Socket());
  return {
    rawRequest,
    rawResponse: new ServerResponse(rawRequest),
    url: new URL("http://localhost/api/profile/first/update"),
    routeParameters: {},
    response: new HTTPResult(),
  };
}

/** The profile routes over one row in memory; `hold` delays the next write until it resolves. */
function profileDemo() {
  let row: Partial<Profile> | undefined;
  let held: Promise<void> | undefined;
  const model = GetModel(ProfileModel);
  mock.method(model, "get", async () => row && { ...row });
  mock.method(model, "insert", async (created: Partial<Profile>) => {
    row = { ...created };
  });
  mock.method(model, "update", async (_id: string, patch: Partial<Profile>) => {
    const pending = held;
    held = undefined;
    await pending;
    row = { ...row, ...patch };
  });
  const controller = new ProfileAPIController();
  controller.model = model;
  return {
    controller,
    row: () => row,
    hold: (until: Promise<void>) => {
      held = until;
    },
    save: (body: Partial<Profile>) =>
      controller.updateFirstProfile(requestContext(), body),
  };
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("the profile route saves what its forms load, and no value they refuse nor a field they do not show", async () => {
    const demo = profileDemo();
    const loaded = await demo.controller.getFirstProfile();
    await demo.save(loaded);
    assert.deepEqual(demo.row()?.birthDate, loaded.birthDate);
    for (const refused of [
      { email: "not-an-email" },
      { experience: 999 },
      { country: "zz" },
      { mastodonUrl: "not a url" },
    ]) {
      await assert.rejects(demo.save(refused), isBadRequest);
    }
    await demo.save({ userId: "someone-else", city: "Ghent" });
    assert.equal(demo.row()?.userId, loaded.userId);
    assert.equal(demo.row()?.city, "Ghent");
  }),
  test("a slow save of one profile form keeps the dates another form saved meanwhile; writing the dates it read puts the old ones back", async () => {
    const demo = profileDemo();
    await demo.controller.getFirstProfile();
    let release = () => {};
    demo.hold(
      new Promise((done) => {
        release = done;
      }),
    );
    const slow = demo.save({ jobTitle: "Lead" });
    await new Promise((done) => setImmediate(done));
    const vacationDates = { start: "2026-08-01", end: "2026-08-15" };
    await demo.save({ vacationDates });
    release();
    await slow;
    const saved = demo.row()?.vacationDates;
    assert.deepEqual(
      [saved?.start, saved?.end].map((day) => new Date(day ?? "")),
      [new Date(vacationDates.start), new Date(vacationDates.end)],
    );
    assert.equal(demo.row()?.jobTitle, "Lead");
  }),
]);
