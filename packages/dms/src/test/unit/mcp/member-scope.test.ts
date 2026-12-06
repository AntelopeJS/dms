import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { expect } from "chai";
import { z } from "zod";
import {
  answerMcpMessage,
  type McpMember,
  type McpSession,
} from "../../../mcp/protocol";
import { defineTool, type McpTool, textResult } from "../../../mcp/tool";
import { MCP_TOOLS } from "../../../mcp/tools";

const ListAnswerSchema = z.object({
  result: z.object({ tools: z.array(z.object({ name: z.string() })) }),
});
const CallAnswerSchema = z.object({
  result: z.object({ content: z.array(z.object({ text: z.string() })) }),
});
const ErrorAnswerSchema = z.object({
  error: z.object({ code: z.number(), message: z.string() }),
});

const writeStub = defineTool({
  name: "data_write_stub",
  title: "Write stub",
  description: "Changes data.",
  effect: "data",
  input: z.object({}),
  run: async () => textResult("written"),
});

const readStub = defineTool({
  name: "data_read_stub",
  title: "Read stub",
  description: "Reads data.",
  effect: "data",
  readOnly: true,
  input: z.object({}),
  run: async (_args, _sessionId, _client, member) =>
    textResult(`read as ${String(member?.user._id)}`),
});

const TOOLS: readonly McpTool[] = [...MCP_TOOLS, writeStub, readStub];

function member(scope: McpMember["scope"]): McpSession {
  return {
    member: {
      user: UserModel.fromPlainData({ _id: "member-1" }),
      tenantId: "tenant-1",
      scope,
      binding: { kind: "session", sessionId: "session-1" },
      origin: "http://127.0.0.1:1",
    },
    tools: TOOLS,
  };
}

async function listed(session: McpSession): Promise<string[]> {
  const reply = await answerMcpMessage(
    session,
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    "s",
  );
  return ListAnswerSchema.parse(reply).result.tools.map(({ name }) => name);
}

function call(session: McpSession, name: string) {
  return answerMcpMessage(
    session,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: {} },
    },
    "s",
  );
}

describe("[unit] /dms/mcp serves each principal its own tools", () => {
  it("lists a read member token the read data tools only", async () => {
    const names = await listed(member("read"));
    expect(names).to.include("data_read_stub");
    expect(names).to.not.include("data_write_stub");
    expect(names.every((name) => name.startsWith("data_"))).to.equal(true);
  });

  it("refuses a read member token a data tool that writes, and runs it for read-write", async () => {
    const refused = ErrorAnswerSchema.parse(
      await call(member("read"), "data_write_stub"),
    );
    expect(refused.error.message).to.match(/read-only/);
    const written = CallAnswerSchema.parse(
      await call(member("read-write"), "data_write_stub"),
    );
    expect(written.result.content[0]?.text).to.equal("written");
    expect(await listed(member("read-write"))).to.include("data_write_stub");
  });

  it("runs a read data tool as the member the token names", async () => {
    const answer = CallAnswerSchema.parse(
      await call(member("read"), "data_read_stub"),
    );
    expect(answer.result.content[0]?.text).to.equal("read as member-1");
  });

  it("never serves a member token a builder, read or project tool", async () => {
    for (const tool of MCP_TOOLS.filter(({ effect }) => effect !== "data")) {
      const refused = ErrorAnswerSchema.parse(
        await call(member("read-write"), tool.name),
      );
      expect(refused.error.message, tool.name).to.match(/member token/);
    }
  });

  it("never serves the local token a data tool, at either access", async () => {
    for (const access of ["safe", "full"] as const) {
      const session: McpSession = { access, tools: TOOLS };
      expect(
        (await listed(session)).filter((name) => name.startsWith("data_")),
      ).to.deep.equal([]);
      for (const name of ["data_read_stub", "data_list_pages"]) {
        const refused = ErrorAnswerSchema.parse(await call(session, name));
        expect(refused.error.message, name).to.match(/member token/);
      }
    }
  });
});
