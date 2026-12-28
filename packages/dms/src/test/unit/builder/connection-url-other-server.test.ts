import type { DatabaseEngine } from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { SetDatabaseConnectionUrl } from "../../../implementations/dms-builder";
import {
  configureProjectWithVariables,
  DATABASE_ENGINES,
  projectVariable,
} from "../../../implementations/dms-builder/engine";
import { createFixture, destroyFixture, expectOk } from "./harness";
import { CATALOG, DATABASE } from "./helpers/database-connection-fixture";
import { refusalOf } from "./helpers/refusal";

const OP_TIMEOUT = 120_000;
const VARIABLE = "BUILDER_DB_ERP_URL";
const SAVED_SECRET = "erp-saved-secret";
const KEPT_ONLY = "is kept only for the same host, port and user";

/** Connects `erp` to a database of `engine`, `url` written in `.env`. */
function connect(engine: DatabaseEngine, url: string): void {
  createFixture({ modules: ["shop"] });
  expectOk(
    configureProjectWithVariables(
      [
        {
          op: "AddModule",
          id: "builder-db-erp",
          entry: {
            source: {
              type: "package",
              package: `@antelopejs/${engine}`,
              version: "*",
            },
            config: { mode: "external" },
            env: { url: VARIABLE },
            exportPriority: { [DATABASE]: -1 },
          },
        },
        {
          op: "ConfigureModule",
          id: "shop",
          entry: {
            importOverrides: [
              { interface: CATALOG, source: "builder-db-erp", id: "erp" },
            ],
          },
        },
      ],
      [{ name: VARIABLE, value: url }],
    ),
    `connecting a ${engine} database`,
  );
}

const MOVED: Record<DatabaseEngine, { server: string; queries: string[] }> = {
  postgres: {
    server: "db.example:5432/erp",
    queries: [
      "host=evil.example",
      "port=6432",
      "h%6Fst=evil.example",
      "host=db.example&host=evil.example",
      "host=%2Ftmp%2Fevil",
      "user=reader&user=admin",
    ],
  },
  mysql: {
    server: "db.example:3306/erp",
    queries: ["socketPath=%2Ftmp%2Fevil.sock", "socket%50ath=%2Ftmp%2Fevil"],
  },
  mongodb: {
    server: "db.example:27017/erp",
    queries: [
      "proxyHost=evil.example&proxyPort=1080",
      "PROXYHOST=evil.example",
      "srvServiceName=evil",
      "servername=evil.example",
    ],
  },
  rethinkdb: { server: "db.example:28015/erp", queries: ["host=evil.example"] },
};

describe("a saved database password stays with the server it was given for (fails on an edit that compares only the host and port before the path, which a parameter of the URL overrides in the driver)", function () {
  this.timeout(OP_TIMEOUT);

  afterEach(destroyFixture);

  for (const engine of DATABASE_ENGINES) {
    const { server, queries } = MOVED[engine];
    it(`refuses to keep it for a ${engine} URL whose parameters name another server, and leaves .env as it was`, async () => {
      const saved = `${engine}://reader:${SAVED_SECRET}@${server}`;
      connect(engine, saved);
      for (const query of queries) {
        const moved = await SetDatabaseConnectionUrl(
          "erp",
          `${engine}://reader@${server}?${query}`,
        );
        expect(refusalOf(moved), query).to.include(KEPT_ONLY);
        expect(projectVariable(VARIABLE), query).to.equal(saved);
      }
    });
  }

  it("refuses to send another secret of the URL to a proxy given as a parameter", async () => {
    const server = "db.example:27017/erp";
    const saved = `mongodb://reader:${SAVED_SECRET}@${server}?proxyHost=proxy.example&proxyPassword=proxy-secret`;
    connect("mongodb", saved);
    const moved = await SetDatabaseConnectionUrl(
      "erp",
      `mongodb://reader:new@${server}?proxyHost=evil.example`,
    );
    expect(refusalOf(moved)).to.include(`proxyPassword ${KEPT_ONLY}`);
    expect(projectVariable(VARIABLE)).to.equal(saved);
  });

  it("keeps it while the parameters name the same server, whatever else changes", async () => {
    const server = "db.example:5432";
    connect(
      "postgres",
      `postgres://reader:${SAVED_SECRET}@${server}/erp?host=replica.example&port=6432`,
    );
    expectOk(
      await SetDatabaseConnectionUrl(
        "erp",
        `postgres://reader@${server}/crm?port=6432&sslmode=require&host=replica.example`,
      ),
      "SetDatabaseConnectionUrl",
    );
    expect(projectVariable(VARIABLE)).to.equal(
      `postgres://reader:${SAVED_SECRET}@${server}/crm?port=6432&sslmode=require&host=replica.example`,
    );
  });

  it("takes a URL that names another server with its own password", async () => {
    connect(
      "postgres",
      `postgres://reader:${SAVED_SECRET}@db.example:5432/erp`,
    );
    const next = "postgres://reader:new@db.example:5432/erp?host=db2.example";
    expectOk(
      await SetDatabaseConnectionUrl("erp", next),
      "SetDatabaseConnectionUrl",
    );
    expect(projectVariable(VARIABLE)).to.equal(next);
  });
});
