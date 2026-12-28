import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  configureProjectWithVariables,
  projectVariable,
  setConnectionUrl,
} from "../../../implementations/dms-builder/engine";
import { createFixture, destroyFixture, expectOk } from "./harness";
import { gitInit } from "./helpers/processes";

const OP_TIMEOUT = 120_000;
const CATALOG = "@antelopejs/interface-database-catalog";
const DATABASE = "@antelopejs/interface-database";
const VARIABLE = "BUILDER_DB_ERP_URL";
const MYSQL_URL = "mysql://reader:pw@db.example:3306/erp";

let root = "";

function writeEnv(text: string): void {
  fs.writeFileSync(path.join(root, ".env"), text);
}

function outcomeOf(url: string): string {
  const result = setConnectionUrl("erp", url);
  return result.ok ? "ok" : JSON.stringify(result.error);
}

/** Connects `erp`, in a project of its own, through the driver module `driverPackage`. */
function connectErp(driverPackage: string): void {
  root = createFixture({ modules: ["dms-builder", "dms-assistant"] }).root;
  gitInit(root);
  fs.writeFileSync(path.join(root, ".gitignore"), ".env\n");
  const catalog = {
    importOverrides: [
      { interface: CATALOG, source: "builder-db-erp", id: "erp" },
    ],
  };
  expectOk(
    configureProjectWithVariables(
      [
        {
          op: "AddModule",
          id: "builder-db-erp",
          entry: {
            source: {
              type: "package",
              package: driverPackage,
              version: "^0.3.0",
            },
            config: { mode: "external" },
            env: { url: VARIABLE },
            exportPriority: { [DATABASE]: -1 },
          },
        },
        {
          op: "CreateLocalModule",
          id: "erp-tables",
          path: "modules/erp-tables",
          entry: {
            importOverrides: [
              { interface: DATABASE, source: "builder-db-erp" },
            ],
          },
          connection: "erp",
        },
        { op: "ConfigureModule", id: "dms-builder", entry: catalog },
        { op: "ConfigureModule", id: "dms-assistant", entry: catalog },
      ],
      [{ name: VARIABLE, value: MYSQL_URL }],
    ),
    "connecting erp",
  );
}

describe("editing the URL of a MySQL connection (fails on an edit that writes a MySQL host mysql2 would not read, or refuses one it reads)", function () {
  this.timeout(OP_TIMEOUT);

  before(() => connectErp("@antelopejs/sql"));

  after(destroyFixture);

  it("refuses a socket path or an undecodable host, before keeping the password, and leaves .env as it was", () => {
    for (const url of [
      "mysql://reader:pw@%2Fvar%2Frun%2Fmysqld/erp",
      "mysql://reader:pw@%2fvar%2frun%2fmysqld.sock/erp",
      "mysql://reader@%2Fvar%2Frun%2Fmysqld/erp",
      "mysql://reader:pw@%ZZ/erp",
    ]) {
      const result = setConnectionUrl("erp", url);
      expect(result.ok ? "ok" : result.error, url).to.deep.equal({
        code: "invalid_config",
        issues: [
          {
            pointer: "",
            message:
              "the host is a name or an address only: no spaces, port or path",
          },
        ],
      });
      expect(projectVariable(VARIABLE)).to.equal(MYSQL_URL);
    }
  });

  it("writes a host name, an IPv6 address, or a socket given as socketPath", () => {
    for (const url of [
      "mysql://reader:pw@db2.example:3306/erp",
      "mysql://reader:pw@[::1]:3306/erp",
      "mysql:///erp?socketPath=%2Fvar%2Frun%2Fmysqld%2Fmysqld.sock",
    ]) {
      expectOk(setConnectionUrl("erp", url), url);
      expect(projectVariable(VARIABLE)).to.equal(url);
    }
  });
});

describe("editing the URL of a connection whose driver serves several engines (fails on an edit that reads the engine from the driver's package)", function () {
  this.timeout(OP_TIMEOUT);

  afterEach(destroyFixture);

  it("takes a URL of any engine @antelopejs/sql serves while the variable is not set, and no other", () => {
    connectErp("@antelopejs/sql");
    for (const url of [
      "postgres://reader:pw@db.example/erp",
      "sqlserver://reader:pw@db.example/erp",
      "mariadb://reader:pw@db.example/erp",
      "sqlite:./erp.db",
    ]) {
      writeEnv("");
      expect(outcomeOf(url), url).to.equal("ok");
      expect(projectVariable(VARIABLE)).to.equal(url);
    }
    writeEnv("");
    expect(outcomeOf("mongodb://reader:pw@db.example/erp")).to.include(
      "the connection reads postgres or",
    );
    expect(projectVariable(VARIABLE)).to.equal(undefined);
  });

  it("takes a MySQL URL alone for @antelopejs/mysql, which served no other engine", () => {
    connectErp("@antelopejs/mysql");
    writeEnv("");
    expect(outcomeOf("postgres://reader:pw@db.example/erp")).to.include(
      "the connection reads mysql URLs",
    );
    expect(outcomeOf(MYSQL_URL)).to.equal("ok");
  });

  it("keeps the password of a SQL Server URL on the same instance and in the same domain only", () => {
    connectErp("@antelopejs/sql");
    const saved = "sqlserver://reader:pw@db.example/erp?instanceName=MAIN";
    writeEnv(`${VARIABLE}="${saved}"\n`);
    for (const parameters of [
      "instanceName=OTHER",
      "InstanceName=OTHER",
      "instanceName=MAIN&domain=CORP",
      "encrypt=true",
    ]) {
      expect(
        outcomeOf(`sqlserver://reader@db.example/erp?${parameters}`),
        parameters,
      ).to.include("kept only for the same host, port and user");
    }
    expect(projectVariable(VARIABLE)).to.equal(saved);
    expect(
      outcomeOf("sqlserver://reader@db.example/erp2?instanceName=MAIN"),
    ).to.equal("ok");
    expect(projectVariable(VARIABLE)).to.equal(
      "sqlserver://reader:pw@db.example/erp2?instanceName=MAIN",
    );
  });
});
