import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { useCatalogConnections } from "../helpers/catalog-connections";
import { createClient } from "../helpers/http";
import { readBridgeConfig } from "../helpers/mcp";

const HELPERS = path.join(__dirname, "..", "unit");
const SELECTED_PROVIDER = path.join(
  HELPERS,
  "builder",
  "helpers",
  "catalog-provider",
);
const SECOND_PROVIDER = path.join(
  HELPERS,
  "mcp",
  "helpers",
  "warehouse-catalog",
);

const CallAnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })).min(1),
    isError: z.boolean().optional(),
  }),
});

describe("[integration] database MCP tools over the route, which run in the module serving HTTP with the builder off and still read both of the DMS's own connections", () => {
  const client = createClient();

  async function call(name: string, args: { connection?: string }) {
    const response = await client.post(
      "/dms/mcp",
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      },
      { headers: { authorization: `Bearer ${readBridgeConfig().token}` } },
    );
    const { result } = CallAnswerSchema.parse(response.data);
    return { text: result.content[0].text, isError: result.isError === true };
  }

  useCatalogConnections([
    { id: "shop", path: SELECTED_PROVIDER, selected: true },
    { id: "warehouse", path: SECOND_PROVIDER, selected: false },
  ]);

  it("lists every connection the DMS declares", async () => {
    const { text, isError } = await call("database_connections", {});
    expect(isError, text).to.equal(false);
    const listed = z
      .array(z.object({ connection: z.string(), engine: z.string() }))
      .parse(JSON.parse(text));
    expect(listed).to.deep.equal([
      { connection: "shop", engine: "spec-engine" },
      { connection: "warehouse", engine: "warehouse-engine" },
    ]);
  });

  it("lists the relations of the connection the catalog import does not select", async () => {
    const { text, isError } = await call("database_relations", {
      connection: "warehouse",
    });
    expect(isError, text).to.equal(false);
    const listed = z
      .array(z.object({ schema: z.string(), name: z.string() }))
      .parse(JSON.parse(text));
    expect(listed.map(({ schema, name }) => `${schema}.${name}`)).to.deep.equal(
      ["inventory.stock"],
    );
  });
});
