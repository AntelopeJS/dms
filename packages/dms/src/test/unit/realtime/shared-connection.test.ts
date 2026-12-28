import { IsHTTPResult } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { expect } from "chai";
import { z } from "zod";
import {
  cancelScheduledBroadcast,
  DEV_RELOAD_TOPIC,
  initDevReload,
  scheduleBroadcast,
  setSlugProvider,
} from "../../../store/frontend";
import {
  buildUserNotificationTopic,
  getRealtimeBroker,
  InMemoryBroker,
  setRealtimeBroker,
  stopRealtime,
  getSessionInfo,
} from "../../../realtime";
import { RealtimeController } from "../../../routes";
import {
  type RecordedSseStream,
  recordedSseStream,
} from "../../helpers/recorded-sse-stream";
import { helloConnectionId, parseFrameData } from "../../helpers/sse-frames";
import { userFixture } from "../../helpers/user-fixture";
import { defined } from "../../helpers/defined";

const USER = userFixture({
  _id: "shared-connection-user",
  email: "u@example.com",
  owner: true,
});
const OTHER_USER = userFixture({
  _id: "shared-connection-other",
  email: "o@example.com",
  owner: true,
});

const FrameData = z.object({
  connectionId: z.string().optional(),
  sessionId: z.string().optional(),
  event: z.string().optional(),
  topic: z.string().optional(),
  type: z.string().optional(),
  data: z.object({ type: z.string().optional() }).optional(),
});

interface Frame {
  event: string;
  data: z.infer<typeof FrameData>;
}

interface SessionGreeting {
  ok: boolean;
  sessionId?: string;
  menuTopics?: string[];
  devReloadTopic?: string;
}

const BROADCAST_SETTLE_MS = 400;

const createFakeStream = (): RecordedSseStream => recordedSseStream();

const parseFrames = (stream: RecordedSseStream): Frame[] =>
  stream.frames
    .filter((frame) => frame.startsWith("event: "))
    .map((frame) => ({
      event: defined(frame.split("\n")[0]).slice("event: ".length),
      data: parseFrameData(FrameData, frame),
    }));

const controller = RealtimeController.prototype;

const openConnection = async (stream: RecordedSseStream): Promise<string> => {
  await controller.connectionStream.call(undefined, stream.ctx, USER);
  return helloConnectionId(stream.frames);
};

const openSession = (
  connectionId: string,
  user: User = USER,
): Promise<SessionGreeting> =>
  controller.openSession.call(
    undefined,
    createFakeStream().ctx,
    connectionId,
    user,
  );

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

const sessionFramesOf = (
  stream: RecordedSseStream,
  sessionId: string,
): Frame[] =>
  parseFrames(stream).filter(
    (frame) => frame.event === "session" && frame.data.sessionId === sessionId,
  );

function registerSessionLifecycleCases(): void {
  it("hosts a session per tab, each one's frames enveloped with its id", async () => {
    const stream = createFakeStream();
    const connectionId = await openConnection(stream);
    const first = await openSession(connectionId);
    const second = await openSession(connectionId);
    expect(first.ok).to.equal(true);
    expect(first.sessionId).to.not.equal(second.sessionId);
    expect(first.menuTopics).to.be.an("array").that.has.length.above(0);

    await settle();
    await getRealtimeBroker().publish({
      topic: buildUserNotificationTopic(USER._id),
      type: "notification:new",
      ts: 1,
    });

    for (const greeting of [first, second]) {
      const delivered = sessionFramesOf(
        stream,
        defined(greeting.sessionId),
      ).filter((frame) => frame.data.data?.type === "notification:new");
      expect(delivered).to.have.length(1);
      expect(defined(delivered[0]).data.event).to.equal(
        buildUserNotificationTopic(USER._id),
      );
    }
  });

  it("ends one tab's session and leaves the other and the stream open", async () => {
    const stream = createFakeStream();
    const connectionId = await openConnection(stream);
    const first = await openSession(connectionId);
    const second = await openSession(connectionId);

    const ack = await controller.closeSession.call(
      undefined,
      connectionId,
      defined(first.sessionId),
      USER,
    );

    expect(ack.ok).to.equal(true);
    expect(getSessionInfo(defined(first.sessionId))).to.equal(undefined);
    expect(getSessionInfo(defined(second.sessionId))).to.not.equal(undefined);
    expect(stream.isEnded()).to.equal(false);
  });

  it("closes one session alone, telling its tab on the shared stream", async () => {
    const stream = createFakeStream();
    const connectionId = await openConnection(stream);
    const first = await openSession(connectionId);
    const second = await openSession(connectionId);

    await defined(getSessionInfo(defined(first.sessionId))).close();

    expect(getSessionInfo(defined(first.sessionId))).to.equal(undefined);
    expect(getSessionInfo(defined(second.sessionId))).to.not.equal(undefined);
    expect(stream.isEnded()).to.equal(false);
    const ended = sessionFramesOf(stream, defined(first.sessionId)).filter(
      (frame) => frame.data.event === "session-ended",
    );
    expect(ended).to.have.length(1);
    expect(
      sessionFramesOf(stream, defined(second.sessionId)).some(
        (frame) => frame.data.event === "session-ended",
      ),
    ).to.equal(false);
  });

  it("refuses to end a session for another user", async () => {
    const connectionId = await openConnection(createFakeStream());
    const greeting = await openSession(connectionId);

    const ack = await controller.closeSession.call(
      undefined,
      connectionId,
      defined(greeting.sessionId),
      OTHER_USER,
    );

    expect(ack.ok).to.equal(false);
    expect(getSessionInfo(defined(greeting.sessionId))).to.not.equal(undefined);
  });

  it("refuses to end a session through another connection", async () => {
    const connectionId = await openConnection(createFakeStream());
    const otherConnectionId = await openConnection(createFakeStream());
    const greeting = await openSession(connectionId);

    const ack = await controller.closeSession.call(
      undefined,
      otherConnectionId,
      defined(greeting.sessionId),
      USER,
    );

    expect(ack.ok).to.equal(false);
    expect(getSessionInfo(defined(greeting.sessionId))).to.not.equal(undefined);
  });
}

function registerConnectionCases(): void {
  it("ends every session on it when the browser drops the stream", async () => {
    const stream = createFakeStream();
    const connectionId = await openConnection(stream);
    const sessions = [
      await openSession(connectionId),
      await openSession(connectionId),
    ];

    stream.ctx.rawRequest.emit("close");
    await settle();

    for (const { sessionId } of sessions) {
      expect(getSessionInfo(defined(sessionId))).to.equal(undefined);
    }
    expect((await openSession(connectionId)).ok).to.equal(false);
  });

  it("answers no session on a connection it does not know", async () => {
    expect((await openSession("unknown-connection")).ok).to.equal(false);
    expect((await openSession("")).ok).to.equal(false);
  });

  it("refuses another user a session on the connection", async () => {
    const connectionId = await openConnection(createFakeStream());
    let status: number | undefined;
    try {
      await openSession(connectionId, OTHER_USER);
    } catch (error) {
      if (!IsHTTPResult(error)) throw error;
      status = error.getStatus();
    }
    expect(status).to.equal(403);
  });

  it("carries the dev reload signal once per connection, as its sessions say", async () => {
    initDevReload(true);
    const stream = createFakeStream();
    const connectionId = await openConnection(stream);
    const greetings = [
      await openSession(connectionId),
      await openSession(connectionId),
    ];
    setSlugProvider(() => ["/orders"]);

    scheduleBroadcast();
    await new Promise((resolve) => setTimeout(resolve, BROADCAST_SETTLE_MS));

    expect(greetings.map((greeting) => greeting.devReloadTopic)).to.deep.equal([
      DEV_RELOAD_TOPIC,
      DEV_RELOAD_TOPIC,
    ]);
    const reloads = parseFrames(stream).filter(
      (frame) => frame.event === DEV_RELOAD_TOPIC,
    );
    expect(reloads).to.have.length(1);
    expect(defined(reloads[0]).data).to.include({
      topic: DEV_RELOAD_TOPIC,
      type: "resync",
    });
    cancelScheduledBroadcast();
    setSlugProvider(() => []);
    initDevReload(false);
  });

  it("ends a shared connection on stop, sessions or not", async () => {
    const idle = createFakeStream();
    await openConnection(idle);
    const busy = createFakeStream();
    const greeting = await openSession(await openConnection(busy));

    await stopRealtime();

    expect(idle.isEnded()).to.equal(true);
    expect(busy.isEnded()).to.equal(true);
    expect(getSessionInfo(defined(greeting.sessionId))).to.equal(undefined);
  });
}

describe("[unit] realtime — shared connection", () => {
  beforeEach(() => setRealtimeBroker(new InMemoryBroker()));
  afterEach(async () => {
    await stopRealtime();
    setRealtimeBroker(new InMemoryBroker());
  });

  registerSessionLifecycleCases();
  registerConnectionCases();
});
