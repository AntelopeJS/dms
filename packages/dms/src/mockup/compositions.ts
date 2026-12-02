import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type CompositionDefinition,
  compositionDefinitionSchema,
  compositionNameSchema,
  compositionPropsSchema,
  compositionTreeSchema,
  expandComposition,
  undeclaredProps,
  undeclaredReferences,
} from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import { MISSING_FILE, parseFsError } from "./files";
import {
  isJsonObject,
  type Json,
  type JsonObject,
  jsonSchema,
  type MockupIssue,
} from "./model";

/** The block type a composition is written as. */
export const COMPOSITION_TYPE = "Composition";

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

function described(issue: z.core.$ZodIssue): string {
  const at = issue.path.join(".");
  return at ? `${at}: ${issue.message}` : issue.message;
}

/**
 * `json` read as a definition: its shape, the props its tree refers to, and
 * the tree it draws with every prop at its default, which must keep to the
 * atoms' contract.
 */
export function readDefinition(json: Json): DefinitionRead {
  const parsed = compositionDefinitionSchema.safeParse(json);
  if (!parsed.success || !isJsonObject(json)) {
    const [issue] = parsed.error?.issues ?? [];
    return {
      ok: false,
      reason: issue ? described(issue) : "is not a JSON object",
    };
  }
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
      reason: `tree.${drawn.error.issues.map(described).join("; tree.")}`,
    };
  }
  return { ok: true, definition, json };
}

function readText(text: string): DefinitionRead {
  try {
    return readDefinition(jsonSchema.parse(JSON.parse(text)));
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/** The named composition `name` of the project, or undefined when `name` is no composition name or the project has no such file. */
export async function readDefinitionFile(
  projectRoot: string,
  name: string,
): Promise<DefinitionRead | undefined> {
  if (!compositionNameSchema.safeParse(name).success) return undefined;
  try {
    return readText(
      await readFile(
        join(compositionsDirectory(projectRoot), `${name}.json`),
        "utf8",
      ),
    );
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return undefined;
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
    if (parseFsError(error).code === MISSING_FILE) return new Map();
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

/** What a Composition block that uses a named composition gives: its name and its props. */
export interface CompositionUse {
  uses: string;
  props?: z.infer<typeof compositionPropsSchema>;
}

const useSchema = z.object({
  uses: compositionNameSchema,
  props: compositionPropsSchema.optional(),
});

/** The named composition the options of a Composition block use, or undefined when they hold a tree. */
export function compositionUseOf(
  options: JsonObject | undefined,
): CompositionUse | undefined {
  return useSchema.safeParse(options).data;
}

/** How a Composition that uses a named composition is drawn, and what is wrong with it. */
export interface DrawnUse {
  options: JsonObject;
  issues: MockupIssue[];
}

/**
 * The options a Composition that uses a named composition is drawn with:
 * the tree its definition draws with the instance's props, or the name alone
 * when it cannot be drawn, and the issues found, each at a pointer under
 * `pointer`, the options' own.
 */
export function drawnUse(
  { uses, props }: CompositionUse,
  pointer: string,
  definitions: CompositionDefinitions,
): DrawnUse {
  const file = `design/components/${uses}.json`;
  const read = definitions.get(uses);
  if (!read?.ok) {
    return {
      options: { uses },
      issues: [
        {
          path: `${pointer}/uses`,
          message: read
            ? `${file} is no named composition: ${read.reason}`
            : `no named composition "${uses}": ${file} is missing`,
        },
      ],
    };
  }
  const declared = Object.keys(read.definition.props ?? {});
  const known = declared.length
    ? `its props are ${declared.join(", ")}`
    : "it takes no prop";
  const issues: MockupIssue[] = undeclaredProps(read.definition, props).map(
    (prop) => ({
      path: `${pointer}/props/${prop}`,
      message: `"${uses}" takes no prop "${prop}": ${known}`,
    }),
  );
  const tree = expandComposition(read.definition, props);
  const drawn = compositionTreeSchema.safeParse(tree);
  issues.push(
    ...(drawn.error?.issues ?? []).map((issue) => ({
      path: `${pointer}/props`,
      message: `"${uses}" draws tree.${described(issue)} with these props`,
    })),
  );
  return { options: { tree }, issues };
}
