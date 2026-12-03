import { readdir, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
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

type Json = z.core.util.JSONType;

/** A JSON object, as a definition file holds one. */
export type JsonObject = Record<string, Json>;

const MISSING_FILE = "ENOENT";
const fsError = z.object({ code: z.string().optional() }).catch({});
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
      reason: `its tree refers to props it does not declare: ${unknown.join(", ")}`,
    };
  }
  const drawn = compositionTreeSchema.safeParse(expandComposition(definition));
  if (!drawn.success) {
    return {
      ok: false,
      reason: `tree.${drawn.error.issues.map(issueText).join("; tree.")}`,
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

/** Whether `path` is `directory` or lies under it, both already resolved. */
export function isInside(directory: string, path: string): boolean {
  const to = relative(directory, path);
  return to !== ".." && !to.startsWith(`..${sep}`) && !isAbsolute(to);
}

/**
 * The named composition `name` of the project, or undefined when `name` is no
 * composition name or the project has no such file. A file that leads out of
 * `design/` through a link is refused.
 */
export async function readDefinitionFile(
  projectRoot: string,
  name: string,
): Promise<DefinitionRead | undefined> {
  if (!compositionNameSchema.safeParse(name).success) return undefined;
  try {
    const [design, file] = await Promise.all([
      realpath(join(projectRoot, "design")),
      realpath(join(compositionsDirectory(projectRoot), `${name}.json`)),
    ]);
    if (!isInside(design, file))
      return {
        ok: false,
        reason: "leads out of the design directory through a link",
      };
    return readText(await readFile(file, "utf8"));
  } catch (error) {
    if (fsError.parse(error).code === MISSING_FILE) return undefined;
    throw error;
  }
}

/** The named compositions of the project: each `design/components/<name>.json` whose name is one. */
export async function readDefinitions(
  projectRoot: string,
): Promise<Map<string, DefinitionRead>> {
  let files: string[];
  try {
    files = await readdir(compositionsDirectory(projectRoot));
  } catch (error) {
    if (fsError.parse(error).code === MISSING_FILE) return new Map();
    throw error;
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
