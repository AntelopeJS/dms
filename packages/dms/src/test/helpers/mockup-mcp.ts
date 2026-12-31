import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import { recordProjectPath, resolveProjectPath } from "../../config";
import type { McpTool } from "../../mcp/tool";
import { MCP_TOOLS } from "../../mcp/tools";
import {
  defaultMockupsDir,
  forgetHistory,
  listVersions,
  MISSING_FILE,
  mockupNameSchema,
  parseFsError,
  withSpecLock,
} from "../../mockup";

const NAME_BYTES = 4;

/** The mockup every test works on: unique to this process, so no real mockup is touched. */
export const NAME = `mcp-test-${randomBytes(NAME_BYTES).toString("hex")}`;

/** A `sketch` node: valid with no block registered. */
export function sketch(html: string): JsonValue {
  return { type: "sketch", options: { html, height: 120 } };
}

/** A one-page spec with `tree` on its page `home`. */
export function spec(...tree: JsonValue[]): JsonValue {
  return {
    version: 1,
    pages: [{ id: "home", title: "Home", description: "The home page.", tree }],
  };
}

const issuesSchema = z.array(
  z.object({ path: z.string(), message: z.string() }),
);

/** What `mockup_write_spec` and `mockup_patch_spec` answer. */
export const writeAnswerSchema = z.object({
  ok: z.boolean(),
  done: z.boolean(),
  errors: issuesSchema,
  warnings: z.array(
    z.object({ path: z.string(), message: z.string(), fix: z.string() }),
  ),
});

/** The tool the MCP server serves under `name`. */
export function mockupTool(name: string): McpTool {
  const tool = MCP_TOOLS.find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`MCP_TOOLS serves no tool named ${name}`);
  return tool;
}

const callSchema = z.object({
  content: z.array(z.object({ text: z.string() })).min(1),
  isError: z.boolean().optional(),
});

/** Calls `tool` and reads its first text block. */
export async function run(
  tool: McpTool,
  args: JsonValue,
): Promise<{ text: string; isError: boolean }> {
  const { content, isError } = callSchema.parse(await tool.call(args));
  return { text: content[0].text, isError: isError === true };
}

/** Calls `tool`, expects a non-error answer, and parses its JSON text. */
export async function answer<Answer>(
  tool: McpTool,
  args: JsonValue,
  schema: z.ZodType<Answer, unknown>,
): Promise<Answer> {
  const { text, isError } = await run(tool, args);
  expect(isError, text).to.equal(false);
  return schema.parse(JSON.parse(text));
}

/** The names in `directory`, or none when it does not exist. */
export async function listing(directory: string): Promise<string[]> {
  try {
    return await readdir(directory);
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return [];
    throw error;
  }
}

/** Where the tools read and write, and the mockup the tests own there. */
export interface Workspace {
  /** The project folder, where `mockups/` lives. */
  root(): string;
  /** `mockups/` in the project folder. */
  mockups(): string;
  /** The text of `mockups/<NAME>/spec.json`. */
  specBytes(): Promise<string>;
  /** The names in `mockups/<NAME>/`, sorted. */
  files(): Promise<string[]>;
  /** The versions of `mockups/<NAME>`, newest first. */
  versions(): ReturnType<typeof listVersions>;
}

/**
 * Removes the mockup the tests own and its history in its spec lock, as a
 * deletion does, so a version the mockup store is still recording lands
 * before the removal and never inside it.
 */
async function clear(): Promise<void> {
  const name = mockupNameSchema.parse(NAME);
  await withSpecLock(defaultMockupsDir(), name, async () => {
    await rm(join(defaultMockupsDir(), NAME), { recursive: true, force: true });
    forgetHistory(defaultMockupsDir(), name);
  });
}

/**
 * The tools resolve `mockups/` in the project folder. The suite gets a folder of
 * its own for that, so shards that run at the same time share none, and works on
 * the mockup named `NAME` there. Each test starts and ends without it.
 */
export function useWorkspace(): Workspace {
  let previous: string;
  let folder: string;
  before(async () => {
    previous = resolveProjectPath();
    folder = await mkdtemp(join(tmpdir(), "dms-workspace-"));
    recordProjectPath(folder);
  });
  after(async () => {
    recordProjectPath(previous);
    await rm(folder, { recursive: true, force: true });
  });
  beforeEach(clear);
  afterEach(clear);
  return {
    root: resolveProjectPath,
    mockups: defaultMockupsDir,
    specBytes: () =>
      readFile(join(defaultMockupsDir(), NAME, "spec.json"), "utf8"),
    files: async () => (await readdir(join(defaultMockupsDir(), NAME))).sort(),
    versions: () =>
      listVersions(defaultMockupsDir(), mockupNameSchema.parse(NAME)),
  };
}
