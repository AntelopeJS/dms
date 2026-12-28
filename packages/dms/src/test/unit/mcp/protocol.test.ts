import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import { type McpAccess, narrowedAccess } from "../../../mcp/access";
import { answerMcpMessage } from "../../../mcp/protocol";
import { defineTool, type McpTool, textResult } from "../../../mcp/tool";
import { MCP_TOOLS } from "../../../mcp/tools";

const SchemaValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(SchemaValueSchema),
    z.record(z.string(), SchemaValueSchema),
  ]),
);
const SchemaObjectSchema = z.record(z.string(), SchemaValueSchema);

const ListAnswerSchema = z.object({
  result: z.object({
    tools: z.array(
      z.object({
        name: z.string(),
        inputSchema: SchemaObjectSchema,
        annotations: z.object({ readOnlyHint: z.boolean() }),
      }),
    ),
  }),
});

const CallAnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ type: z.literal("text"), text: z.string() })),
    isError: z.boolean().optional(),
  }),
});

const ErrorAnswerSchema = z.object({
  id: z.union([z.string(), z.number(), z.null()]),
  error: z.object({ code: z.number(), message: z.string() }),
});

const RefSchema = z.object({ $ref: z.string() });
const ListSchema = z.array(SchemaValueSchema);

function refsOf(node: JsonValue): string[] {
  const list = ListSchema.safeParse(node);
  if (list.success) return list.data.flatMap(refsOf);
  const fields = SchemaObjectSchema.safeParse(node);
  if (!fields.success) return [];
  const own = RefSchema.safeParse(fields.data);
  return [
    ...(own.success ? [own.data.$ref] : []),
    ...Object.values(fields.data).flatMap(refsOf),
  ];
}

function resolveRef(root: JsonValue, ref: string): JsonValue | undefined {
  if (!ref.startsWith("#")) return undefined;
  let node: JsonValue | undefined = root;
  for (const segment of ref.slice(1).split("/")) {
    if (segment === "") continue;
    const list = ListSchema.safeParse(node);
    const fields = SchemaObjectSchema.safeParse(node);
    if (list.success) {
      node = list.data[Number(segment)];
    } else if (fields.success && Object.hasOwn(fields.data, segment)) {
      node = fields.data[segment];
    } else {
      return undefined;
    }
  }
  return node;
}

const calls = { project: 0, echo: 0 };

const echoTool = defineTool({
  name: "echo",
  title: "Echo",
  description: "Answers its text.",
  effect: "read",
  input: z.object({ text: z.string() }),
  async run({ text }) {
    calls.echo += 1;
    return textResult(text);
  },
});

const builderTool = defineTool({
  name: "build",
  title: "Build",
  description: "Edits through the builder.",
  effect: "builder",
  input: z.object({}),
  run: async () => textResult("built"),
});

const projectTool = defineTool({
  name: "configure",
  title: "Configure",
  description: "Changes the project's configuration.",
  effect: "project",
  input: z.object({}),
  async run() {
    calls.project += 1;
    return textResult("configured");
  },
});

const failingTool = defineTool({
  name: "failing",
  title: "Failing",
  description: "Throws.",
  effect: "read",
  input: z.object({}),
  run: async () => {
    throw new Error("disk full");
  },
});

const splitTool = defineTool({
  name: "split",
  title: "Split",
  description: "Answers one block for the model and one for the user.",
  effect: "read",
  input: z.object({}),
  run: async () => ({
    content: [
      { type: "text", text: "for the model" },
      {
        type: "text",
        text: "for the user",
        annotations: { audience: ["user"] },
      },
    ],
  }),
});

const TOOLS = [echoTool, builderTool, projectTool, failingTool];

function request(id: number, method: string, params?: JsonValue): JsonValue {
  return params === undefined
    ? { jsonrpc: "2.0", id, method }
    : { jsonrpc: "2.0", id, method, params };
}

async function answer(access: McpAccess, message: JsonValue) {
  return answerMcpMessage({ access, tools: TOOLS }, message, "test-session");
}

async function listed(
  access: McpAccess,
  tools: readonly McpTool[] = TOOLS,
): Promise<string[]> {
  const reply = await answerMcpMessage(
    { access, tools },
    request(1, "tools/list"),
    undefined,
  );
  return ListAnswerSchema.parse(reply).result.tools.map(({ name }) => name);
}

async function call(access: McpAccess, name: string, args: JsonValue) {
  return answer(access, request(2, "tools/call", { name, arguments: args }));
}

function answersProtocolMessages(): void {
  it("answers initialize in the client's protocol version when it speaks it, else in its newest", async () => {
    const known = await answer(
      "full",
      request(1, "initialize", { protocolVersion: "2025-03-26" }),
    );
    const unknown = await answer(
      "full",
      request(2, "initialize", { protocolVersion: "1999-01-01" }),
    );
    expect(known).to.deep.include({ id: 1 });
    expect(known).to.have.nested.property(
      "result.protocolVersion",
      "2025-03-26",
    );
    expect(known).to.have.nested.property("result.serverInfo.name", "dms");
    expect(unknown).to.have.nested.property(
      "result.protocolVersion",
      "2025-06-18",
    );
  });

  it("answers no notification, rather than an error the client never reads", async () => {
    const reply = await answer("full", {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
    expect(reply).to.equal(undefined);
  });

  it("answers no response the client sends, rather than refusing it as a request", async () => {
    const reply = await answer("full", { jsonrpc: "2.0", id: 4, result: {} });
    expect(reply).to.equal(undefined);
  });

  it("answers each request of a batch and nothing for its notifications, as 2025-03-26 asks (fails when the batch is one invalid request)", async () => {
    const replies = await answer("full", [
      request(1, "ping"),
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: 5 },
      request(3, "tools/call", { name: "echo", arguments: { text: "hi" } }),
    ]);
    const [ping, unread, echoed, ...others] = z.array(z.json()).parse(replies);
    expect(ping).to.deep.equal({ jsonrpc: "2.0", id: 1, result: {} });
    expect(ErrorAnswerSchema.parse(unread)).to.deep.include({ id: 2 });
    expect(CallAnswerSchema.parse(echoed).result.content[0]?.text).to.equal(
      "hi",
    );
    expect(others).to.deep.equal([]);
  });

  it("answers a batch of notifications nothing, and an empty one a single error", async () => {
    expect(
      await answer("full", [
        { jsonrpc: "2.0", method: "notifications/initialized" },
      ]),
    ).to.equal(undefined);
    const reply = ErrorAnswerSchema.parse(await answer("full", []));
    expect(reply.id).to.equal(null);
    expect(reply.error.code).to.equal(-32600);
  });

  it("answers an unknown method with method not found under the request's id", async () => {
    const reply = ErrorAnswerSchema.parse(
      await answer("full", request(7, "resources/list")),
    );
    expect(reply.id).to.equal(7);
    expect(reply.error.code).to.equal(-32601);
  });

  it("keeps the id of a request it cannot read, instead of answering null", async () => {
    const reply = ErrorAnswerSchema.parse(
      await answer("full", { jsonrpc: "2.0", id: 3, method: 5 }),
    );
    expect(reply.id).to.equal(3);
    expect(reply.error.code).to.equal(-32600);
  });
}

function gatesToolsByAccess(): void {
  it("lists the read and builder tools under safe access, and every tool under full", async () => {
    expect(await listed("safe")).to.deep.equal(["echo", "build", "failing"]);
    expect(await listed("full")).to.deep.equal([
      "echo",
      "build",
      "configure",
      "failing",
    ]);
  });

  it("refuses to call a project tool under safe access without running it", async () => {
    const refused = ErrorAnswerSchema.parse(
      await call("safe", "configure", {}),
    );
    expect(refused.error.code).to.equal(-32602);
    expect(calls.project).to.equal(0);

    const ran = CallAnswerSchema.parse(await call("full", "configure", {}));
    expect(ran.result.content[0]?.text).to.equal("configured");
    expect(calls.project).to.equal(1);
  });

  it("refuses arguments the tool's schema rejects, naming the argument, without running the tool", async () => {
    const reply = CallAnswerSchema.parse(
      await call("safe", "echo", { text: 5 }),
    );
    expect(reply.result.isError).to.equal(true);
    expect(reply.result.content[0]?.text).to.match(/^text: /);
    expect(calls.echo).to.equal(0);

    const ran = CallAnswerSchema.parse(
      await call("safe", "echo", { text: "hi" }),
    );
    expect(ran.result).to.deep.equal({
      content: [{ type: "text", text: "hi" }],
    });
  });

  it("keeps the audience annotation of a content block and adds none to a block without one (fails if the answer is rebuilt from type and text only, which hands the user's block to the model as its own)", async () => {
    const reply = await answerMcpMessage(
      { access: "full", tools: [splitTool] },
      request(2, "tools/call", { name: "split", arguments: {} }),
      undefined,
    );
    expect(reply).to.deep.equal({
      jsonrpc: "2.0",
      id: 2,
      result: {
        content: [
          { type: "text", text: "for the model" },
          {
            type: "text",
            text: "for the user",
            annotations: { audience: ["user"] },
          },
        ],
      },
    });
  });

  it("answers a tool that throws as a failed result, instead of failing the request", async () => {
    const reply = CallAnswerSchema.parse(await call("full", "failing", {}));
    expect(reply.result.isError).to.equal(true);
    expect(reply.result.content[0]?.text).to.equal("failing failed: disk full");
  });
}

const PROJECT_TOOLS = [
  "builder_configure_project",
  "builder_delete_resource",
  "builder_set_connection_access",
  "page_verify_submit",
];

function narrowsAccessPerRequest(): void {
  it("serves a safe request on a full server as safe: it lists no project tool and refuses one without running it", async () => {
    const access = narrowedAccess("full", "safe");
    const names = await listed(access, MCP_TOOLS);
    expect(names).to.include.members(["builder_catalog", "list_pages"]);
    expect(names).to.not.include.members(PROJECT_TOOLS);
    for (const name of PROJECT_TOOLS) {
      const reply = await answerMcpMessage(
        { access, tools: MCP_TOOLS },
        request(3, "tools/call", { name, arguments: {} }),
        "test-session",
      );
      expect(ErrorAnswerSchema.parse(reply).error.message, name).to.contain(
        "is not available in MCP mode",
      );
    }
    expect(
      ErrorAnswerSchema.parse(await call(access, "configure", {})).error.code,
    ).to.equal(-32602);
    expect(calls.project).to.equal(0);
  });

  it("keeps a safe server safe when a request asks for full access", async () => {
    const access = narrowedAccess("safe", "full");
    expect(access).to.equal("safe");
    expect(await listed(access, MCP_TOOLS)).to.not.include.members(
      PROJECT_TOOLS,
    );
    ErrorAnswerSchema.parse(await call(access, "configure", {}));
    expect(calls.project).to.equal(0);
  });

  it("serves a request that asks for no access, or one the server does not know, with the configured access", async () => {
    for (const configured of ["safe", "full"] as const) {
      for (const requested of [undefined, "", "Safe", "readonly"]) {
        expect(
          narrowedAccess(configured, requested),
          String(requested),
        ).to.equal(configured);
      }
    }
    expect(
      await listed(narrowedAccess("full", undefined), MCP_TOOLS),
    ).to.include.members(PROJECT_TOOLS);
    expect(narrowedAccess("full", "full")).to.equal("full");
    expect(narrowedAccess("safe", "safe")).to.equal("safe");
  });
}

function servesTheRealTools(): void {
  it("serves the builder tools under safe access and keeps the project configuration, connection access, resource deletion, module installs and submitted forms out", async () => {
    const safe = await listed("safe", MCP_TOOLS);
    const full = await listed("full", MCP_TOOLS);
    expect(safe).to.include.members([
      "builder_add_block",
      "builder_compose_page",
      "builder_configure_column_groups",
      "builder_configure_field",
      "builder_map_resources",
      "database_describe",
      "navigate_to_page",
    ]);
    expect(safe).to.not.include.members([
      "builder_configure_project",
      "builder_set_connection_access",
      "builder_delete_resource",
      "mockup_install_modules",
      "page_verify_submit",
    ]);
    expect(full).to.include.members([
      ...safe,
      "builder_configure_project",
      "builder_set_connection_access",
      "builder_delete_resource",
      "mockup_install_modules",
      "page_verify_submit",
    ]);
    expect(full).to.have.lengthOf(safe.length + 5);
  });

  it("serves the design tools under safe access, since they edit through the builder", async () => {
    expect(await listed("safe", MCP_TOOLS)).to.include.members([
      "design_get",
      "design_update",
      "builder_create_frontend_layer",
    ]);
  });

  it("serves the page check as a read tool that takes no way to write, and the one that submits forms as a tool that writes (fails when an argument of a tool listed read-only lets a page write)", async () => {
    const reply = await answerMcpMessage(
      { access: "full", tools: MCP_TOOLS },
      request(1, "tools/list"),
      undefined,
    );
    const { tools } = ListAnswerSchema.parse(reply).result;
    const readOnly = (name: string) =>
      tools.find((tool) => tool.name === name)?.annotations.readOnlyHint;
    expect(readOnly("page_verify")).to.equal(true);
    expect(readOnly("page_verify_submit")).to.equal(false);
    const check = tools.find(({ name }) => name === "page_verify");
    expect(check?.inputSchema.properties).to.have.all.keys([
      "page",
      "role",
      "viewports",
      "mockup",
      "mockupPage",
    ]);
  });

  it("names every tool once, so a call never reaches the wrong one", async () => {
    const names = await listed("full", MCP_TOOLS);
    expect(new Set(names).size).to.equal(names.length);
  });

  it("hands out the arguments of a recursive input, with its recursion reachable through a $ref that resolves inside the schema", async () => {
    const reply = await answerMcpMessage(
      { access: "full", tools: MCP_TOOLS },
      request(1, "tools/list"),
      undefined,
    );
    const compose = ListAnswerSchema.parse(reply).result.tools.find(
      ({ name }) => name === "builder_compose_page",
    );
    const schema = compose?.inputSchema ?? {};
    expect(schema.properties).to.include.keys(["pageRef", "blocks", "preview"]);
    const blockRef = RefSchema.parse(
      resolveRef(schema, "#/properties/blocks/items"),
    ).$ref;
    expect(refsOf(resolveRef(schema, blockRef) ?? {})).to.include(blockRef);
    const refs = refsOf(schema);
    for (const ref of refs) {
      expect(resolveRef(schema, ref), ref).to.be.an("object");
    }
  });
}

describe("[unit] mcp protocol", () => {
  beforeEach(() => {
    calls.project = 0;
    calls.echo = 0;
  });

  answersProtocolMessages();
  gatesToolsByAccess();
  narrowsAccessPerRequest();
  servesTheRealTools();
});
