import type {
  DatabaseAccess,
  DatabaseEngine,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { checkDatabase } from "../../../../implementations/dms-builder/engine";
import {
  CLOSE_SETTLE_MS,
  closedPort,
  relay,
  relayIgnoringGoodbye,
  silentServer,
  type Stall,
  watchClientSockets,
} from "./database-servers";

export interface FailureCasesOptions {
  engine: DatabaseEngine;
  timeoutMs: number;
  wrongSecret: string;
  refusedUrl: () => string;
  unreachableUrl: (port: number) => string;
  closedPortLimitMs?: number;
}

export function liveRefusalAndUnreachableCases(
  options: FailureCasesOptions,
): void {
  const { engine, timeoutMs, wrongSecret } = options;

  it("answers a refused password as a server that answered, without the password", async () => {
    const answer = await checkDatabase(engine, options.refusedUrl(), timeoutMs);
    expect(answer).to.deep.equal({
      reachable: true,
      canRead: false,
      canWrite: false,
      reason: "The database refused this user name or password.",
    });
    expect(JSON.stringify(answer)).to.not.include(wrongSecret);
  });

  it("answers a port nothing listens on as unreachable, within the timeout", async () => {
    const port = await closedPort();
    const started = performance.now();
    const answer = await checkDatabase(
      engine,
      options.unreachableUrl(port),
      timeoutMs,
    );
    if (options.closedPortLimitMs !== undefined) {
      expect(performance.now() - started).to.be.lessThan(
        options.closedPortLimitMs,
      );
    }
    expect(answer).to.include({
      reachable: false,
      canRead: false,
      canWrite: false,
    });
    expect(JSON.stringify(answer)).to.not.include(wrongSecret);
  });

  it("answers a server that never speaks as unreachable, within the deadline", async () => {
    const silent = await silentServer();
    try {
      const started = performance.now();
      const answer = await checkDatabase(
        engine,
        options.unreachableUrl(silent.port),
        timeoutMs,
      );
      expect(performance.now() - started).to.be.lessThan(timeoutMs * 3);
      expect(answer).to.include({ reachable: false });
      expect(answer.reason).to.equal("The database did not answer in time.");
    } finally {
      await silent.close();
    }
  });
}

export interface CloseCasesOptions {
  engine: DatabaseEngine;
  timeoutMs: number;
  port: () => number;
  url: (port: number) => string;
  stall: () => Stall;
  goodbye?: Stall;
  accessOnIgnoreGoodbye?: Partial<DatabaseAccess>;
  stallTestTimeoutMs?: number;
}

export function liveConnectionCloseCases(options: CloseCasesOptions): void {
  const { engine, timeoutMs } = options;

  it("closes its connections once it has answered", async () => {
    const proxy = await relay(options.port());
    try {
      const answer = await checkDatabase(
        engine,
        options.url(proxy.port),
        timeoutMs,
      );
      expect(answer).to.include({ reachable: true });
      expect(await proxy.openAfter(CLOSE_SETTLE_MS)).to.equal(0);
    } finally {
      await proxy.close();
    }
  });

  it("answers what the database said, and shuts its sockets, when the server ignores the goodbye", async () => {
    const proxy = await relayIgnoringGoodbye(options.port(), options.goodbye);
    const sockets = watchClientSockets(proxy.port);
    try {
      const answer = await checkDatabase(
        engine,
        options.url(proxy.port),
        timeoutMs,
      );
      expect(answer).to.include(
        options.accessOnIgnoreGoodbye ?? { reachable: true },
      );
      expect(await sockets.leftOpenAfter(CLOSE_SETTLE_MS)).to.equal(0);
    } finally {
      sockets.stop();
      await proxy.close();
    }
  });

  const stallTest =
    it("closes its connections once the server stops answering after the sign-in", async () => {
      const proxy = await relay(options.port(), options.stall);
      try {
        const answer = await checkDatabase(
          engine,
          options.url(proxy.port),
          timeoutMs,
        );
        expect(answer.reason).to.equal("The database did not answer in time.");
        expect(await proxy.openAfter(CLOSE_SETTLE_MS)).to.equal(0);
      } finally {
        await proxy.close();
      }
    });
  if (options.stallTestTimeoutMs !== undefined) {
    stallTest.timeout(options.stallTestTimeoutMs);
  }
}
