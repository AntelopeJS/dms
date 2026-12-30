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
import { destroyFixture, expectOk, type Fixture } from "./harness";
import { createConnectedErpFixture } from "./helpers/database-connection-fixture";

const VARIABLE = "BUILDER_DB_ERP_URL";
const TLS = JSON.stringify({ key: "KEYPEM", passphrase: "PASSPHRASE1" });

let app: Fixture;

function writeEnv(text: string): void {
  fs.writeFileSync(path.join(app.root, ".env"), text);
}

describe("the details of a connection hold no secret of its URL: one left among the options shows it to everyone who may edit the connection", function () {
  this.timeout(60_000);

  before(() => {
    app = createConnectedErpFixture();
  });

  after(destroyFixture);

  it("answers no private key a MySQL URL holds in its TLS options, and keeps it on the same server", () => {
    writeEnv(
      `${VARIABLE}='mysql://reader@db.example/erp?ssl=${encodeURIComponent(TLS)}&charset=utf8'\n`,
    );
    const details = expectOk(
      connectionDetails(defined(connectionWiring("erp"))),
      "connectionDetails",
    );
    expect(details.options).to.deep.equal({ charset: "utf8" });

    expectOk(
      setConnectionUrl("erp", "mysql://reader@db.example/erp2"),
      "setConnectionUrl",
    );
    const saved = new URL(defined(projectVariable(VARIABLE)));
    expect(saved.pathname).to.equal("/erp2");
    expect(saved.searchParams.get("ssl")).to.equal(TLS);
  });
});
