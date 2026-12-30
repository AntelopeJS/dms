import os from "node:os";
import type { DatabaseEngine } from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { checkDatabase } from "../../../implementations/dms-builder/engine";
import { mysqlGreeting, tcpRecorder } from "./helpers/database-servers";

const TIMEOUT_MS = 700;
const PROCESS_TIMEOUT_MS = 30_000;

/** The account this process runs as, which a client library may fall back to when a URL names no user. */
const ACCOUNT = os.userInfo().username;

/**
 * What opens a PostgreSQL startup message: the protocol's version, then the name of its first field.
 * That name, `user`, is also the account of some machines, so the check reads the message without it.
 */
const POSTGRES_USER_FIELD = "\0\u0003\0\0user\0";

/** A server that records every byte a client sends, greeting it first when `greeting` is given. */
function recorder(greeting?: Buffer) {
  return tcpRecorder((socket, record) => {
    socket.on("data", record);
    if (greeting) {
      socket.write(greeting);
    }
  });
}

const URLS: [DatabaseEngine, (port: number) => string, Buffer | undefined][] = [
  ["postgres", (port) => `postgres://127.0.0.1:${port}/shop`, undefined],
  ["postgres", (port) => `postgres://app@127.0.0.1:${port}/shop`, undefined],
  ["mysql", (port) => `mysql://127.0.0.1:${port}/shop`, mysqlGreeting()],
  ["mysql", (port) => `mysql://app@127.0.0.1:${port}/shop`, mysqlGreeting()],
  [
    "mongodb",
    (port) => `mongodb://127.0.0.1:${port}/shop?directConnection=true`,
    undefined,
  ],
  [
    "mongodb",
    (port) => `mongodb://app@127.0.0.1:${port}/shop?directConnection=true`,
    undefined,
  ],
  ["rethinkdb", (port) => `rethinkdb://127.0.0.1:${port}/shop`, undefined],
  ["rethinkdb", (port) => `rethinkdb://app@127.0.0.1:${port}/shop`, undefined],
];

/** Whether a check of `url` sends the name of the account this process runs as. */
async function sendsAccount(
  engine: DatabaseEngine,
  url: (port: number) => string,
  greeting: Buffer | undefined,
): Promise<boolean> {
  const server = await recorder(greeting);
  try {
    await checkDatabase(engine, url(server.port), TIMEOUT_MS);
    return server.received().replace(POSTGRES_USER_FIELD, "").includes(ACCOUNT);
  } finally {
    await server.close();
  }
}

describe("the account a database check signs in as", function () {
  this.timeout(PROCESS_TIMEOUT_MS);

  it("sends no account name of this computer, whether the URL names no user or a user with no password (fails on a driver that signs in as the account this computer runs as, which libuv passes to the probe's process as `USERNAME` on Windows and `pg` falls back to)", async function () {
    if (ACCOUNT.length < 4 || ACCOUNT === "app") {
      this.skip();
    }
    const leaks: string[] = [];
    for (const [engine, url, greeting] of URLS) {
      if (await sendsAccount(engine, url, greeting)) {
        leaks.push(url(0));
      }
    }
    expect(leaks).to.deep.equal([]);
  });

  it("sees that account in what a check sends when the URL names it (fails on a reading that drops more than the name of PostgreSQL's field, which would miss a leak of an account named `user`)", async function () {
    const named = (engine: DatabaseEngine) => (port: number) =>
      `${engine}://${encodeURIComponent(ACCOUNT)}@127.0.0.1:${port}/shop`;
    const seen = {
      postgres: await sendsAccount("postgres", named("postgres"), undefined),
      mysql: await sendsAccount("mysql", named("mysql"), mysqlGreeting()),
      rethinkdb: await sendsAccount("rethinkdb", named("rethinkdb"), undefined),
    };
    expect(seen).to.deep.equal({
      postgres: true,
      mysql: true,
      rethinkdb: true,
    });
  });
});
