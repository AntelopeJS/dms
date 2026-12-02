import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { HTTPResult } from "@antelopejs/interface-api";
import {
  compositionNameSchema,
  definitionJsonSchema,
} from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import {
  compositionsDirectory,
  readDefinition,
} from "../utils/named-compositions";
import { COMPOSITION_TYPE, compositionUseOf } from "./compositions";
import { type JsonObject, jsonObjectSchema } from "./model";
import { SKETCH_TYPE } from "./sketch";
import { linkedSketchOptions } from "./sketch-link";

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const JSON_INDENT = 2;
const EXISTS = "EEXIST";

const sectionSchema = z.strictObject({
  type: z.string().optional(),
  options: definitionJsonSchema.pipe(z.record(z.string(), z.json())).optional(),
  id: z.string().optional(),
  slot: z.string().optional(),
  colSpan: z.number().optional(),
});

/** A node of a spec, as far as a conversion reads it. */
export type SectionNode = z.infer<typeof sectionSchema>;

const convertBodySchema = z.strictObject({
  /** The name the reusable component takes, its file name in `design/components/`. */
  component: compositionNameSchema,
  /** The custom section, as the spec holds it. */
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
 * uses it; a sketch stays as drawn, linked to the component, which is
 * composed after it. Undefined for any other node.
 */
export function convertedSection(
  node: SectionNode,
  name: string,
): ConvertedSection | undefined {
  const tree = node.options?.tree;
  const ownTree =
    node.type === COMPOSITION_TYPE &&
    tree !== undefined &&
    !compositionUseOf(node.options);
  if (ownTree) {
    return {
      node: jsonObjectSchema.parse({ ...node, options: { uses: name } }),
      definition: { tree },
    };
  }
  if (node.type !== SKETCH_TYPE) return undefined;
  const options = linkedSketchOptions(node.options, name);
  return options && { node: jsonObjectSchema.parse({ ...node, options }) };
}

/** Writes `definition` as `file`, refusing a name another component has. */
async function createDefinition(
  file: string,
  definition: JsonObject,
): Promise<void> {
  await mkdir(join(file, ".."), { recursive: true });
  try {
    await writeFile(
      file,
      `${JSON.stringify(definition, null, JSON_INDENT)}\n`,
      { flag: "wx" },
    );
  } catch (error) {
    if (z.object({ code: z.literal(EXISTS) }).safeParse(error).success) {
      throw new HTTPResult(HTTP_CONFLICT, {
        message: "$dms.refusals.mockup.component_exists",
      });
    }
    throw error;
  }
}

/** What a conversion answers: the node to put in the custom section's place. */
export interface ConvertAnswer {
  node: JsonObject;
  /** The definition file written, when the conversion wrote one. */
  file?: string;
}

/**
 * Converts the custom section `body` names into the reusable component it
 * names, in the project at `projectRoot`: a Composition drawing its own tree
 * becomes the named composition `design/components/<name>.json`, created
 * only when no component has the name, and the answered node uses it; a
 * sketch is answered linked to the reusable component it becomes. It writes
 * nothing but that file: the caller puts the node in place, so the mockup's
 * history and the definition's stay apart.
 */
export async function convertSection(
  projectRoot: string,
  body: unknown,
): Promise<ConvertAnswer> {
  const parsed = convertBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new HTTPResult(HTTP_BAD_REQUEST, { message: parsed.error.message });
  }
  const { component, node } = parsed.data;
  const converted = convertedSection(node, component);
  if (!converted) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.mockup.not_custom_section",
    });
  }
  if (!converted.definition) return { node: converted.node };
  const read = readDefinition(converted.definition);
  if (!read.ok) {
    throw new HTTPResult(HTTP_BAD_REQUEST, { message: read.reason });
  }
  await createDefinition(
    join(compositionsDirectory(projectRoot), `${component}.json`),
    converted.definition,
  );
  return {
    node: converted.node,
    file: `design/components/${component}.json`,
  };
}
