import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { SessionModel, UserModel } from "@antelopejs/interface-dms/auth/db";
import { expect } from "chai";
import type { MockupEngine } from "../../../mockup";
import { registerSession, unregisterSession } from "../../../realtime";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { eventually, followEvents } from "../../helpers/mockup-events";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";
import { userFixture } from "../../helpers/user-fixture";

const SPEC = JSON.stringify({
  version: 1,
  pages: [{ id: "home", title: "Home", tree: [] }],
});
const CHECK_MS = 20_000;
const SETTLE_MS = 300;

const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

async function signOut(userId: string): Promise<void> {
  const sessions = GetModel(SessionModel);
  for (const { _id } of await sessions.getByUserId(userId)) {
    await sessions.delete(_id);
  }
}

const demote = async (userId: string): Promise<void> => {
  await GetModel(UserModel).update(userId, { owner: false });
};

/** Attaches the feeds of `desk` and of the created mockups to a session of the user's, and answers how to end it. */
async function openFeeds(userId: string, token: string): Promise<() => void> {
  const sessionId = `access-session-${userId}`;
  registerSession(sessionId, {
    user: userFixture({ _id: userId }),
    connectionId: "access-connection",
    send: () => undefined,
    close: async () => {
      unregisterSession(sessionId);
    },
  });
  for (const path of ["desk/events/feed", "events/created/feed"]) {
    const answer = await authorizedClient(token).post(
      `${BASE}/${path}`,
      { feed: path.replaceAll("/", "-") },
      { headers: { "x-realtime-session": sessionId } },
    );
    expect(answer.data).to.deep.equal({ ok: true });
  }
  return () => unregisterSession(sessionId);
}

describe("[unit] mockup routes: an open stream or feed whose user loses access", () => {
  const served = serveMockupRoutes(SPEC);
  let engine: MockupEngine;

  before(() => {
    ({ engine } = served());
  });

  beforeEach(() => mock.timers.enable({ apis: ["setInterval"] }));
  afterEach(() => mock.timers.reset());

  for (const [loss, lose] of [
    ["is no longer the platform owner", demote],
    ["signed out", signOut],
  ] as const) {
    it(`ends the stream of a user who ${loss} (fails a stream that checks its user once)`, async () => {
      const { accessToken, userId } = await registerUser({ owner: true });
      const stream = await followEvents("desk", accessToken);
      try {
        expect(engine.streams.size).to.equal(1);
        mock.timers.tick(CHECK_MS);
        await settle();
        expect(engine.streams.size, "a user who kept access").to.equal(1);

        await lose(userId);
        mock.timers.tick(CHECK_MS);

        expect(await eventually(() => engine.streams.size === 0)).to.equal(
          true,
        );
        expect(engine.store.isWatching()).to.equal(false);
      } finally {
        stream.close();
      }
    });

    it(`ends the feeds of a user who ${loss}, on a session that stays open`, async () => {
      const { accessToken, userId } = await registerUser({ owner: true });
      const close = await openFeeds(userId, accessToken);
      try {
        mock.timers.tick(CHECK_MS);
        await settle();
        expect(engine.store.isWatching(), "a user who kept access").to.equal(
          true,
        );

        await lose(userId);
        mock.timers.tick(CHECK_MS);

        expect(await eventually(() => !engine.store.isWatching())).to.equal(
          true,
        );
      } finally {
        close();
      }
    });
  }
});
