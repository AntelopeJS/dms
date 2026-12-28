import path from "node:path";
import {
  GetResponsibleModule,
  type InterfaceConnection,
} from "@antelopejs/interface-core";
import { internal } from "@antelopejs/interface-core/internal";
import { expect } from "chai";
import { z } from "zod";
import { mockupTool, run } from "../../helpers/mockup-mcp";

const CATALOG_INTERFACE = "@antelopejs/interface-database-catalog";
const OWN_MODULE = GetResponsibleModule() ?? "";
const SELECTED_PROVIDER = path.join(
  __dirname,
  "..",
  "builder",
  "helpers",
  "catalog-provider",
);
const SECOND_PROVIDER = path.join(__dirname, "helpers", "warehouse-catalog");

const relations = mockupTool("database_relations");
const connections = mockupTool("database_connections");
const profile = mockupTool("database_profile");

let kept: InterfaceConnection[] | undefined;

function declare(declared: InterfaceConnection[]): void {
  internal.interfaceConnections[OWN_MODULE] ??= {};
  internal.interfaceConnections[OWN_MODULE][CATALOG_INTERFACE] = declared;
}

describe("the database MCP tools read each catalog connection by its id, so when a project declares several and the DMS's own import selects one, the second database is as visible as the first", () => {
  beforeEach(() => {
    kept = internal.interfaceConnections[OWN_MODULE]?.[CATALOG_INTERFACE];
    declare([
      { id: "shop", path: SELECTED_PROVIDER, selected: true },
      { id: "warehouse", path: SECOND_PROVIDER, selected: false },
    ]);
  });

  afterEach(() => {
    if (kept === undefined) {
      delete internal.interfaceConnections[OWN_MODULE]?.[CATALOG_INTERFACE];
    } else {
      declare(kept);
    }
  });

  it("lists the relations of a connection the catalog import does not select", async () => {
    const { text, isError } = await run(relations, { connection: "warehouse" });
    expect(isError, text).to.equal(false);
    const listed = z
      .array(z.object({ schema: z.string(), name: z.string() }))
      .parse(JSON.parse(text));
    expect(listed.map(({ schema, name }) => `${schema}.${name}`)).to.deep.equal(
      ["inventory.stock"],
    );
  });

  it("describes every declared connection through its own provider", async () => {
    const { text, isError } = await run(connections, {});
    expect(isError, text).to.equal(false);
    const described = z
      .array(z.object({ connection: z.string(), engine: z.string() }))
      .parse(JSON.parse(text));
    expect(described).to.deep.equal([
      { connection: "shop", engine: "spec-engine" },
      { connection: "warehouse", engine: "warehouse-engine" },
    ]);
  });

  it("refuses to profile columns of no named relation (fails when it answers a success that says nothing of them)", async () => {
    const { text, isError } = await run(profile, {
      connection: "warehouse",
      columns: ["quantity"],
    });
    expect(isError, text).to.equal(true);
    expect(text).to.match(/^columns: .*`relation`/);
  });

  it("names the declared connections when asked for another", async () => {
    const { text, isError } = await run(relations, { connection: "erp" });
    expect(isError).to.equal(true);
    expect(JSON.parse(text)).to.deep.equal({
      ok: false,
      error: {
        code: "unknown_connection",
        connection: "erp",
        known: ["shop", "warehouse"],
      },
    });
  });
});
