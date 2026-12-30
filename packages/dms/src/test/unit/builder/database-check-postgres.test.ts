import { expect } from "chai";
import { Client } from "pg";
import { checkDatabase } from "../../../implementations/dms-builder/engine";
import {
  liveConnectionCloseCases,
  liveRefusalAndUnreachableCases,
} from "./helpers/database-check-cases";
import {
  type Container,
  dockerAvailable,
  LIVE_SUITE_NOTE,
  removeContainer,
  type Stall,
  START_TIMEOUT_MS,
  startContainer,
  waitFor,
  secretOf,
} from "./helpers/database-servers";

const TIMEOUT_MS = 1000;
const ADMIN_SECRET = secretOf("admin");
const WRONG_SECRET = secretOf("wrong");

/** The first byte of a simple query message, PostgreSQL's Query. */
const QUERY_MESSAGE = 0x51;
/** The first byte of the message a client sends before it closes, PostgreSQL's Terminate. */
const TERMINATE_MESSAGE = 0x58;

function saysGoodbye(chunk: Buffer, fromClient: boolean): boolean {
  return fromClient && chunk[0] === TERMINATE_MESSAGE;
}
const ROLES = ["reader", "writer", "inserter", "updater", "deleter", "blind"];

const SETUP = [
  "CREATE TABLE orders (id int PRIMARY KEY, total int)",
  "CREATE TABLE notes (id int PRIMARY KEY)",
  ...ROLES.map(
    (role) => `CREATE ROLE ${role} LOGIN PASSWORD '${secretOf(role)}'`,
  ),
  `GRANT USAGE ON SCHEMA public TO ${ROLES.join(", ")}`,
  "GRANT SELECT ON ALL TABLES IN SCHEMA public TO reader",
  "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO writer",
  "GRANT INSERT ON orders TO inserter",
  "GRANT UPDATE ON notes TO updater",
  "GRANT DELETE ON notes TO deleter",
];

const suite = dockerAvailable ? describe : describe.skip;

let server: Container | undefined;

/** The server never sees the first query: the sign-in is through and nothing more is answered. */
function stallsAtFirstQuery(): Stall {
  return (chunk, fromClient) => fromClient && chunk[0] === QUERY_MESSAGE;
}

function urlOf(user: string, password = secretOf(user), database = "shop") {
  return `postgres://${user}:${password}@127.0.0.1:${server?.port}/${database}`;
}

async function connectAs(user: string, database: string) {
  const client = new Client({
    connectionString: `postgres://${user}:${ADMIN_SECRET}@127.0.0.1:${server?.port}/${database}`,
  });
  await client.connect();
  return client;
}

async function startServer() {
  server = await startContainer("postgres:18", 5432, [
    "-e",
    `POSTGRES_PASSWORD=${ADMIN_SECRET}`,
  ]);
  await waitFor("PostgreSQL", async () => {
    try {
      await (await connectAs("postgres", "postgres")).end();
      return true;
    } catch {
      return false;
    }
  });
  const admin = await connectAs("postgres", "postgres");
  await admin.query("CREATE DATABASE shop");
  await admin.end();
  const owner = await connectAs("postgres", "shop");
  for (const statement of SETUP) {
    await owner.query(statement);
  }
  await owner.end();
}

function rolePrivilegeCases() {
  it("answers read access and no write access to a role that may only SELECT", async () => {
    const answer = await checkDatabase("postgres", urlOf("reader"), TIMEOUT_MS);
    expect(answer).to.include({
      reachable: true,
      user: "reader",
      canRead: true,
      canWrite: false,
    });
    expect(answer.latencyMs).to.be.a("number");
    expect(answer).to.not.have.property("reason");
  });

  it("connects the same way through a postgresql:// URL (fails on an engine table that lists a scheme the probe cannot connect with)", async () => {
    const answer = await checkDatabase(
      "postgres",
      urlOf("reader").replace(/^postgres:/, "postgresql:"),
      TIMEOUT_MS,
    );
    expect(answer).to.include({
      reachable: true,
      user: "reader",
      canRead: true,
    });
  });

  it("answers write access to a role that may write", async () => {
    const answer = await checkDatabase("postgres", urlOf("writer"), TIMEOUT_MS);
    expect(answer).to.include({
      user: "writer",
      canRead: true,
      canWrite: true,
    });
  });

  it("answers write access without read access to a role that may only INSERT", async () => {
    const answer = await checkDatabase(
      "postgres",
      urlOf("inserter"),
      TIMEOUT_MS,
    );
    expect(answer).to.include({
      reachable: true,
      user: "inserter",
      canRead: false,
      canWrite: true,
    });
    expect(answer.reason).to.be.a("string");
  });

  it("answers write access to a role that may only UPDATE, and to one that may only DELETE", async () => {
    for (const role of ["updater", "deleter"]) {
      const answer = await checkDatabase("postgres", urlOf(role), TIMEOUT_MS);
      expect(answer).to.include({ user: role, canRead: false, canWrite: true });
    }
  });

  it("answers no access, with a reason, to a role that sees tables and may use none", async () => {
    const answer = await checkDatabase("postgres", urlOf("blind"), TIMEOUT_MS);
    expect(answer).to.include({ canRead: false, canWrite: false });
    expect(answer.reason).to.equal("This account cannot read this database.");
  });
}

function refusalCases() {
  it("answers a database the server does not have as a server that answered", async () => {
    const answer = await checkDatabase(
      "postgres",
      urlOf("reader", undefined, "missing"),
      TIMEOUT_MS,
    );
    expect(answer).to.include({ reachable: true, canRead: false });
    expect(answer.reason).to.equal(
      "The server has no database with this name.",
    );
  });
}

suite(`checking a PostgreSQL database live${LIVE_SUITE_NOTE}`, function () {
  before(async function () {
    this.timeout(START_TIMEOUT_MS);
    await startServer();
  });

  after(async function () {
    this.timeout(START_TIMEOUT_MS);
    await removeContainer(server);
  });

  rolePrivilegeCases();
  refusalCases();
  liveRefusalAndUnreachableCases({
    engine: "postgres",
    timeoutMs: TIMEOUT_MS,
    wrongSecret: WRONG_SECRET,
    refusedUrl: () => urlOf("reader", WRONG_SECRET),
    unreachableUrl: (port) =>
      `postgres://reader:${WRONG_SECRET}@127.0.0.1:${port}/shop`,
    closedPortLimitMs: TIMEOUT_MS,
  });
  liveConnectionCloseCases({
    engine: "postgres",
    timeoutMs: TIMEOUT_MS,
    port: () => server?.port ?? 0,
    url: (port) => `postgres://postgres:${ADMIN_SECRET}@127.0.0.1:${port}/shop`,
    stall: stallsAtFirstQuery,
    goodbye: saysGoodbye,
    accessOnIgnoreGoodbye: {
      reachable: true,
      user: "postgres",
      canRead: true,
      canWrite: true,
    },
  });
});
