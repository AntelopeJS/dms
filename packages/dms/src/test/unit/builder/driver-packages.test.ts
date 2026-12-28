import { ImplementInterface } from "@antelopejs/interface-core";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import semver from "semver";
import {
  ConfigureProject,
  GetDatabaseProject,
} from "../../../implementations/dms-builder";
import * as implementation from "../../../implementations/dms-builder";
import { driverPackages } from "../../../implementations/dms-builder/engine";
import { mockupTool, run } from "../../helpers/mockup-mcp";
import { createFixture, destroyFixture, expectOk } from "./harness";
import { projectFile } from "./helpers/project-files";

const OP_TIMEOUT = 60_000;

describe("the driver range a project can install (fails on an open driver range, which resolves a release built for another line of an interface)", () => {
  it("offers an interface-database 0.5 project each driver from its first release built for it, closed before its next minor", () => {
    expect(driverPackages("0.5.3")).to.deep.equal({
      postgres: {
        package: "@antelopejs/postgres",
        version: ">=0.5.0 <0.6.0",
      },
      mysql: { package: "@antelopejs/sql", version: ">=0.3.0 <0.4.0" },
      mongodb: { package: "@antelopejs/mongodb", version: ">=1.11.0 <1.12.0" },
      rethinkdb: {
        package: "@antelopejs/rethinkdb",
        version: ">=1.11.0 <1.12.0",
      },
    });
  });

  it("offers a project on another line of interface-database no driver", () => {
    for (const other of ["0.4.0", "0.4.7", "0.6.0"]) {
      expect(driverPackages(other), other).to.deep.equal({});
    }
  });

  it("offers nothing when the project resolves no interface-database", () => {
    expect(driverPackages(undefined)).to.deep.equal({});
  });

  it("offers a project on a preview no driver built for it none at all", () => {
    expect(driverPackages("0.5.1-next.160.ge6d2fb7")).to.deep.equal({});
  });
});

describe("connecting a driver to the project (fails on a project state that reads another interface-database than the one core resolves, or answers an open range)", function () {
  this.timeout(OP_TIMEOUT);

  let root = "";

  before(() => {
    root = createFixture({ modules: ["erp-tables"] }).root;
    ImplementInterface(Builder, implementation);
  });

  after(destroyFixture);

  it("answers and writes the range of the mongodb driver built for the interface-database the fixture resolves, closed before its next line", async () => {
    const project = await GetDatabaseProject();
    const resolved = project.ok ? project.data.interfaceDatabase : undefined;
    expect(
      semver.satisfies(resolved ?? "", "0.5.x", { includePrerelease: true }),
      resolved,
    ).to.equal(true);
    const mongodb = project.ok ? project.data.drivers.mongodb : undefined;
    expect(mongodb, resolved).to.not.equal(undefined);
    expect(mongodb).to.deep.equal(driverPackages(resolved).mongodb);
    expectOk(
      await ConfigureProject([
        {
          op: "AddModule",
          id: "mongodb-erp",
          entry: {
            source: {
              type: "package",
              package: mongodb?.package ?? "",
              version: mongodb?.version ?? "",
            },
            config: { mode: "external" },
          },
        },
      ]),
      "AddModule",
    );
    const config = projectFile(root, "antelope.config.ts");
    const written = /version: "([^"]+)"/.exec(
      config.slice(config.indexOf("mongodb-erp")),
    )?.[1];
    expect(written).to.equal(mongodb?.version);
    expect(semver.satisfies("1.11.0", written ?? "")).to.equal(true);
    expect(semver.satisfies("1.12.0", written ?? "")).to.equal(false);
  });

  it("answers the same project state to an MCP client, so the driver range it writes can start", async () => {
    const project = await GetDatabaseProject();
    expect(project.ok, JSON.stringify(project)).to.equal(true);
    const { text, isError } = await run(mockupTool("database_project"), {});
    expect(isError, text).to.equal(false);
    expect(JSON.parse(text)).to.deep.equal(JSON.parse(JSON.stringify(project)));
  });
});
