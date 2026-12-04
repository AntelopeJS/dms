import {
  COMPOSITION_ATOMS,
  MAX_COMPOSITION_NODES,
  MAX_COMPOSITION_TEXT,
} from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import { type JsonObject, jsonObjectSchema } from "./model";

/** The block type a composition is written as. */
export const COMPOSITION_TYPE = "Composition";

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

function propsSchema(props: Record<string, z.ZodType>): JsonObject {
  const { $schema: _draft, ...schema } = jsonObjectSchema.parse(
    z.toJSONSchema(z.strictObject(props).partial(), {
      target: "draft-2020-12",
    }),
  );
  return schema;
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
      props: propsSchema(props),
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

/** The options a spec writes for a Composition block. */
export const COMPOSITION_OPTIONS: JsonObject = {
  type: "object",
  required: ["tree"],
  additionalProperties: false,
  properties: {
    tree: {
      ...COMPOSITION_REF,
      description: `The atom the composition draws, with its children: at most ${MAX_COMPOSITION_NODES} atoms. A node out of its atom's contract is drawn as an issue in its place.`,
    },
  },
};
