import path from "node:path";
import { expect } from "chai";
import { useCatalogConnections } from "../../helpers/catalog-connections";
import { mockupTool, run } from "../../helpers/mockup-mcp";

const SELECTED_PROVIDER = path.join(
  __dirname,
  "..",
  "builder",
  "helpers",
  "catalog-provider",
);
const SECOND_PROVIDER = path.join(__dirname, "helpers", "warehouse-catalog");

const relations = mockupTool("database_relations");
const profile = mockupTool("database_profile");

describe("the database MCP tools read each catalog connection by its id, so when a project declares several and the DMS's own import selects one, the second database is as visible as the first", () => {
  useCatalogConnections([
    { id: "shop", path: SELECTED_PROVIDER, selected: true },
    { id: "warehouse", path: SECOND_PROVIDER, selected: false },
  ]);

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
