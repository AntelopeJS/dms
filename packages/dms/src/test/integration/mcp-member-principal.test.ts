import { expect } from "chai";
import { z } from "zod";
import { serveMcpSession, stopServingMcpSession } from "../../mcp/route";
import { MCP_TOOLS } from "../../mcp/tools";
import { resetDatabase } from "../helpers/db";
import {
  callTool,
  freshTenantId,
  listedTools,
  type McpMessage,
  mcpPost,
  memberTokenOf,
  newMember,
  type Person,
} from "../helpers/data-tools";
import { readBridgeConfig, rewriteBridgeToken } from "../helpers/mcp";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const DATA_TOOLS = [
  "data_list_pages",
  "data_describe_page",
  "data_read_rows",
  "data_load",
  "data_compute",
];
/** What a read token lists while the Act capability is on: the data tools, and the actions it may list and propose. */
const READ_TOKEN_TOOLS = [...DATA_TOOLS, "list_actions", "propose_action"];
const FORWARDED = {
  "x-forwarded-for": "203.0.113.7",
  forwarded: "for=203.0.113.7",
  via: "1.1 proxy.example.com",
};

const RefusalSchema = z.object({
  error: z.object({ code: z.number(), message: z.string() }),
});

function call(name: string): McpMessage {
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: {} },
  };
}

describe("[integration] /dms/mcp knows who calls it", function () {
  this.timeout(30_000);
  let owner: Person;

  before(async () => {
    await resetDatabase();
    owner = await newMember(freshTenantId("principal"), "owner");
  });

  it("lists a member token the data tools alone, and refuses it a builder tool", async () => {
    const token = await memberTokenOf(owner);
    expect(await listedTools(token)).to.deep.equal(READ_TOKEN_TOOLS);
    const refused = await mcpPost(token, call("builder_catalog"));
    expect(refused.status).to.equal(HTTP_OK);
    expect(RefusalSchema.parse(refused.data).error.message).to.match(
      /builder_catalog/,
    );
  });

  it("lists the local process token no data tool, and refuses it one", async () => {
    const local = readBridgeConfig().token;
    const names = await listedTools(local);
    expect(names).to.include("builder_catalog");
    expect(names.filter((name) => name.startsWith("data_"))).to.deep.equal([]);
    const refused = await mcpPost(local, call("data_list_pages"));
    expect(RefusalSchema.parse(refused.data).error.message).to.match(
      /member token/,
    );
  });

  it("serves a member call a proxy relayed, which the local token is refused", async () => {
    const token = await memberTokenOf(owner);
    expect(await listedTools(token, FORWARDED)).to.deep.equal(READ_TOKEN_TOOLS);
    const relayed = await mcpPost(
      readBridgeConfig().token,
      call("builder_catalog"),
      FORWARDED,
    );
    expect(relayed.status).to.equal(403);
  });

  describe("once the local session is no longer served, as with the builder MCP off", () => {
    let localToken: string;

    before(() => {
      localToken = readBridgeConfig().token;
      stopServingMcpSession();
    });

    after(() => {
      rewriteBridgeToken(serveMcpSession({ access: "full", tools: MCP_TOOLS }));
    });

    it("refuses the local token and still serves member calls", async () => {
      const refused = await mcpPost(localToken, call("builder_catalog"));
      expect(refused.status).to.equal(HTTP_UNAUTHORIZED);
      const token = await memberTokenOf(owner);
      const pages = await callTool(token, "data_list_pages");
      expect(pages.isError, pages.text).to.equal(false);
    });
  });
});
