import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db/models";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import Redis from "ioredis";
import { z } from "zod";
import {
  type CursorPlace,
  LiveStudio,
  type StagingMockup,
  STUDIO_PERMISSION_ID,
} from "../../mockup/staging";
import {
  getRealtimeBroker,
  InMemoryBroker,
  type RealtimeBroker,
  RedisBroker,
  setRealtimeBroker,
} from "../../realtime";
import { authorizedClient, registerUser } from "../helpers/auth";
import { freshTenantId, newMember } from "../helpers/data-tools";
import { createKv } from "../helpers/kv-store";
import { openSession, type RecordedSession } from "../helpers/mockup-events";
import { nameOf } from "../helpers/mockup-history";
import { RealtimeClient } from "../helpers/realtime-client";
import { parseFrameData } from "../helpers/sse-frames";
import { API, MOCKUP, serveStagingStudio } from "../helpers/studio-staging";

const LIVE = "/api/realtime/studio";
/** The version the staging shows of the mockup. */
const SHOWN = 2;
const ROLES = pageRoutePath("/settings/workspace/roles");
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const WAIT_MS = 5000;
const POLL_MS = 20;
/** Longer than a feed takes to pass a cursor on: a frame not there by then is not coming. */
const SETTLED_MS = 600;

const SessionFrame = z.object({
  sessionId: z.string(),
  event: z.string(),
  data: z.unknown(),
});
const FeedFrame = z.object({
  type: z.string(),
  payload: z.record(z.string(), z.unknown()),
});
const Cursor = z.object({
  id: z.string(),
  name: z.string(),
  version: z.number(),
  page: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
});
const CursorsFrame = z.object({
  reset: z.boolean().optional(),
  cursors: z.array(Cursor),
  gone: z.array(z.string()),
});
const FeedbackFrame = z.object({
  conversations: z.array(z.unknown()),
  feedback: z.array(z.object({ id: z.string() }).loose()),
});

const KeptEntry = z.object({ cursor: z.object({ id: z.string() }) });

async function within(holds: () => boolean): Promise<boolean> {
  const deadline = Date.now() + WAIT_MS;
  while (!holds()) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return true;
}

const settled = () => new Promise((resolve) => setTimeout(resolve, SETTLED_MS));

/** One tab of a member on the staging: its stream, its session, and the frames of the mockup it follows live. */
class Tab {
  private constructor(
    readonly http: AxiosInstance,
    private readonly stream: RealtimeClient,
    private readonly session: string,
  ) {}

  static async open(accessToken: string): Promise<Tab> {
    const stream = await RealtimeClient.open(accessToken);
    return new Tab(
      authorizedClient(accessToken),
      stream,
      await stream.openSession(),
    );
  }

  private get headers() {
    return { headers: { "x-realtime-session": this.session } };
  }

  follow(version = SHOWN) {
    return this.http.post<unknown>(
      `${LIVE}/${MOCKUP}/feed`,
      { feed: "feed:live", version },
      this.headers,
    );
  }

  move(place: CursorPlace) {
    return this.http.put<unknown>(
      `${LIVE}/${MOCKUP}/cursor`,
      place,
      this.headers,
    );
  }

  private payloads(type: string): unknown[] {
    return this.stream.frames().flatMap((frame) => {
      if (!frame.startsWith("event: session\n")) return [];
      const { sessionId, event, data } = parseFrameData(SessionFrame, frame);
      if (sessionId !== this.session || event !== "feed") return [];
      const feed = FeedFrame.parse(data);
      return feed.type === type ? [feed.payload] : [];
    });
  }

  /** The cursors the tab shows now, by id, from every cursors frame it was sent. */
  cursors(): Map<string, z.infer<typeof Cursor>> {
    const shown = new Map<string, z.infer<typeof Cursor>>();
    for (const payload of this.payloads("cursors")) {
      const frame = CursorsFrame.parse(payload);
      if (frame.reset) shown.clear();
      for (const cursor of frame.cursors) shown.set(cursor.id, cursor);
      for (const id of frame.gone) shown.delete(id);
    }
    return shown;
  }

  cursorFrames(): number {
    return this.payloads("cursors").length;
  }

  /** What the last feedback frame the tab was sent holds. */
  feedback(): z.infer<typeof FeedbackFrame> | undefined {
    const last = this.payloads("feedback").at(-1);
    return last === undefined ? undefined : FeedbackFrame.parse(last);
  }

  feedbackFrames(): number {
    return this.payloads("feedback").length;
  }

  /** Whether the tab shows, in time, a cursor named `name` placed as `place`. */
  shows(name: string, place: Partial<CursorPlace>): Promise<boolean> {
    return within(() =>
      [...this.cursors().values()].some(
        (cursor) =>
          cursor.name === name &&
          JSON.stringify({ ...cursor, ...place }) === JSON.stringify(cursor),
      ),
    );
  }

  /** Whether its last feedback frame comes to hold what a reload reads now. */
  async readsAsReload(): Promise<boolean> {
    const { data } = await this.http.get<StagingMockup>(`${API}/${MOCKUP}`);
    const reload = {
      conversations: data.file.conversations,
      feedback: data.feedback,
    };
    const same = () =>
      JSON.stringify(this.feedback()) === JSON.stringify(reload);
    return within(same);
  }

  close(): void {
    this.stream.close();
  }
}

/** Serves the staging to the tests of a suite, with a role that reads the mockups, and closes the tabs each test opened. */
function liveStaging() {
  serveStagingStudio();
  const tabs: Tab[] = [];
  const role = { id: "" };

  const member = async (name: string) =>
    (await registerUser({ name, roles_ids: [role.id] })).accessToken;

  const tab = async (accessToken: string) => {
    const opened = await Tab.open(accessToken);
    tabs.push(opened);
    return opened;
  };

  const following = async (accessToken: string, version = SHOWN) => {
    const opened = await tab(accessToken);
    const followed = await opened.follow(version);
    expect(followed.status, JSON.stringify(followed.data)).to.equal(HTTP_OK);
    expect(followed.data).to.deep.equal({ ok: true });
    return opened;
  };

  beforeEach(async () => {
    [role.id] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
      name: "Reads the mockups",
      permissions: [STUDIO_PERMISSION_ID],
    });
  });

  afterEach(() => {
    for (const opened of tabs.splice(0)) opened.close();
  });

  return { role, member, tab, following };
}

describe("[integration] the Studio on a staging, live cursors", () => {
  const { member, tab, following } = liveStaging();

  it("shows a member's cursor, with their name, to the other members of their workspace on the same version, and to no one else (fails when a cursor reaches another workspace, another version, a member without the permission or its own tab)", async () => {
    const anna = await following(await member("Anna Martin"));
    const ben = await following(await member("Ben Carter"));
    const older = await following(await member("Carl Older"), SHOWN - 1);
    const outsider = await newMember(freshTenantId("live"), [
      STUDIO_PERMISSION_ID,
    ]);
    const elsewhere = await following(outsider.accessToken);
    const without = await tab(
      (await registerUser({ name: "Eve Without" })).accessToken,
    );

    const moved = await ben.move({
      version: SHOWN,
      page: "sale",
      x: 120,
      y: 340,
    });

    expect(moved.data).to.deep.equal({ ok: true });
    expect(
      await anna.shows("Ben Carter", { page: "sale", x: 120, y: 340 }),
    ).to.equal(true);
    await settled();
    expect(ben.cursors().size, "its own tab").to.equal(0);
    expect(older.cursors().size, "another version").to.equal(0);
    expect(elsewhere.cursors().size, "another workspace").to.equal(0);
    expect((await without.follow()).status).to.equal(HTTP_FORBIDDEN);
    expect(
      (await without.move({ version: SHOWN, page: "sale", x: 1, y: 1 })).status,
    ).to.equal(HTTP_FORBIDDEN);
  });

  it("shows a cursor again once its member looks at the same version, and takes it away when they point nowhere or leave (fails when a cursor stays after its tab moved away or closed)", async () => {
    const anna = await following(await member("Anna Martin"));
    const ben = await following(await member("Ben Carter"), SHOWN - 1);
    await ben.move({ version: SHOWN - 1, page: "sale", x: 5, y: 5 });
    await settled();
    expect(anna.cursors().size).to.equal(0);

    await ben.move({ version: SHOWN, page: "sale", x: 10, y: 20 });
    expect(await anna.shows("Ben Carter", { x: 10, y: 20 })).to.equal(true);
    await ben.move({ version: SHOWN });
    expect(await anna.shows("Ben Carter", { page: undefined })).to.equal(true);

    ben.close();
    expect(await within(() => anna.cursors().size === 0)).to.equal(true);
  });
});

describe("[integration] the Studio on a staging, live comments and access", () => {
  const { role, member, following } = liveStaging();

  it("sends what the members write, reply and delete as a reload reads it (fails when a live frame differs from GET /api/studio/:name, or keeps a deleted comment's replies)", async () => {
    const annaToken = await member("Anna Martin");
    const anna = await following(annaToken);
    const ben = await following(await member("Ben Carter"));
    expect(await anna.readsAsReload()).to.equal(true);

    const written = await ben.http.put(
      `${API}/${MOCKUP}/comments/ben-comment`,
      {
        page: "sale",
        x: 40,
        y: 50,
        text: "The total needs a currency",
      },
    );
    expect(written.status).to.equal(HTTP_OK);
    expect(await within(() => anna.feedback()?.feedback.length === 1)).to.equal(
      true,
    );
    expect(await anna.readsAsReload()).to.equal(true);

    await anna.http.put(`${API}/${MOCKUP}/replies/anna-reply`, {
      comment: "ben-comment",
      text: "Euros, please",
    });
    expect(await within(() => ben.feedback()?.feedback.length === 2)).to.equal(
      true,
    );
    await ben.http.delete(`${API}/${MOCKUP}/comments/ben-comment`);

    expect(await within(() => anna.feedback()?.feedback.length === 0)).to.equal(
      true,
    );
    expect(await anna.readsAsReload()).to.equal(true);
  });

  it("stops sending to a member the moment their role loses the permission (fails when the feed outlives the permission)", async () => {
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
    const anna = await following(await member("Anna Martin"));
    const ben = await following(
      (
        await registerUser({
          name: "Ben Carter",
          roles_ids: await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
            name: "Keeps the mockups",
            permissions: [STUDIO_PERMISSION_ID],
          }),
        })
      ).accessToken,
    );
    await ben.move({ version: SHOWN, page: "sale", x: 1, y: 1 });
    expect(await anna.shows("Ben Carter", { x: 1, y: 1 })).to.equal(true);

    const saved = await owner.put(`${ROLES}/${role.id}`, {
      name: "Reads the mockups",
      permissions: [],
    });
    expect(saved.status, JSON.stringify(saved.data)).to.be.below(300);
    await settled();
    const cursorFrames = anna.cursorFrames();
    const feedbackFrames = anna.feedbackFrames();
    await ben.move({ version: SHOWN, page: "sale", x: 2, y: 2 });
    await ben.http.put(`${API}/${MOCKUP}/comments/after-loss`, {
      page: "sale",
      x: 1,
      y: 1,
      text: "Written after Anna lost the mockups",
    });
    await settled();

    expect(anna.cursorFrames()).to.equal(cursorFrames);
    expect(anna.feedbackFrames()).to.equal(feedbackFrames);
    expect(
      (await anna.move({ version: SHOWN, page: "sale", x: 3, y: 3 })).status,
    ).to.equal(HTTP_FORBIDDEN);
  });

  it("gives a tab that comes back every cursor and every word it missed (fails when a feed attached again starts empty)", async () => {
    const annaToken = await member("Anna Martin");
    const first = await following(annaToken);
    const ben = await following(await member("Ben Carter"));
    first.close();

    await ben.move({ version: SHOWN, page: "sale", x: 70, y: 80 });
    await ben.http.put(`${API}/${MOCKUP}/comments/while-away`, {
      page: "sale",
      x: 1,
      y: 1,
      text: "Written while Anna was offline",
    });
    const back = await following(annaToken);

    expect(await back.shows("Ben Carter", { x: 70, y: 80 })).to.equal(true);
    expect(await within(() => back.feedback()?.feedback.length === 1)).to.equal(
      true,
    );
    expect(await back.readsAsReload()).to.equal(true);
  });
});

describe("[integration] the Studio on a staging, live across a gap in Redis", () => {
  const { member, following } = liveStaging();
  const kv = createKv();
  const client = new Redis({ lazyConnect: true });
  const subscriber = client.duplicate();
  const link = { isUp: true };
  class GappedBroker extends RedisBroker {
    getKvStore() {
      return kv;
    }
  }
  let previous: RealtimeBroker;
  const mocked: Array<{ mock: { restore: () => void } }> = [];

  before(() => {
    mocked.push(
      mock.method(client, "duplicate", () => subscriber),
      mock.method(client, "publish", async (_: string, message: string) => {
        if (link.isUp) subscriber.emit("message", "dms:realtime", message);
        return 1;
      }),
      mock.method(subscriber, "subscribe", async () => 1),
      mock.method(subscriber, "ping", async () => "PONG"),
    );
    previous = getRealtimeBroker();
    setRealtimeBroker(new GappedBroker(async () => client));
  });

  after(() => {
    setRealtimeBroker(previous);
    for (const method of mocked) method.mock.restore();
    client.disconnect();
    subscriber.disconnect();
  });

  it("gives a tab what the members wrote and where they point while the server's Redis subscription was down, once it is back (fails when what was told during the gap waits for the next write)", async () => {
    const anna = await following(await member("Anna Martin"));
    const ben = await following(await member("Ben Carter"));
    expect(await anna.readsAsReload()).to.equal(true);

    link.isUp = false;
    subscriber.emit("close");
    await ben.move({ version: SHOWN, page: "sale", x: 5, y: 6 });
    await ben.http.put(`${API}/${MOCKUP}/comments/in-the-gap`, {
      page: "sale",
      x: 1,
      y: 1,
      text: "Written while the server's Redis subscription was down",
    });
    await settled();
    expect(anna.feedback()?.feedback).to.deep.equal([]);
    expect([...anna.cursors().values()]).to.deep.equal([]);

    link.isUp = true;
    subscriber.emit("ready");

    expect(await within(() => anna.feedback()?.feedback.length === 1)).to.equal(
      true,
    );
    expect(await anna.readsAsReload()).to.equal(true);
    expect(await anna.shows("Ben Carter", { x: 5, y: 6 })).to.equal(true);
  });
});

describe("[integration] the Studio on a staging, live across two servers", () => {
  const kv = createKv();
  class SharedBroker extends InMemoryBroker {
    getKvStore() {
      return kv;
    }
  }
  const NAME = nameOf(MOCKUP);
  let previous: RealtimeBroker;
  const served = { dir: "" };
  const sessions: RecordedSession[] = [];

  before(async () => {
    previous = getRealtimeBroker();
    setRealtimeBroker(new SharedBroker());
    served.dir = await mkdtemp(join(tmpdir(), "dms-studio-live-"));
  });

  after(async () => {
    setRealtimeBroker(previous);
    for (const session of sessions) session.close();
    await rm(served.dir, { recursive: true, force: true });
  });

  function viewer(server: LiveStudio, user: string, displayName: string) {
    const session = openSession(user);
    sessions.push(session);
    const frames: Array<{ type: string; payload: unknown }> = [];
    const leave = server.join({
      sessionId: session.id,
      name: NAME,
      tenant: DEFAULT_TENANT_ID,
      user,
      displayName,
      version: SHOWN,
      send: (type, payload) => frames.push({ type, payload }),
      end: () => leave(),
      holdsAccess: async () => true,
    });
    const shown = () => {
      const cursors = new Map<string, z.infer<typeof Cursor>>();
      for (const { type, payload } of frames) {
        if (type !== "cursors") continue;
        const frame = CursorsFrame.parse(payload);
        if (frame.reset) cursors.clear();
        for (const cursor of frame.cursors) cursors.set(cursor.id, cursor);
        for (const id of frame.gone) cursors.delete(id);
      }
      return [...cursors.values()];
    };
    return { session, leave, shown };
  }

  it("sends a tab that turned to another version no cursor of the one it left, even one that moved just before (fails when a frame queued before the turn goes out after it)", async () => {
    const server = new LiveStudio(served.dir);
    const anna = viewer(server, "anna", "Anna Martin");
    const ben = viewer(server, "ben", "Ben Carter");

    server.move(ben.session.id, NAME, {
      version: SHOWN,
      page: "sale",
      x: 1,
      y: 2,
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    server.move(anna.session.id, NAME, { version: SHOWN - 1 });
    await settled();

    expect(anna.shown()).to.deep.equal([]);
    server.close();
  });

  it("shows a cursor moved on one server to a member on the other, to a member who comes later from the shared store, and takes it away when its tab leaves (fails when a server keeps cursors to itself)", async () => {
    const first = new LiveStudio(served.dir);
    const second = new LiveStudio(served.dir);
    const anna = viewer(first, "anna", "Anna Martin");
    const ben = viewer(second, "ben", "Ben Carter");

    second.move(ben.session.id, NAME, {
      version: SHOWN,
      page: "sale",
      x: 11,
      y: 22,
    });

    const onAnna = () => anna.shown().find(({ name }) => name === "Ben Carter");
    expect(await within(() => onAnna()?.x === 11)).to.equal(true);
    const kept = Object.values(await kv.hgetall(`dms:studio:cursors:${NAME}`));
    expect(
      kept.map((entry) => KeptEntry.parse(JSON.parse(entry)).cursor.id),
    ).to.deep.equal([onAnna()?.id]);
    const carl = viewer(first, "carl", "Carl Later");
    expect(
      await within(() =>
        carl.shown().some(({ name }) => name === "Ben Carter"),
      ),
    ).to.equal(true);

    ben.leave();
    expect(await within(() => onAnna() === undefined)).to.equal(true);
    expect(await kv.hgetall(`dms:studio:cursors:${NAME}`)).to.deep.equal({});
    first.close();
    second.close();
  });
});
