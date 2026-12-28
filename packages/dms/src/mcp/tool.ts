import { isDeepStrictEqual } from "node:util";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import type { McpClient } from "./bridge";
import type { McpChannel } from "./channel";
import { containsHiddenValue, HIDDEN_VALUE_REFUSAL } from "./hidden-values";
import { JsonObjectSchema } from "./json";
import type { McpMember } from "./member";

/**
 * What a tool changes. `read` changes nothing in the project; `builder`
 * rewrites the project's pages, resources and queries through the builder
 * engine, which typechecks each edit before it writes; `project` changes the
 * project past its sources: its configuration, `.env`, installed modules, or
 * its records, written as the pages' own forms write them;
 * `data` reads or changes the project's data as the member who calls it, and
 * is served to member tokens only.
 */
export type McpToolEffect = "read" | "builder" | "project" | "data";

/** Who a content block is for, as MCP's annotation names them. */
export type McpRole = "user" | "assistant";

/**
 * One text block of a tool's answer. A block annotated `audience: ["user"]` is
 * for the user: a client that shows it to them keeps it from its model.
 */
export interface McpTextContent {
  type: "text";
  text: string;
  annotations?: { audience: McpRole[] };
}

/** One image block of a tool's answer: a base64 PNG, as MCP's image content carries it. */
export interface McpImageContent {
  type: "image";
  data: string;
  mimeType: "image/png";
}

/**
 * A tool's answer, as MCP's `tools/call` returns it. `images` are the image
 * blocks that follow every text block in the answer; they stay apart from
 * `content` so code that reads an answer's text never meets a block without one.
 */
export interface McpToolResult {
  content: McpTextContent[];
  images?: McpImageContent[];
  isError?: boolean;
}

/** The JSON Schema of a tool's arguments, as `tools/list` hands it out. */
export type McpInputSchema = { [key: string]: JsonValue };

/** One tool the DMS MCP server serves, with its arguments parsed inside `call`. */
export interface McpTool {
  /** The snake_case name the agent calls, without the client's `mcp__dms__` prefix. */
  name: string;
  /** What MCP clients display. */
  title: string;
  description: string;
  effect: McpToolEffect;
  /**
   * Whether an agent client loads this tool's definition upfront rather than
   * behind its tool search, as `_meta["anthropic/alwaysLoad"]` in `tools/list`.
   */
  alwaysLoad?: boolean;
  /**
   * Whether the tool reads or writes a design (a mockup, a page's blocks, the
   * design system, the layer of a custom component): the protocol
   * then adds the project's design context to a successful answer, when the
   * session has not been given that version of it yet.
   */
  designContext?: boolean;
  /**
   * The argument that names the mockup the tool works on, whose design system
   * the design context then reads: `mockup` unless named.
   */
  mockupArgument?: string;
  /**
   * Whether a `data` tool only reads: a `read` member token reaches only
   * these. Left out, the tool counts as one that writes.
   */
  readOnly?: boolean;
  inputSchema: McpInputSchema;
  /**
   * Whether the member may list and call the tool right now, checked on every
   * request. Left out, the tool's effect and the token's scope alone decide.
   */
  available?: (member: McpMember) => Promise<boolean>;
  /**
   * Parses the arguments against the tool's schema, then runs it.
   *
   * @param sessionId The MCP session that made the call, as its bridge names
   * it; `undefined` when the caller named none.
   * @param client The client the bridge was started for, such as the
   * dashboard chat; `undefined` for a coding agent's own session.
   * @param member The member a member token acts as; `undefined` for the
   * local process token.
   * @param channel The way back to the client while the call runs, when the
   * transport has one.
   */
  call(
    args: JsonValue,
    sessionId?: string,
    client?: McpClient,
    member?: McpMember,
    channel?: McpChannel,
  ): Promise<McpToolResult>;
}

/** The zod schema of each argument of a tool, keyed by argument name. */
export type McpInputFields = { [argument: string]: z.ZodTypeAny };

/** What a module writes to declare a tool: the arguments typed from `input`. */
export interface McpToolSpec<Fields extends McpInputFields> {
  name: string;
  title: string;
  description: string;
  effect: McpToolEffect;
  /**
   * Whether an agent client loads this tool's definition upfront rather than
   * behind its tool search, as `_meta["anthropic/alwaysLoad"]` in `tools/list`.
   */
  alwaysLoad?: boolean;
  /** See {@link McpTool.designContext}. */
  designContext?: boolean;
  /** See {@link McpTool.mockupArgument}. */
  mockupArgument?: keyof Fields & string;
  /** Whether a `data` tool only reads; see {@link McpTool.readOnly}. */
  readOnly?: boolean;
  /** See {@link McpTool.available}. */
  available?: (member: McpMember) => Promise<boolean>;
  input: z.ZodObject<Fields>;
  run(
    args: z.infer<z.ZodObject<Fields>>,
    sessionId: string | undefined,
    client: McpClient | undefined,
    member: McpMember | undefined,
    channel?: McpChannel,
  ): Promise<McpToolResult>;
}

/** A text answer; `isError` marks a failure the agent should read and act on. */
export function textResult(text: string, isError = false): McpToolResult {
  return isError
    ? { content: [{ type: "text", text }], isError }
    : { content: [{ type: "text", text }] };
}

/** Reads why a tool's run threw from what it threw: an `Error`'s message, or the value as a string. */
export const ThrownReasonSchema = z.union([
  z.instanceof(Error).transform((error) => error.message),
  z.unknown().transform(String),
]);

/** Reads why a browser run threw: the first line alone, since Playwright quotes the page's markup, which can hold the values of rows, on the next ones. */
export const BrowserFailureSchema = ThrownReasonSchema.transform((reason) =>
  reason.replace(/\n[\s\S]*/, ""),
);

/** The answer of a tool whose run threw, with the reason `ThrownReasonSchema` read. */
export function thrownResult(toolName: string, reason: string): McpToolResult {
  return textResult(`${toolName} failed: ${reason}`, true);
}

/** A JSON answer, serialized as one text block. */
export function jsonResult(value: JsonValue, isError = false): McpToolResult {
  return textResult(JSON.stringify(value), isError);
}

function issuesText(error: z.ZodError): string {
  return error.issues
    .map(
      (issue) => `${issue.path.join(".") || "(arguments)"}: ${issue.message}`,
    )
    .join("\n");
}

/**
 * The JSON Schema of a tool's arguments: what each accepts as input, in
 * draft-07, with an object that strips unknown keys refusing them, no
 * `propertyNames` on a record whose keys are any string, which says nothing
 * a JSON key does not, and no `pattern` on a `date-time`, which its format
 * already describes.
 */
function inputSchemaOf<Fields extends McpInputFields>(
  input: z.ZodObject<Fields>,
): McpInputSchema {
  const { $schema: _schema, ...schema } = JsonObjectSchema.parse(
    z.toJSONSchema(input, {
      target: "draft-07",
      io: "input",
      override: ({ zodSchema, jsonSchema }) => {
        const def = zodSchema._zod.def;
        if (def.type === "object" && def.catchall === undefined) {
          jsonSchema.additionalProperties = false;
        } else if (
          def.type === "record" &&
          isDeepStrictEqual(jsonSchema.propertyNames, { type: "string" })
        ) {
          delete jsonSchema.propertyNames;
        } else if (jsonSchema.format === "date-time") {
          delete jsonSchema.pattern;
        }
      },
    }),
  );
  return schema;
}

/**
 * Declares one MCP tool. The JSON Schema `tools/list` hands out is derived
 * from `input`, and `call` refuses arguments `input` rejects or does not name,
 * so the schema an agent reads and the one the handler trusts cannot drift
 * apart. A tool that
 * changes the project also refuses arguments that send a `$hidden` value back,
 * so a value the AI was never shown is not written over the one the code holds.
 */
export function defineTool<Fields extends McpInputFields>(
  spec: McpToolSpec<Fields>,
): McpTool {
  const input = spec.input.strict();
  const tool: McpTool = {
    name: spec.name,
    title: spec.title,
    description: spec.description,
    effect: spec.effect,
    alwaysLoad: spec.alwaysLoad === true,
    designContext: spec.designContext === true,
    mockupArgument: spec.mockupArgument ?? "mockup",
    readOnly: spec.readOnly === true,
    inputSchema: inputSchemaOf(spec.input),
    async call(args, sessionId, client, member, channel) {
      const parsed = input.safeParse(args ?? {});
      if (!parsed.success) return textResult(issuesText(parsed.error), true);
      if (
        spec.effect !== "read" &&
        spec.readOnly !== true &&
        containsHiddenValue.parse(parsed.data)
      ) {
        return textResult(HIDDEN_VALUE_REFUSAL, true);
      }
      return spec.run(parsed.data, sessionId, client, member, channel);
    },
  };
  if (spec.available !== undefined) tool.available = spec.available;
  return tool;
}
