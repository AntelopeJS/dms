import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import { Logging } from "@antelopejs/interface-core/logging";
import { expect } from "chai";
import Redis from "ioredis";
import { RedisBroker } from "../../../realtime";

interface ConsoleCapture {
  lines: string[];
  restore: () => void;
}

const captureConsoleErrors = (): ConsoleCapture => {
  const original = console.error;
  const lines: string[] = [];
  console.error = (...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  };
  return { lines, restore: () => (console.error = original) };
};

describe("[unit] RedisBroker subscriber errors", () => {
  it("handles a connection error of its subscriber instead of leaving it to ioredis' unhandled error log", async () => {
    const client = new Redis({
      path: join(tmpdir(), `dms-no-redis-${randomUUID()}.sock`),
      lazyConnect: true,
      retryStrategy: () => null,
    });
    const broker = new RedisBroker(async () => client);
    const consoleErrors = captureConsoleErrors();
    try {
      const publish = broker.publish({ topic: "t", type: "x", ts: 0 });
      await publish.then(
        () => expect.fail("publish should fail without a Redis server"),
        () => undefined,
      );
    } finally {
      consoleErrors.restore();
      client.disconnect();
    }
    expect(consoleErrors.lines).to.deep.equal([]);
  });
});

describe("[unit] RedisBroker after Redis was down at its first use", () => {
  it("publishes and receives once Redis is back (fails when the refused subscription is kept)", async () => {
    const client = new Redis({ lazyConnect: true });
    const subscribers: Redis[] = [];
    let isDown = true;
    mock.method(client, "duplicate", () => {
      const subscriber = new Redis({ lazyConnect: true });
      mock.method(subscriber, "subscribe", async () => {
        if (isDown) throw new Error("Redis is down");
        return 1;
      });
      subscribers.push(subscriber);
      return subscriber;
    });
    mock.method(client, "publish", async (channel: string, message: string) => {
      subscribers.at(-1)?.emit("message", channel, message);
      return 1;
    });
    const broker = new RedisBroker(async () => client);
    const received: string[] = [];
    broker.subscribe("t", ({ type }) => {
      received.push(type);
    });
    const send = (type: string) =>
      broker.publish({ topic: "t", type, ts: 0 }).then(
        () => "sent",
        () => "refused",
      );
    try {
      expect(await send("while-down")).to.equal("refused");
      isDown = false;
      expect(await send("once-back")).to.equal("sent");
      expect(received).to.deep.equal(["once-back"]);
    } finally {
      client.disconnect();
      for (const subscriber of subscribers) subscriber.disconnect();
    }
  });
});

describe("[unit] RedisBroker subscriber reconnect logging", () => {
  it("logs one warning when the connection is lost, one line when it is back and nothing per attempt", async () => {
    const client = new Redis({ lazyConnect: true });
    const subscriber = client.duplicate();
    mock.method(client, "duplicate", () => subscriber);
    mock.method(client, "publish", async () => 1);
    mock.method(subscriber, "subscribe", async () => 1);
    const warn = mock.method(Logging, "Warn", () => undefined);
    const info = mock.method(Logging, "Info", () => undefined);
    try {
      await new RedisBroker(async () => client)
        .publish({
          topic: "t",
          type: "x",
          ts: 0,
        })
        .catch(() => undefined);
      for (let attempt = 0; attempt < 5; attempt++) {
        subscriber.emit("error", new Error("ECONNREFUSED"));
      }
      expect(warn.mock.callCount()).to.equal(1);
      expect(info.mock.callCount()).to.equal(0);
      subscriber.emit("ready");
      subscriber.emit("ready");
      expect(info.mock.callCount()).to.equal(1);
      subscriber.emit("error", new Error("ECONNRESET"));
      expect(warn.mock.callCount()).to.equal(2);
    } finally {
      warn.mock.restore();
      info.mock.restore();
      client.disconnect();
      subscriber.disconnect();
    }
  });
});
