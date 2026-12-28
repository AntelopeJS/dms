import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import type { MockupEngine } from "../../../mockup";
import {
  getSessionInfo,
  registerSession,
  unregisterSession,
} from "../../../realtime";
import { RealtimeController } from "../../../routes";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";
import { requestContextFixture } from "../../helpers/request-context";
import { userFixture } from "../../helpers/user-fixture";

const SPEC = JSON.stringify({
  version: 1,
  pages: [{ id: "home", title: "Home", tree: [] }],
});
const EDITED_SPEC = JSON.stringify({
  version: 1,
  pages: [{ id: "home", title: "Home page", tree: [] }],
});
const SESSION_HEADER = "x-realtime-session";
const VIEWER = "4f7c2a8e-1b3d-4c5e-8f9a-0b1c2d3e4f5a";
const POLL_MS = 20;
const BUDGET_MS = 3000;

const FeedFrame = z.object({
  topic: z.string(),
  type: z.string(),
  payload: z.record(z.string(), z.unknown()),
  ts: z.number(),
});
type FeedFrame = z.infer<typeof FeedFrame>;

/** What a tab posts to attach a feed. */
interface FeedBody {
  feed?: string;
  viewer?: string;
}

interface RecordedSession {
  id: string;
  frames: FeedFrame[];
}

let sessionCount = 0;

/** A session of `userId`'s on this instance, keeping the feed frames it is sent. */
function openSession(userId: string): RecordedSession {
  sessionCount += 1;
  const session: RecordedSession = {
    id: `feed-session-${sessionCount}`,
    frames: [],
  };
  registerSession(session.id, {
    user: userFixture({ _id: userId }),
    connectionId: "feed-connection",
    send: (eventName, data) => {
      if (eventName === "feed") session.frames.push(FeedFrame.parse(data));
    },
    close: async () => {
      unregisterSession(session.id);
    },
  });
  return session;
}

async function eventually(condition: () => boolean): Promise<boolean> {
  const deadline = Date.now() + BUDGET_MS;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return condition();
}

/** Closes `feed` as the tab of `session`, `userId`'s, does. */
function closeFeed(session: RecordedSession, feed: string, userId: string) {
  const context = requestContextFixture();
  context.rawRequest.headers[SESSION_HEADER] = session.id;
  return RealtimeController.prototype.closeFeed.call(
    undefined,
    context,
    { feed },
    userFixture({ _id: userId }),
  );
}

const typesOn = (session: RecordedSession, feed: string): string[] =>
  session.frames
    .filter((frame) => frame.topic === feed)
    .map((frame) => frame.type);

describe("[unit] mockup routes: event feeds on the realtime connection", () => {
  const served = serveMockupRoutes(SPEC);
  let owner: AxiosInstance;
  let ownerId: string;
  let engine: MockupEngine;
  let dir: string;
  const opened: RecordedSession[] = [];

  before(() => {
    ({ owner, ownerId, engine, dir } = served());
  });

  afterEach(async () => {
    for (const session of opened.splice(0)) unregisterSession(session.id);
    await writeFile(join(dir, "mockups", "desk", "spec.json"), SPEC);
  });

  const attach = (session: RecordedSession, path: string, body: FeedBody) =>
    owner.post(`${BASE}/${path}`, body, {
      headers: { [SESSION_HEADER]: session.id },
    });

  it("sends a mockup's state, then each change, on the session's feed, and nothing on a stream of its own (fails when the events need a connection per mockup tab)", async () => {
    const session = openSession(ownerId);
    opened.push(session);

    const answer = await attach(session, "desk/events/feed", {
      feed: "mockup-desk",
      viewer: VIEWER,
    });
    await writeFile(join(dir, "mockups", "desk", "spec.json"), EDITED_SPEC);
    const patched = await eventually(() =>
      typesOn(session, "mockup-desk").includes("patch"),
    );

    expect(answer.data).to.deep.equal({ ok: true });
    expect(patched).to.equal(true);
    const types = typesOn(session, "mockup-desk");
    expect(types.slice(0, 3)).to.deep.equal(["state", "build", "presence"]);
    expect(types.indexOf("patch")).to.be.greaterThan(types.indexOf("state"));
    expect(engine.streams.size).to.equal(0);
  });

  it("counts the feed's viewer on the mockup until its session ends, and stops watching then (fails when a closed tab keeps its viewer and the watch)", async () => {
    const session = openSession(ownerId);
    await attach(session, "desk/events/feed", {
      feed: "mockup-desk",
      viewer: VIEWER,
    });
    const presence = session.frames.find((frame) => frame.type === "presence");

    unregisterSession(session.id);

    expect(presence?.payload.viewers).to.have.length(1);
    expect(engine.store.isWatching()).to.equal(false);
  });

  it("ends a feed its tab closes before it is followed, so nobody stays on the mockup (fails when the feed is attached only once the first compile ends)", async () => {
    const session = openSession(ownerId);
    opened.push(session);
    const { store } = engine;
    const follow = store.subscribe.bind(store);
    const followCreated = store.subscribeCreated.bind(store);
    const closes: ReturnType<typeof closeFeed>[] = [];
    store.subscribe = async (...args) => {
      if (closes.length === 0) {
        closes.push(closeFeed(session, "mockup-desk", ownerId));
      }
      return follow(...args);
    };
    store.subscribeCreated = async (...args) => {
      closes.push(closeFeed(session, "created", ownerId));
      return followCreated(...args);
    };
    try {
      const desk = await attach(session, "desk/events/feed", {
        feed: "mockup-desk",
        viewer: VIEWER,
      });
      const created = await attach(session, "events/created/feed", {
        feed: "created",
      });

      expect(closes).to.deep.equal([{ ok: true }, { ok: true }]);
      expect(desk.data).to.deep.equal({ ok: false });
      expect(created.data).to.deep.equal({ ok: false });
      expect(store.isWatching()).to.equal(false);
    } finally {
      store.subscribe = follow;
      store.subscribeCreated = followCreated;
    }
  });

  it("ends a feed its tab closes, and its watch, and keeps the session and its other feeds (fails when closing one feed ends the tab's others, or leaves the mockup watched)", async () => {
    const session = openSession(ownerId);
    opened.push(session);
    await attach(session, "desk/events/feed", { feed: "mockup-desk" });
    await attach(session, "events/created/feed", { feed: "created" });

    const closed = closeFeed(session, "mockup-desk", ownerId);
    await mkdir(join(dir, "mockups", "fresh"), { recursive: true });
    await writeFile(
      join(dir, "mockups", "fresh", "spec.json"),
      JSON.stringify({ version: 1, title: "Fresh", pages: [] }),
    );
    const created = await eventually(
      () => typesOn(session, "created").length > 0,
    );

    expect(closed).to.deep.equal({ ok: true });
    expect(engine.store.isWatching()).to.equal(false);
    expect(created).to.equal(true);
    expect(
      session.frames.find((frame) => frame.topic === "created")?.payload,
    ).to.deep.equal({ name: "fresh", title: "Fresh" });
    expect(getSessionInfo(session.id)).to.not.equal(undefined);
  });

  it("refuses a feed on a session that is not the caller's, or that names no feed, and answers 404 for a mockup that does not exist (fails when a feed rides another user's connection)", async () => {
    const stranger = openSession("someone-else");
    const own = openSession(ownerId);
    opened.push(stranger, own);

    const onStranger = await attach(stranger, "desk/events/feed", {
      feed: "mockup-desk",
    });
    const noFeed = await attach(own, "events/created/feed", {});
    const missing = await attach(own, "nope/events/feed", { feed: "nope" });
    const leftOpen = closeFeed(own, "nope", ownerId);

    expect(onStranger.data).to.deep.equal({ ok: false });
    expect(noFeed.data).to.deep.equal({ ok: false });
    expect(missing.status).to.equal(404);
    expect(leftOpen).to.deep.equal({ ok: false });
    expect(stranger.frames).to.deep.equal([]);
  });
});
