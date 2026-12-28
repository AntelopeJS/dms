import fs from "node:fs";
import path from "node:path";
import { ImplementInterface } from "@antelopejs/interface-core";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import {
  ownModuleId,
  setCatalogConnectionsForTests,
  setModuleReloadForTests,
} from "../../../implementations/dms-builder/engine";
import { CONFIRMATION_REQUIRED_CODE } from "../../../mcp/confirmation-gate";
import { mockupTool } from "../../helpers/mockup-mcp";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { RAISE_REFUSED, READ_ONLY } from "./helpers/connection-access";
import { CATALOG, DATABASE } from "./helpers/database-connection-fixture";
import { projectFile } from "./helpers/project-files";
import { refusalOf } from "./helpers/refusal";
import { FAKE_CATALOG, OP_TIMEOUT } from "./mapped-database";
import { reloadedAtOnce } from "./reload-stub";

const SESSION = "removed-connection";
const CONFIG = "antelope.config.ts";
const SAVED_SECRET = "erp-saved-secret";
const ERP_DRIVER = "builder-db-erp";
const ERP_VARIABLE = "BUILDER_DB_ERP_URL";
const DMS_DATABASE_SOURCE =
  'source: { type: "package", package: "@antelopejs/dms-database", version: "0.5.0" }';
const GRANT = 'externalConnections: { erp: { access: "read-write" } }';

const AccessAnswerSchema = z.object({
  access: z.enum(["read", "read-write"]),
});

let app: Fixture;

function writeConfig(dmsDatabase: string, members = ""): void {
  fs.writeFileSync(
    path.join(app.root, CONFIG),
    `import { defineConfig } from "@antelopejs/interface-core/config";

export default defineConfig({
  name: "fixture",
  modules: {
    app: { source: { type: "local", path: "." } },
    "${ownModuleId()}": { source: { type: "package", package: "@antelopejs/dms", version: "0.33.0" } },
    mongodb: { source: { type: "package", package: "@antelopejs/mongodb", version: "1.10.0" } },
    "dms-database": ${dmsDatabase},
  },
${members}});
`,
  );
}

/** Calls the tool the MCP server serves under `name`, twice when it asks for a confirmation, as an agent does. */
async function callConfirmed(name: string, args: JsonValue) {
  const first = await mockupTool(name).call(args, SESSION);
  const held = first.content.at(-1)?.text.includes(CONFIRMATION_REQUIRED_CODE);
  const answer = held ? await mockupTool(name).call(args, SESSION) : first;
  return {
    shown: first.content.map(({ text }) => text).join("\n"),
    text: answer.content[0]?.text ?? "",
    isError: answer.isError === true,
  };
}

async function succeeded(name: string, args: JsonValue): Promise<string> {
  const { text, isError } = await callConfirmed(name, args);
  expect(isError, text).to.equal(false);
  return text;
}

/** The driver, the tables module and the catalog connection of a database an agent connects as `erp`. */
function databaseSteps(name: string, variable: string): JsonValue[] {
  const driver = `builder-db-${name}`;
  return [
    {
      op: "AddModule",
      id: driver,
      entry: {
        source: {
          type: "package",
          package: "@antelopejs/postgres",
          version: "^0.4.9",
        },
        config: { mode: "external" },
        env: { url: variable },
        exportPriority: { [DATABASE]: -1 },
      },
    },
    {
      op: "CreateLocalModule",
      id: `${name}-tables`,
      path: `modules/${name}-tables`,
      connection: "erp",
      entry: { importOverrides: [{ interface: DATABASE, source: driver }] },
    },
    {
      op: "ConfigureModule",
      id: ownModuleId(),
      entry: {
        importOverrides: [{ interface: CATALOG, source: driver, id: "erp" }],
      },
    },
  ];
}

/** The dms-database step that registers `erp`, as `GetDatabaseProject` documents it, with `config`. */
function registration(name: string, config: JsonValue): JsonValue {
  const source = `builder-db-${name}`;
  return {
    op: "ConfigureModule",
    id: "dms-database",
    entry: {
      config,
      importOverrides: [
        { interface: DATABASE, source: "mongodb" },
        { interface: DATABASE, source, id: "erp" },
        { interface: CATALOG, source, id: "erp" },
      ],
    },
  };
}

function access(value: string): JsonValue {
  return { externalConnections: { erp: { access: value } } };
}

/** Connects `erp` as an agent does, its URL written in `.env` by the person. */
async function connectErp(registered = true): Promise<void> {
  fs.writeFileSync(path.join(app.root, ".env.example"), "KEEP=\n");
  await succeeded("builder_configure_project", {
    steps: [
      ...databaseSteps("erp", ERP_VARIABLE),
      ...(registered ? [registration("erp", access("read"))] : []),
    ],
  });
  fs.writeFileSync(
    path.join(app.root, ".env"),
    `KEEP=1\n${ERP_VARIABLE}="postgres://reader:${SAVED_SECRET}@db.example:5432/erp"\n`,
  );
}

function grantErp(): Promise<string> {
  return succeeded("builder_set_connection_access", {
    connection: "erp",
    access: "read-write",
  });
}

async function removeErp(): Promise<void> {
  expectOk(
    await implementation.RemoveDatabaseConnection("erp"),
    "RemoveDatabaseConnection",
  );
}

/** What the project lets the dashboard do on the database now connected as `erp`. */
async function accessOfCrm(): Promise<string> {
  const text = await succeeded("builder_mapping", {
    connection: "erp",
    module: "crm-tables",
  });
  return AccessAnswerSchema.parse(JSON.parse(text)).access;
}

function config(): string {
  return projectFile(app.root, CONFIG);
}

/** Gives each test a project with dms-database and a catalog that answers for `erp`. */
function useProject(): void {
  before(() => {
    ImplementInterface(Builder, implementation);
    setModuleReloadForTests(reloadedAtOnce);
  });

  beforeEach(() => {
    app = createFixture();
    writeConfig(`{ ${DMS_DATABASE_SOURCE} }`);
    setCatalogConnectionsForTests({ erp: FAKE_CATALOG });
  });

  afterEach(() => {
    setCatalogConnectionsForTests();
    destroyFixture();
  });

  after(() => {
    setModuleReloadForTests();
  });
}

describe("[unit] a removed connection leaves nothing to the next database connected under its id (fails on a removal that keeps its dms-database registration or its access)", function () {
  this.timeout(OP_TIMEOUT);

  useProject();

  it("takes out the registration, the access, the driver, its variable and the saved URL of a connection registered with dms-database", async () => {
    await connectErp();
    await grantErp();
    await removeErp();
    expect(config()).to.not.include(ERP_DRIVER);
    expect(config()).to.not.include("read-write");
    expect(config()).to.not.include(ERP_VARIABLE);
    expect(config()).to.match(
      /interface: "@antelopejs\/interface-database",\s*source: "mongodb"/,
    );
    expect(projectFile(app.root, ".env")).to.equal("KEEP=1\n");
    expect(projectFile(app.root, ".env.example")).to.equal("KEEP=\n");
  });

  it("gives another database an agent connects under the id read access only, and serves none of its write routes", async () => {
    await connectErp();
    await grantErp();
    await removeErp();
    const connected = await callConfirmed("builder_configure_project", {
      steps: databaseSteps("crm", "BUILDER_DB_CRM_URL"),
    });
    expect(connected.isError, connected.text).to.equal(false);
    expect(await accessOfCrm()).to.equal("read");
    const mapped = await callConfirmed("builder_map_resources", {
      module: "crm-tables",
      connection: "erp",
      resources: [
        {
          relation: "sales.countries",
          label: "name",
          tableView: true,
          writable: true,
          fields: [{ column: "name" }],
        },
      ],
    });
    expect(mapped.isError, mapped.text).to.equal(true);
    expect(mapped.text).to.include(JSON.stringify(READ_ONLY).slice(1, -1));
  });

  it("refuses an agent that connects another database under the id with read-write", async () => {
    await connectErp(false);
    await grantErp();
    await removeErp();
    const refused = await callConfirmed("builder_configure_project", {
      steps: [
        ...databaseSteps("crm", "BUILDER_DB_CRM_URL"),
        registration("crm", access("read-write")),
      ],
    });
    expect(refused.isError, refused.text).to.equal(true);
    expect(refused.text).to.include(RAISE_REFUSED);
  });

  it("takes out the access an environment or a variable gives the connection", async () => {
    writeConfig(
      `{ ${DMS_DATABASE_SOURCE} }`,
      `  envOverrides: {
    ERP_ACCESS: "modules.dms-database.config.externalConnections.erp.access",
    BOTH: ["modules.app.config.kept", "modules.dms-database.config.externalConnections.erp.access"],
  },
  environments: {
    default: { modules: { "dms-database": { config: { ${GRANT} } } } },
    staging: { envOverrides: { ERP_ACCESS: "modules.dms-database.config.externalConnections.erp.access" } },
  },
`,
    );
    await connectErp();
    await removeErp();
    expect(config()).to.not.include("read-write");
    expect(config()).to.not.include("externalConnections.erp");
    expect(config()).to.include("modules.app.config.kept");
  });

  it("keeps the registration and the access of every other connection", async () => {
    const archive = `{ interface: "${DATABASE}", source: "builder-db-archive", id: "archive" }`;
    writeConfig(
      `{ ${DMS_DATABASE_SOURCE}, config: { externalConnections: { archive: { access: "read-write" } } }, importOverrides: [${archive}] }`,
    );
    await connectErp();
    await removeErp();
    expect(config()).to.match(/archive: \{\s*access: "read-write"/);
    expect(config()).to.include('source: "builder-db-archive"');
  });
});

describe("[unit] removing a connection whose access the builder cannot read (fails on a removal that answers ok and leaves the access in place)", function () {
  this.timeout(OP_TIMEOUT);

  useProject();

  it("refuses to remove a connection whose access it cannot read, and leaves the project as it was", async () => {
    for (const [entry, members] of [
      [`{ ${DMS_DATABASE_SOURCE}, config: DATABASE_CONFIG }`, ""],
      [
        `{ ${DMS_DATABASE_SOURCE}, config: { externalConnections: { [ERP]: { access: "read-write" } } } }`,
        "",
      ],
      [`{ ${DMS_DATABASE_SOURCE} }`, "  environments: { ...SHARED },\n"],
    ]) {
      writeConfig(`{ ${DMS_DATABASE_SOURCE} }`);
      fs.rmSync(path.join(app.root, "modules"), {
        recursive: true,
        force: true,
      });
      await connectErp(false);
      const connected = config()
        .replace(/"dms-database": .*,\n/, () => `"dms-database": ${entry},\n`)
        .replace(/\n\}\);\n$/, () => `\n${members}});\n`);
      fs.writeFileSync(path.join(app.root, CONFIG), connected);
      const refused = await implementation.RemoveDatabaseConnection("erp");
      expect(refusalOf(refused), entry).to.include(
        "in a way the builder cannot read",
      );
      expect(config()).to.equal(connected);
      expect(projectFile(app.root, ".env")).to.include(SAVED_SECRET);
    }
  });

  it("refuses to remove a connection whose access a module's JSON file holds or may hold, naming the file", async () => {
    await connectErp();
    for (const text of [JSON.stringify(access("read-write")), "{"]) {
      fs.writeFileSync(path.join(app.root, "antelope.dms-database.json"), text);
      const refused = await implementation.RemoveDatabaseConnection("erp");
      expect(refusalOf(refused), text).to.include("antelope.dms-database.json");
      expect(projectFile(app.root, ".env")).to.include(SAVED_SECRET);
    }
  });
});
