import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  connectionDetails,
  connectionWiring,
  projectVariable,
  setConnectionUrl,
} from "../../../implementations/dms-builder/engine";
import { defined } from "../../helpers/defined";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import {
  connect,
  tablesEntry,
  URL as WIRED_URL,
} from "./helpers/database-connection-fixture";
import { gitInit } from "./helpers/processes";
import { refusalOf } from "./helpers/refusal";

const VARIABLE = "BUILDER_DB_ERP_URL";

let app: Fixture;

function writeEnv(text: string): void {
  fs.writeFileSync(path.join(app.root, ".env"), text);
}

describe("the URL a connection's variable holds, in the shapes a person writes by hand", function () {
  this.timeout(60_000);

  before(() => {
    app = createFixture({ modules: ["dms-builder", "dms-assistant"] });
    gitInit(app.root);
    fs.writeFileSync(path.join(app.root, ".gitignore"), ".env\n");
    connect("erp", {
      op: "CreateLocalModule",
      id: "erp-tables",
      path: "modules/erp-tables",
      entry: tablesEntry("erp"),
      connection: "erp",
    });
  });

  after(destroyFixture);

  for (const { state, text } of [
    { state: "a fresh clone has no .env", text: undefined },
    { state: "it holds a mistyped URL", text: `${VARIABLE}="postgres//db"\n` },
  ]) {
    it(`takes a URL of the driver's engine while ${state}`, () => {
      if (text === undefined) {
        fs.rmSync(path.join(app.root, ".env"), { force: true });
      } else {
        writeEnv(text);
      }
      expect(
        refusalOf(setConnectionUrl("erp", "mysql://reader:pw@db.example/erp")),
      ).to.include("postgres");
      expectOk(setConnectionUrl("erp", WIRED_URL), "setConnectionUrl");
      expect(projectVariable(VARIABLE)).to.equal(WIRED_URL);
    });
  }

  it("takes a Unix socket for a PostgreSQL connection the project has (fails when the edit refuses what only the check of a new connection refuses)", () => {
    const url = "postgres://reader:pw@%2Fvar%2Frun%2Fpostgresql/erp";
    writeEnv(`${VARIABLE}="${WIRED_URL}"\n`);
    expectOk(setConnectionUrl("erp", url), "setConnectionUrl");
    expect(projectVariable(VARIABLE)).to.equal(url);
  });

  for (const [stored, next] of [
    ["postgresql", "postgres"],
    ["postgres", "postgresql"],
  ]) {
    it(`replaces a ${stored}: URL by a ${next}: one, keeping its password (fails on the two names of one scheme read as two engines)`, () => {
      writeEnv(`${VARIABLE}="${stored}://reader:pw@db.example:5432/erp"\n`);
      expectOk(
        setConnectionUrl("erp", `${next}://reader@db.example:5432/erp`),
        "setConnectionUrl",
      );
      expect(projectVariable(VARIABLE)).to.equal(
        `${next}://reader:pw@db.example:5432/erp`,
      );
    });
  }

  it("says that a MongoDB URL of several hosts is edited in .env, and leaves it there", () => {
    const url = "mongodb://reader:pw@h1.example:27017,h2.example:27017/erp";
    writeEnv(`${VARIABLE}="${url}"\n`);
    const details = connectionDetails(defined(connectionWiring("erp")));
    expect(refusalOf(details)).to.include("several hosts");
    expect(
      refusalOf(setConnectionUrl("erp", "mongodb://reader:pw@h1.example/erp")),
    ).to.include("several hosts");
    expect(projectVariable(VARIABLE)).to.equal(url);
  });

  it("reads a comma of a MongoDB password as part of it, and one between hosts as several hosts (fails on a check that takes any comma before the path)", () => {
    const details = (url: string) => {
      writeEnv(`${VARIABLE}="${url}"\n`);
      return connectionDetails(defined(connectionWiring("erp")));
    };
    expect(
      expectOk(
        details("mongodb://reader:p,w@h1.example:27017/erp"),
        "connectionDetails",
      ),
    ).to.include({ host: "h1.example", port: "27017", user: "reader" });
    expect(
      refusalOf(details("mongodb://reader:p,w@h1.example,h2.example/erp")),
    ).to.include("several hosts");
  });
});
