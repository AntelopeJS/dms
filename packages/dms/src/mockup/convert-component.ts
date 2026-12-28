import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  compositionNameSchema,
  definitionJsonSchema,
} from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import {
  compositionsDirectory,
  readDefinition,
} from "../utils/named-compositions";
import { isInside } from "../utils";
import { blockTypeOf } from "./block-catalog";
import { COMPOSITION_TYPE, compositionUseOf } from "./compositions";
import { type JsonObject, jsonObjectSchema } from "./model";
import { SKETCH_TYPE } from "./sketch";
import { linkedSketchOptions } from "./sketch-link";

const JSON_INDENT = 2;
const EXISTS = "EEXIST";

const sectionSchema = z.strictObject({
  type: z.string().optional(),
  componentName: z.string().optional(),
  options: definitionJsonSchema.pipe(z.record(z.string(), z.json())).optional(),
  children: z.array(jsonObjectSchema).optional(),
  id: z.string().optional(),
  slot: z.string().optional(),
  colSpan: z.number().optional(),
});

/** A node of a spec, as far as a conversion reads it. */
export type SectionNode = z.infer<typeof sectionSchema>;

const convertBodySchema = z.strictObject({
  component: compositionNameSchema,
  node: sectionSchema,
});

/** What a custom section becomes: its node now, and the definition to write, when there is one. */
export interface ConvertedSection {
  node: JsonObject;
  definition?: JsonObject;
}

/**
 * The custom section `node` converted into the reusable component `name`:
 * a Composition drawing its own tree gives the tree to the definition and
 * uses it, its other options kept; a sketch stays as drawn, linked to the
 * component, which is composed after it. Undefined for any other node.
 */
export function convertedSection(
  node: SectionNode,
  name: string,
): ConvertedSection | undefined {
  const { tree, ...kept } = node.options ?? {};
  const ownTree =
    blockTypeOf(node) === COMPOSITION_TYPE &&
    tree !== undefined &&
    !compositionUseOf(node.options);
  if (ownTree) {
    return {
      node: jsonObjectSchema.parse({
        ...node,
        options: { ...kept, uses: name },
      }),
      definition: { tree },
    };
  }
  if (node.type !== SKETCH_TYPE) return undefined;
  const options = linkedSketchOptions(node.options, name);
  return options && { node: jsonObjectSchema.parse({ ...node, options }) };
}

/** Why a conversion wrote nothing. */
export type ConvertRefusal =
  | { refused: "invalid"; reason: string }
  | { refused: "not_custom_section" }
  | { refused: "component_exists" }
  | { refused: "components_link_out" };

/** What a conversion answers: the node to put in the custom section's place. */
export interface ConvertAnswer {
  node: JsonObject;
  /** The definition file written, from the project root, when the conversion wrote one. */
  file?: string;
}

/** A conversion's outcome: the node to put in place, or why nothing was written. */
export type ConvertOutcome =
  | ({ ok: true } & ConvertAnswer)
  | ({ ok: false } & ConvertRefusal);

async function createDefinition(
  projectRoot: string,
  name: string,
  definition: JsonObject,
): Promise<ConvertRefusal | undefined> {
  const directory = compositionsDirectory(projectRoot);
  await mkdir(directory, { recursive: true });
  const [design, resolved] = await Promise.all([
    realpath(join(projectRoot, "design")),
    realpath(directory),
  ]);
  if (!isInside(design, resolved)) return { refused: "components_link_out" };
  try {
    await writeFile(
      join(resolved, `${name}.json`),
      `${JSON.stringify(definition, null, JSON_INDENT)}\n`,
      { flag: "wx" },
    );
    return undefined;
  } catch (error) {
    if (z.object({ code: z.literal(EXISTS) }).safeParse(error).success) {
      return { refused: "component_exists" };
    }
    throw error;
  }
}

/**
 * Converts the custom section `body` names into the reusable component it
 * names, in the project at `projectRoot`: a Composition drawing its own tree
 * becomes the named composition `design/components/<name>.json`, created
 * only when no component has the name and `design/components` stays inside
 * `design/`, and the answered node uses it; a sketch is answered linked to
 * the reusable component it becomes. It writes nothing but that file: the
 * caller puts the node in place, so the mockup's history and the
 * definition's stay apart.
 */
export async function convertSection(
  projectRoot: string,
  body: unknown,
): Promise<ConvertOutcome> {
  const parsed = convertBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      refused: "invalid",
      reason: z.prettifyError(parsed.error),
    };
  }
  const { component, node } = parsed.data;
  const converted = convertedSection(node, component);
  if (!converted) return { ok: false, refused: "not_custom_section" };
  if (!converted.definition) return { ok: true, node: converted.node };
  const read = readDefinition(converted.definition);
  if (!read.ok) return { ok: false, refused: "invalid", reason: read.reason };
  const refusal = await createDefinition(
    projectRoot,
    component,
    converted.definition,
  );
  if (refusal) return { ok: false, ...refusal };
  return {
    ok: true,
    node: converted.node,
    file: `design/components/${component}.json`,
  };
}
