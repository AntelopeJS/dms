import {
  COMPOSITION_ATOMS,
  compositionNameSchema,
  MAX_COMPOSITION_NODES,
  MAX_COMPOSITION_TEXT,
} from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import { builtBySchema } from "./built-by";
import { type JsonObject, jsonObjectSchema } from "./model";

const COMPOSITION_REF = { $ref: "#/$defs/composition" };

const CHILDREN: JsonObject = {
  type: "array",
  items: {
    oneOf: [
      { type: "string", maxLength: MAX_COMPOSITION_TEXT },
      COMPOSITION_REF,
    ],
  },
};

/** Converts `schema` to Draft 2020-12 JSON Schema without the `$schema` header. */
export function zodJsonSchema(schema: z.ZodType): JsonObject {
  const { $schema: _draft, ...json } = jsonObjectSchema.parse(
    z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" }),
  );
  return json;
}

function atomNode(
  name: string,
  {
    props,
    slots,
  }: { props: Record<string, z.ZodType>; slots: readonly string[] },
): JsonObject {
  const named = slots.filter((slot) => slot !== "default");
  return {
    type: "object",
    required: ["component"],
    additionalProperties: false,
    properties: {
      component: { const: name },
      props: zodJsonSchema(z.strictObject(props).partial()),
      ...(slots.includes("default") && { children: CHILDREN }),
      ...(named.length > 0 && {
        slots: {
          type: "object",
          additionalProperties: false,
          properties: Object.fromEntries(named.map((slot) => [slot, CHILDREN])),
        },
      }),
    },
  };
}

/** One node of a composition: an atom with its props and its slots' children. */
export const COMPOSITION_NODE: JsonObject = {
  oneOf: Object.entries(COMPOSITION_ATOMS).map(([name, contract]) =>
    atomNode(name, contract),
  ),
};

/** The custom component that builds the Composition on the real page, as JSON Schema. */
const BUILT_BY_OPTION_SCHEMA: JsonObject = {
  ...zodJsonSchema(builtBySchema),
  description:
    "The custom component that builds this Composition on the real page, where it reads the data a composition cannot: the name its frontend layer registers it under. page_verify pairs the page block drawing it with this one.",
};

const TREE_OPTIONS: JsonObject = {
  type: "object",
  required: ["tree"],
  additionalProperties: false,
  properties: {
    builtBy: BUILT_BY_OPTION_SCHEMA,
    tree: {
      ...COMPOSITION_REF,
      description: `The atom the composition draws, with its children: at most ${MAX_COMPOSITION_NODES} atoms. A node out of its atom's contract is drawn as an issue in its place.`,
    },
  },
};

/** A named composition's name, as JSON Schema. */
export const COMPOSITION_NAME: JsonObject = zodJsonSchema(
  compositionNameSchema,
);

const USE_OPTIONS: JsonObject = {
  type: "object",
  required: ["uses"],
  additionalProperties: false,
  properties: {
    uses: {
      ...COMPOSITION_NAME,
      description:
        "The named composition it draws: design/components/<uses>.json. Every instance follows an edit of it.",
    },
    props: {
      type: "object",
      description:
        "The values this instance gives the props the named composition declares.",
    },
    builtBy: BUILT_BY_OPTION_SCHEMA,
  },
};

/** The options a spec writes for a Composition block: a tree, or a named composition it uses. */
export const COMPOSITION_OPTIONS: JsonObject = {
  oneOf: [TREE_OPTIONS, USE_OPTIONS],
};
