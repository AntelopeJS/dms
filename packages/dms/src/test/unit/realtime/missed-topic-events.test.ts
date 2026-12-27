import { mock } from "node:test";
import { ImplementInterface } from "@antelopejs/interface-core";
import type { RequestContext } from "@antelopejs/interface-api";
import { bindVerifiedRequestPrincipal } from "@antelopejs/interface-dms/auth/internal/request-authenticators";
import {
  PageController,
  internal as pageInterfaceInternal,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import { expect } from "chai";
import Redis from "ioredis";
import { internal as pageImplInternal } from "../../../implementations/dms/page";
import * as permissionsImpl from "../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../implementations/dms/permissions-resolver";
import { PublishMessage } from "../../../implementations/dms/realtime";
import * as tenantAccessImpl from "../../../implementations/dms/tenant-access";
import {
  clearPageTopics,
  EVERY_TENANT,
  InMemoryBroker,
  RedisBroker,
  registerPageTopic,
  setRealtimeBroker,
  stopRealtime,
} from "../../../realtime";
import { RealtimeController } from "../../../routes";
import {
  registerTestPage,
  stubPageAccessModels,
} from "../../helpers/page-access";
import { recordedSseStream } from "../../helpers/recorded-sse-stream";
import { helloConnectionId } from "../../helpers/sse-frames";
import { userFixture } from "../../helpers/user-fixture";

const USER = userFixture({
  _id: "missed-events-user",
  email: "m@example.com",
  owner: true,
});
const TENANT = "missed-events-tenant";
const OTHER_TENANT = "missed-events-other";
const PAGE_ID = "pages.missed-events-page";
const TOPIC = "missed-events:orders";
const EVENT_TYPE = "changed";
const STARTED_AT = 1_000_000;

class MissedEventsPage extends PageController("missed-events-page", {
  displayName: "Missed events",
  category: pagesCategory,
}) {}

const controller = RealtimeController.prototype;
const { memberModel, roleModel } = stubPageAccessModels([PAGE_ID]);

const tabRequest = (sessionId?: string): RequestContext => {
  const { ctx } = recordedSseStream("Bearer missed-events");
  bindVerifiedRequestPrincipal(ctx, { userId: USER._id, tenantId: TENANT });
  if (sessionId) ctx.rawRequest.headers["x-realtime-session"] = sessionId;
  return ctx;
};

const subscribeTab = async () => {
  const stream = recordedSseStream("Bearer missed-events");
  await controller.connectionStream.call(undefined, stream.ctx, USER);
  const { sessionId } = await controller.openSession.call(
    undefined,
    tabRequest(),
    helloConnectionId(stream.frames),
    USER,
  );
  return controller.subscribePage.call(
    undefined,
    tabRequest(sessionId),
    PAGE_ID,
    roleModel,
    memberModel,
    USER,
  );
};

describe("[unit] realtime — a page subscription says when its topics last had an event", () => {
  let unregisterPage: () => void = () => undefined;

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    unregisterPage = await registerTestPage(MissedEventsPage);
  });

  after(() => unregisterPage());

  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"], now: STARTED_AT });
    setRealtimeBroker(new InMemoryBroker());
    registerPageTopic(PAGE_ID, TOPIC);
  });

  afterEach(async () => {
    await stopRealtime();
    clearPageTopics(PAGE_ID);
    setRealtimeBroker(new InMemoryBroker());
    mock.timers.reset();
  });

  it("dates the topic from its last event, made before the session subscribed", async () => {
    mock.timers.tick(5000);
    await PublishMessage(TOPIC, EVENT_TYPE, { tenantId: TENANT });
    mock.timers.tick(1600);

    expect(await subscribeTab()).to.deep.equal({
      ok: true,
      topics: [TOPIC],
      changedAgo: { [TOPIC]: 1600 },
    });
  });

  it("dates a topic without an event from the start of the broker, so a page loaded before a restart reads again", async () => {
    mock.timers.tick(5000);

    expect((await subscribeTab()).changedAgo).to.deep.equal({ [TOPIC]: 5000 });
  });

  it("leaves out another workspace's event, and counts one for every workspace", async () => {
    mock.timers.tick(5000);
    await PublishMessage(TOPIC, EVENT_TYPE, { tenantId: OTHER_TENANT });
    mock.timers.tick(1000);
    expect((await subscribeTab()).changedAgo).to.deep.equal({ [TOPIC]: 6000 });

    await PublishMessage(TOPIC, EVENT_TYPE);
    mock.timers.tick(300);
    expect((await subscribeTab()).changedAgo).to.deep.equal({ [TOPIC]: 300 });
  });
});

describe("[unit] realtime — the topic times a broker keeps", () => {
  beforeEach(() => mock.timers.enable({ apis: ["Date"], now: STARTED_AT }));
  afterEach(() => mock.timers.reset());

  const publish = (
    broker: InMemoryBroker,
    tenantId: string,
    topic = TOPIC,
  ): Promise<void> =>
    broker.publish({ topic, type: EVENT_TYPE, tenantId, ts: 0 });

  it("counts every workspace's event for a session that views them all", async () => {
    const broker = new InMemoryBroker();
    mock.timers.tick(10);
    await publish(broker, OTHER_TENANT);

    expect(broker.unchangedSince(TOPIC, EVERY_TENANT)).to.equal(
      STARTED_AT + 10,
    );
    expect(broker.unchangedSince(TOPIC, TENANT)).to.equal(STARTED_AT);
  });

  it("never dates a topic before its last event once it forgot that event (fails when a full memory drops an event without moving the date of the unknown ones)", async () => {
    const broker = new InMemoryBroker();
    mock.timers.tick(10);
    await publish(broker, TENANT);
    mock.timers.tick(10);
    for (let index = 0; index < 20_000; index += 1) {
      await publish(broker, `tenant-${index}`, `other:${index}`);
    }

    expect(broker.unchangedSince(TOPIC, TENANT)).to.be.at.least(
      STARTED_AT + 10,
    );
  });

  it("dates nothing while the Redis broker does not receive, and starts again when it is back", async () => {
    const client = new Redis({ lazyConnect: true });
    const subscriber = client.duplicate();
    mock.method(client, "duplicate", () => subscriber);
    mock.method(client, "publish", async () => 1);
    mock.method(subscriber, "subscribe", async () => 1);
    const broker = new RedisBroker(async () => client);
    try {
      expect(broker.unchangedSince(TOPIC, TENANT)).to.equal(undefined);

      mock.timers.tick(100);
      await broker.publish({ topic: TOPIC, type: EVENT_TYPE, ts: 0 });
      expect(broker.unchangedSince(TOPIC, TENANT)).to.equal(STARTED_AT + 100);

      mock.timers.tick(100);
      const message = {
        topic: TOPIC,
        type: EVENT_TYPE,
        tenantId: TENANT,
        ts: 0,
      };
      subscriber.emit("message", "dms:realtime", JSON.stringify(message));
      expect(broker.unchangedSince(TOPIC, TENANT)).to.equal(STARTED_AT + 200);
      expect(broker.unchangedSince(TOPIC, OTHER_TENANT)).to.equal(
        STARTED_AT + 100,
      );

      subscriber.emit("close");
      expect(broker.unchangedSince(TOPIC, TENANT)).to.equal(undefined);
      mock.timers.tick(100);
      subscriber.emit("ready");
      expect(broker.unchangedSince(TOPIC, TENANT)).to.equal(undefined);
      await new Promise((resolve) => setImmediate(resolve));
      expect(broker.unchangedSince(TOPIC, TENANT)).to.equal(STARTED_AT + 300);
    } finally {
      client.disconnect();
      subscriber.disconnect();
    }
  });
});
