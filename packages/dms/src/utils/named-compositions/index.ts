import { readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  type CompositionChild,
  type CompositionDefinition,
  type CompositionNode,
  compositionDefinitionSchema,
  compositionNameSchema,
  compositionTreeSchema,
  definitionJsonSchema,
  expandComposition,
  undeclaredReferences,
} from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import { readRegularFile } from "../regular-file";

type Json = z.core.util.JSONType;

/** A JSON object, as a definition file holds one. */
export type JsonObject = Record<string, Json>;

/** The largest definition file read: a composition holds at most 500 atoms. */
const MAX_DEFINITION_BYTES = 1024 * 1024;
const SHOWN_PROBLEMS = 3;
const jsonObject = z.record(z.string(), z.json());

const DEFINITION_FILE = /^(.+)\.json$/;

/** The named composition the file `file` of `design/components/` holds, or undefined when it holds none. */
export function definitionNameOf(file: string): string | undefined {
  const name = DEFINITION_FILE.exec(file)?.[1];
  return name && compositionNameSchema.safeParse(name).success
    ? name
    : undefined;
}

/** Where a project keeps its named compositions: `design/components/` at its root. */
export function compositionsDirectory(projectRoot: string): string {
  return join(projectRoot, "design", "components");
}

/** A definition as read: the definition and its JSON, or why it does not read as one. */
export type DefinitionRead =
  | { ok: true; definition: CompositionDefinition; json: JsonObject }
  | { ok: false; reason: string };

/** The named compositions a spec is compiled against, by name. */
export type CompositionDefinitions = ReadonlyMap<string, DefinitionRead>;

/** No named composition: a spec that uses one reads it as missing. */
export const NO_DEFINITIONS: CompositionDefinitions = new Map();

/** What a zod issue says, prefixed with the path it is at. */
export function issueText(issue: z.core.$ZodIssue): string {
  const at = issue.path.join(".");
  return at ? `${at}: ${issue.message}` : issue.message;
}

/** The first problems of a list, then how many more there are, so a reason stays short however broken a definition is. */
export function problemsText(problems: readonly string[]): string {
  const rest = problems.length - SHOWN_PROBLEMS;
  const shown = problems.slice(0, SHOWN_PROBLEMS).join("; ");
  return rest > 0 ? `${shown}; and ${rest} more problems` : shown;
}

function refusal(error: z.ZodError): DefinitionRead {
  const [issue] = error.issues;
  return {
    ok: false,
    reason: issue ? issueText(issue) : "is not a JSON object",
  };
}

/**
 * `json` read as a definition: its shape, the props its tree refers to, and
 * the tree it draws with every prop at its default, which must keep to the
 * atoms' contract.
 */
export function readDefinition(json: Json): DefinitionRead {
  const parsed = compositionDefinitionSchema.safeParse(json);
  if (!parsed.success) return refusal(parsed.error);
  const object = jsonObject.safeParse(json);
  if (!object.success) return refusal(object.error);
  const definition = parsed.data;
  const unknown = undeclaredReferences(definition);
  if (unknown.length > 0) {
    return {
      ok: false,
      reason: `its tree refers to props it does not declare: ${problemsText(unknown)}`,
    };
  }
  const drawn = compositionTreeSchema.safeParse(expandComposition(definition));
  if (!drawn.success) {
    return {
      ok: false,
      reason: problemsText(
        drawn.error.issues.map((issue) => `tree.${issueText(issue)}`),
      ),
    };
  }
  return { ok: true, definition, json: object.data };
}

function readText(text: string): DefinitionRead {
  try {
    const json = definitionJsonSchema.safeParse(JSON.parse(text));
    return json.success ? readDefinition(json.data) : refusal(json.error);
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * The named composition `name` of the project, or undefined when `name` is no
 * composition name or the project has no such file. A file that is no regular
 * file under `design/` once links resolve, is larger than a definition can
 * be, or that the file system refuses is a definition that does not read,
 * with why: it never fails the caller.
 */
export async function readDefinitionFile(
  projectRoot: string,
  name: string,
): Promise<DefinitionRead | undefined> {
  if (!compositionNameSchema.safeParse(name).success) return undefined;
  const read = await readRegularFile(
    join(compositionsDirectory(projectRoot), `${name}.json`),
    [join(projectRoot, "design")],
    MAX_DEFINITION_BYTES,
  );
  if (read.kind === "missing") return undefined;
  if (read.kind === "refused") return { ok: false, reason: read.reason };
  return readText(read.text);
}

/**
 * The named compositions of the project: each `design/components/<name>.json`
 * whose name is one, read on its own. None when `design/components` is no
 * folder the file system lists.
 */
export async function readDefinitions(
  projectRoot: string,
): Promise<Map<string, DefinitionRead>> {
  let files: string[];
  try {
    files = await readdir(compositionsDirectory(projectRoot));
  } catch {
    return new Map();
  }
  const names = files.flatMap((file) => definitionNameOf(file) ?? []);
  const reads = await Promise.all(
    names.map(async (name) => {
      const read = await readDefinitionFile(projectRoot, name);
      return read ? [[name, read] as const] : [];
    }),
  );
  return new Map(reads.flat());
}

const text = z.string();

function isNode(child: CompositionChild): child is CompositionNode {
  return !text.safeParse(child).success;
}

/**
 * The registry atoms `definition` draws with every prop at its default, each
 * once, in the order the tree first draws them.
 */
export function atomsOf(definition: CompositionDefinition): string[] {
  const drawn = compositionTreeSchema.safeParse(expandComposition(definition));
  const found = new Set<string>();
  const visit = (child: CompositionChild): void => {
    if (!isNode(child)) return;
    found.add(child.component);
    for (const next of [
      ...(child.children ?? []),
      ...Object.values(child.slots ?? {}).flat(),
    ]) {
      visit(next);
    }
  };
  if (drawn.success) visit(drawn.data);
  return [...found];
}
