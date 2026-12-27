import { randomUUID } from "node:crypto";
import { expect } from "chai";
import { z } from "zod";
import { createClient } from "../helpers/http";
import { readBridgeConfig } from "../helpers/mcp";

const ROUTE = "/dms/mcp";
const OVER_ONE_MEBIBYTE = 1024 * 1024 + 1;

const CallAnswerSchema = z.object({
  result: z.object({ content: z.array(z.object({ text: z.string() })) }),
});
const HELD = /^builder_delete_page was not run: no one has confirmed it yet\./;
const SESSIONLESS =
  /^builder_delete_page was not run: the MCP client sent no session/;

const RefusalSchema = z.object({
  error: z.object({ code: z.number(), message: z.string() }),
});

const ToolsAnswerSchema = z.object({
  id: z.number(),
  result: z.object({ tools: z.array(z.object({ name: z.string() })) }),
});

describe("[integration] mcp route", () => {
  const client = createClient();
  const ping = { jsonrpc: "2.0", id: 1, method: "ping" };

  function bearer(): string {
    return `Bearer ${readBridgeConfig().token}`;
  }

  it("refuses a request a proxy relayed, even with this start's credential", async () => {
    const relayed = {
      "x-forwarded-for": "203.0.113.7",
      forwarded: "for=203.0.113.7",
      "x-real-ip": "203.0.113.7",
      via: "1.1 proxy.example.com",
      "x-forwarded-host": "app.example.com",
      "x-forwarded-proto": "https",
      "true-client-ip": "203.0.113.7",
      "cf-connecting-ip": "203.0.113.7",
    };
    for (const [header, value] of Object.entries(relayed)) {
      const response = await client.post(ROUTE, ping, {
        headers: { authorization: bearer(), [header]: value },
      });
      expect(response.status, header).to.equal(403);
    }
  });

  it("answers 405 to GET and DELETE, as Streamable HTTP asks (fails when a client that opens a stream or ends its session is told the session is gone)", async () => {
    for (const method of ["GET", "DELETE"]) {
      const response = await client.request({ method, url: ROUTE });
      expect(response.status, method).to.equal(405);
      expect(response.headers.allow, method).to.equal("POST");
    }
  });

  it("refuses a missing or wrong credential", async () => {
    const missing = await client.post(ROUTE, ping);
    const wrong = await client.post(ROUTE, ping, {
      headers: { authorization: "Bearer not-this-start" },
    });
    expect(missing.status).to.equal(401);
    expect(missing.data).to.deep.equal({ error: "unauthorized" });
    expect(wrong.status).to.equal(401);
    expect(wrong.data).to.deep.equal({ error: "unauthorized" });
  });

  it("answers initialize and lists the tools for this start's credential", async () => {
    const headers = { authorization: bearer() };
    const initialized = await client.post(
      ROUTE,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18" },
      },
      { headers },
    );
    expect(initialized.status).to.equal(200);
    expect(initialized.data).to.have.nested.property(
      "result.serverInfo.name",
      "dms",
    );

    const listed = await client.post(
      ROUTE,
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { headers },
    );
    const names = ToolsAnswerSchema.parse(listed.data).result.tools.map(
      ({ name }) => name,
    );
    expect(names).to.include.members([
      "builder_catalog",
      "builder_configure_project",
      "list_pages",
      "query_logs",
    ]);
  });

  it("accepts a notification with 202 and no body", async () => {
    const response = await client.post(
      ROUTE,
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { headers: { authorization: bearer() }, responseType: "text" },
    );
    expect(response.status).to.equal(202);
    expect(response.data).to.equal("");
  });

  it("refuses a body past 1 MiB with 413", async () => {
    const response = await client.post(ROUTE, "x".repeat(OVER_ONE_MEBIBYTE), {
      headers: { authorization: bearer(), "content-type": "application/json" },
    });
    expect(response.status).to.equal(413);
  });

  it("answers a body that is not JSON with a JSON-RPC parse error", async () => {
    const response = await client.post(ROUTE, "{ not json", {
      headers: { authorization: bearer(), "content-type": "application/json" },
      transformRequest: [(body: string) => body],
    });
    expect(response.status).to.equal(400);
    expect(response.data).to.have.nested.property("error.code", -32700);
  });
});

describe("[integration] mcp route access", () => {
  const client = createClient();

  function bearer(): string {
    return `Bearer ${readBridgeConfig().token}`;
  }

  it("serves a session whose bridge asked for safe access as safe on a full server, and never widens a request past it", async () => {
    async function names(access: string): Promise<string[]> {
      const listed = await client.post(
        ROUTE,
        { jsonrpc: "2.0", id: 4, method: "tools/list" },
        { headers: { authorization: bearer(), "mcp-client-access": access } },
      );
      return ToolsAnswerSchema.parse(listed.data).result.tools.map(
        ({ name }) => name,
      );
    }
    const safe = await names("safe");
    expect(safe).to.include("builder_catalog");
    expect(safe).to.not.include.members([
      "builder_configure_project",
      "builder_delete_resource",
      "builder_set_connection_access",
    ]);
    expect(await names("full")).to.include("builder_configure_project");
    expect(await names("root")).to.include("builder_configure_project");

    const refused = await client.post(
      ROUTE,
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "builder_configure_project", arguments: {} },
      },
      {
        headers: {
          authorization: bearer(),
          "mcp-session-id": "route-safe-session",
          "mcp-client-access": "safe",
        },
      },
    );
    expect(RefusalSchema.parse(refused.data).error.message).to.contain(
      "is not available in MCP mode",
    );
  });
});

describe("[integration] mcp route sessions", () => {
  const client = createClient();

  async function deletePage(
    pageRef: string,
    sessionHeader: { "mcp-session-id"?: string },
  ): Promise<string> {
    const response = await client.post(
      ROUTE,
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "builder_delete_page", arguments: { pageRef } },
      },
      {
        headers: {
          authorization: `Bearer ${readBridgeConfig().token}`,
          ...sessionHeader,
        },
      },
    );
    return CallAnswerSchema.parse(response.data).result.content[0]?.text ?? "";
  }

  it("holds a deletion for the session its mcp-session-id header names, and again for another session", async () => {
    const pageRef = `/route-hold-${randomUUID()}`;
    expect(
      await deletePage(pageRef, { "mcp-session-id": "route-session-a" }),
    ).to.match(HELD);
    expect(
      await deletePage(pageRef, { "mcp-session-id": "route-session-b" }),
    ).to.match(HELD);
  });

  it("refuses a deletion sent with no session header every time, so no repeat of it runs", async () => {
    const pageRef = `/route-hold-${randomUUID()}`;
    expect(await deletePage(pageRef, {})).to.match(SESSIONLESS);
    expect(await deletePage(pageRef, {})).to.match(SESSIONLESS);
  });

  it("refuses a deletion sent with an empty session header every time, as one with none", async () => {
    const pageRef = `/route-hold-${randomUUID()}`;
    expect(await deletePage(pageRef, { "mcp-session-id": "" })).to.match(
      SESSIONLESS,
    );
    expect(await deletePage(pageRef, { "mcp-session-id": "" })).to.match(
      SESSIONLESS,
    );
  });
});
