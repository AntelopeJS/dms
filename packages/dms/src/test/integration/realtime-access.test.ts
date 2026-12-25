import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import { removeTenantMember } from "../../pages/members";
import { buildUserNotificationTopic, getRealtimeBroker } from "../../realtime";
import {
  authorizedClient,
  loginUser,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { parseBody } from "../helpers/parse-body";
import { RealtimeClient } from "../helpers/realtime-client";

const SECURITY = pageRoutePath("/settings/user/security");
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;

const Sessions = z.array(z.object({ _id: z.string(), isCurrent: z.boolean() }));

interface Device {
  accessToken: string;
  refreshToken: string;
}

describe("[integration] realtime streams and the access behind them", () => {
  let user: RegisteredUser;
  let otherDevice: Device;
  const opened: RealtimeClient[] = [];

  const open = async (accessToken: string): Promise<RealtimeClient> => {
    const stream = await RealtimeClient.open(accessToken);
    opened.push(stream);
    return stream;
  };

  const notify = (marker: string) =>
    getRealtimeBroker().publish({
      topic: buildUserNotificationTopic(user.userId),
      type: marker,
      ts: Date.now(),
    });

  beforeEach(async () => {
    await resetDatabase();
    await registerUser({ owner: true });
    user = await registerUser();
    otherDevice = await loginUser(user.email, user.password);
  });

  afterEach(() => {
    for (const stream of opened.splice(0)) stream.close();
  });

  const signOuts = {
    "signs itself out": () =>
      authorizedClient(otherDevice.accessToken).post("/api/auth/logout", {
        token: otherDevice.refreshToken,
      }),
    "is signed out alone from the Security page": async () => {
      const other = parseBody(
        Sessions,
        await authorizedClient(otherDevice.accessToken).get(
          `${SECURITY}/sessions`,
        ),
      ).find(({ isCurrent }) => isCurrent);
      return authorizedClient(user.accessToken).delete(
        `${SECURITY}/sessions/${other?._id}`,
      );
    },
    "is signed out with the other sessions": () =>
      authorizedClient(user.accessToken).delete(`${SECURITY}/other-sessions`),
  };

  for (const [name, signOut] of Object.entries(signOuts)) {
    it(`ends the stream of a device that ${name}, and keeps the others`, async () => {
      const kept = await open(user.accessToken);
      const ended = await open(otherDevice.accessToken);
      await kept.openSession();
      await ended.openSession();

      expect((await signOut()).status).to.be.below(300);

      expect(await ended.ends()).to.equal(true);
      await notify("after-the-sign-out");
      expect(await kept.receives("after-the-sign-out")).to.equal(true);
      expect(ended.frames().join("\n")).to.not.include("after-the-sign-out");
    });
  }

  it("ends the tab's session of a member who is removed, and opens no other", async () => {
    const stream = await open(user.accessToken);
    const sessionId = await stream.openSession();

    await removeTenantMember(DEFAULT_TENANT_ID, user.userId);

    expect(await stream.receives("session-ended", sessionId)).to.equal(true);
    await notify("after-the-removal");
    expect(stream.frames().join("\n")).to.not.include("after-the-removal");
    expect((await stream.requestSession()).status).to.equal(HTTP_FORBIDDEN);
  });

  it("serves a platform owner without a membership", async () => {
    await removeTenantMember(DEFAULT_TENANT_ID, user.userId);
    await GetModel(UserModel).update(user.userId, { owner: true });
    const stream = await open(user.accessToken);
    expect((await stream.requestSession()).status).to.equal(HTTP_OK);
    await notify("for-the-owner");
    expect(await stream.receives("for-the-owner")).to.equal(true);
    expect(stream.isOpen()).to.equal(true);
  });
});
