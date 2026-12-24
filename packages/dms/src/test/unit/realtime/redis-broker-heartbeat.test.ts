import { mock } from "node:test";
import { expect } from "chai";
import Redis from "ioredis";
import { RedisBroker, SUBSCRIBER_HEARTBEAT_MS } from "../../../realtime";

describe("[unit] RedisBroker subscriber heartbeat", () => {
  it("PINGs its subscriber every heartbeat, so a dead session is noticed, and stops once closed", async () => {
    const client = new Redis({ lazyConnect: true });
    const subscriber = client.duplicate();
    mock.method(client, "duplicate", () => subscriber);
    mock.method(client, "publish", async () => 1);
    mock.method(subscriber, "subscribe", async () => 1);
    mock.method(subscriber, "unsubscribe", async () => 1);
    mock.method(subscriber, "quit", async () => "OK");
    const ping = mock.method(subscriber, "ping", async () => "PONG");
    mock.timers.enable({ apis: ["setInterval"] });
    const broker = new RedisBroker(async () => client);
    try {
      await broker.publish({ topic: "t", type: "x", ts: 0 });
      expect(ping.mock.callCount()).to.equal(0);

      mock.timers.tick(SUBSCRIBER_HEARTBEAT_MS);
      expect(ping.mock.callCount()).to.equal(1);
      mock.timers.tick(SUBSCRIBER_HEARTBEAT_MS);
      expect(ping.mock.callCount()).to.equal(2);

      await broker.close();
      mock.timers.tick(SUBSCRIBER_HEARTBEAT_MS * 3);
      expect(ping.mock.callCount()).to.equal(2);
    } finally {
      mock.timers.reset();
      client.disconnect();
      subscriber.disconnect();
    }
  });

  it("keeps the heartbeat going when a PING fails", async () => {
    const client = new Redis({ lazyConnect: true });
    const subscriber = client.duplicate();
    mock.method(client, "duplicate", () => subscriber);
    mock.method(client, "publish", async () => 1);
    mock.method(subscriber, "subscribe", async () => 1);
    const ping = mock.method(subscriber, "ping", async () => {
      throw new Error("Socket timeout");
    });
    mock.timers.enable({ apis: ["setInterval"] });
    try {
      await new RedisBroker(async () => client).publish({
        topic: "t",
        type: "x",
        ts: 0,
      });
      mock.timers.tick(SUBSCRIBER_HEARTBEAT_MS);
      await Promise.resolve();
      mock.timers.tick(SUBSCRIBER_HEARTBEAT_MS);
      expect(ping.mock.callCount()).to.equal(2);
    } finally {
      mock.timers.reset();
      client.disconnect();
      subscriber.disconnect();
    }
  });
});
