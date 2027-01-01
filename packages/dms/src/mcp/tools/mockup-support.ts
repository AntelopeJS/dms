import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import {
  type LivePages,
  MAX_SUMMARY_LENGTH,
  mockupBuildReader,
  mockupBuiltPages,
  mockupLockRefusals,
  mockupWriteGroupSchema,
  type MockupName,
  parseMockupName,
  projectCompile,
  readSpecSource,
  RESERVED_MOCKUP_NAMES,
  specValueAt,
  type SpecWriteMeta,
  type SpecWriteResult,
  withBuiltPages,
  withExtensionBaselines,
  withSpecLock,
} from "../../mockup";
import { type JsonObject, JsonObjectSchema } from "../json";
import { jsonResult, type McpToolResult, textResult } from "../tool";

/** The `mockup` argument every mockup tool takes. */
export const mockupArgument = z
  .string()
  .describe(
    "The mockup's name: its directory under mockups/, a lowercase slug such as 'checkout'.",
  );

/**
 * The spec a write tool takes: the whole content of `spec.json`. `tools/list`
 * shows an object, because a recursive JSON schema has no JSON Schema form;
 * the transform then parses it as JSON.
 */
export const specArgument = z
  .record(z.string(), z.unknown())
  .describe(
    "The whole spec: { version: 1, title?, pages: [{ id, title, fixtures?, options?, tree }] }. pages may be empty.",
  )
  .transform((spec, context) => {
    const json = JsonObjectSchema.safeParse(spec);
    if (json.success) return json.data;
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "must hold JSON values only",
    });
    return z.NEVER;
  });

/** The optional `summary` argument of the write tools: the label of the version it makes. */
export const summaryArgument = z
  .string()
  .max(MAX_SUMMARY_LENGTH)
  .optional()
  .describe(
    "One short line saying what this write changes, shown in the mockup's version history. Optional: without it the history describes the change by itself.",
  );

/**
 * The optional `writeGroup` argument of the write tools: every write of one
 * reply carries the same group, so the reply makes one version. The model
 * picks it once per reply; a host that sets it, as the DMS assistant does,
 * gives its own. A value that is not a valid group is read as none, and the
 * write goes on, folding by time.
 */
export const writeGroupArgument = mockupWriteGroupSchema
  .optional()
  .catch(undefined)
  .describe(
    "Pass the same id on every write of one reply, the design writes included: pick it once at the start of the reply, such as reply-<time in ms>, and a new one for the next reply, so each reply makes one version of the mockup's history. Keep the value the host gave when it set one. 1 to 128 letters, digits, _ and -; any other value is ignored.",
  );

/**
 * A node's place in a spec: a page's top-level node, or a child under one, at
 * any depth, each index as RFC 6901 writes it, with no leading zero.
 */
const NODE_POINTER =
  /^\/pages\/(?:0|[1-9]\d*)\/tree\/(?:0|[1-9]\d*)(?:\/children\/(?:0|[1-9]\d*))*$/;

/** The `path` argument naming a node of the spec, which each tool describes. */
export const nodePathArgument = z
  .string()
  .regex(NODE_POINTER, "the JSON pointer of a node, such as /pages/0/tree/2");

/** `spec` with the node at `pointer`, a node pointer, replaced by `node`. */
export function replacedAt(
  spec: JsonObject,
  pointer: string,
  node: JsonObject,
): JsonObject {
  const next = structuredClone(spec);
  const cut = pointer.lastIndexOf("/");
  const siblings = specValueAt(next, pointer.slice(0, cut));
  if (Array.isArray(siblings)) siblings[Number(pointer.slice(cut + 1))] = node;
  return next;
}

/**
 * Runs `run` on the mockup named `raw`, or answers an error result when
 * `raw` is not a valid name, so no tool reaches a path outside `mockups/<name>/`.
 */
export function withMockup(
  raw: string,
  run: (name: MockupName) => Promise<McpToolResult>,
): Promise<McpToolResult> {
  const name = parseMockupName(raw);
  if (name) return run(name);
  return Promise.resolve(
    textResult(
      `"${raw}" is not a valid mockup name: use a lowercase slug (a-z, 0-9 and "-", at most 64 characters, ${RESERVED_MOCKUP_NAMES.map((reserved) => `"${reserved}"`).join(", ")} are reserved).`,
      true,
    ),
  );
}

/**
 * Answers `{ ok, done, errors, warnings }` for a write's outcome: `done` once
 * the spec was written with no warning left, each warning with its fix.
 */
export function reportWrite(written: SpecWriteResult): McpToolResult {
  const warnings = written.warnings.map(({ path, message, fix }) => ({
    path,
    message,
    fix,
  }));
  if (written.ok) {
    return jsonResult({
      ok: true,
      done: warnings.length === 0,
      errors: [],
      warnings,
    });
  }
  const errors = written.errors.map(({ path, message }) => ({
    path,
    message,
  }));
  return jsonResult({ ok: false, done: false, errors, warnings });
}

/**
 * The answer that refuses writing `next` over the `current` spec of `name`
 * while a viewer of the /studio page holds a block it changes or removes,
 * naming the holder at the block's path; undefined when nothing is held that
 * it touches. Call it inside the spec lock, with the file just read.
 */
export function refusedByLocks(
  name: MockupName,
  current: JsonObject | undefined,
  next: JsonValue,
): McpToolResult | undefined {
  const errors = current ? mockupLockRefusals(name, current, next) : [];
  return errors.length
    ? reportWrite({ ok: false, errors, warnings: [] })
    : undefined;
}

/**
 * Writes `mockups/<name>/spec.json` as the AI's, with the summary and the
 * write group of its version, answering `{ ok, errors }`. While the mockup
 * engine adds the built pages (`pages`), the pages the project has built that
 * `spec` neither copies nor extends are added to it first (see
 * {@link withBuiltPages}). A refused spec, or one that changes a block
 * another viewer holds, leaves the file as it was.
 */
export function saveSpec(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
  version: Pick<SpecWriteMeta, "summary" | "group">,
  pages: LivePages | undefined = mockupBuiltPages(),
): Promise<McpToolResult> {
  return withSpecLock(mockupsDir, name, async (write) => {
    const current = await readSpecSource(mockupsDir, name);
    const next = await withExtensionBaselines(
      pages
        ? await withBuiltPages(
            spec,
            name,
            pages,
            await projectCompile(mockupsDir),
          )
        : spec,
      mockupBuildReader(),
    );
    return (
      refusedByLocks(name, current?.spec, next) ??
      reportWrite(await write(next, { by: "ai", ...version }))
    );
  });
}
