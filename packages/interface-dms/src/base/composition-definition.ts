/**
 * Named compositions: a composition written once, in
 * `design/components/<name>.json`, and drawn wherever a Composition `uses`
 * it. A definition declares the props its instances may give, and writes
 * `"$props.<prop>"` as a whole string where a prop's value goes. An instance
 * carries the name and its props alone, so every instance follows an edit of
 * the definition.
 *
 * The tree a definition expands to is checked against the atoms' contract
 * like any composition: a prop's value never passes what the contract
 * refuses.
 *
 * @packageDocumentation
 */
import { z } from "zod";
import {
  MAX_COMPOSITION_DEPTH,
  MAX_COMPOSITION_TEXT,
} from "./composition-atoms";

type Json = z.core.util.JSONType;

/** How long a named composition's name is at most. */
export const MAX_COMPOSITION_NAME = 64;

/**
 * The name of a named composition, which is its file name in
 * `design/components/`: lowercase letters and digits, words joined by `-`.
 */
export const compositionNameSchema = z
  .string()
  .max(MAX_COMPOSITION_NAME)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'lowercase words joined by "-", such as "loyalty-banner"',
  );

const propNameSchema = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/, 'a prop name such as "title"');

/** What a definition writes, as a whole string, where the value of a prop goes. */
export const COMPOSITION_PROP_REFERENCE = "$props.";

/**
 * How deep a definition's JSON nests at most: three levels for each atom of
 * a composition at its deepest (a node, its slots, one slot's list), and a few
 * for the definition itself and a prop's value.
 */
export const MAX_DEFINITION_JSON_DEPTH = 3 * MAX_COMPOSITION_DEPTH + 8;

const container = z.union([
  z.array(z.unknown()),
  z.record(z.string(), z.unknown()),
]);

function containersUnder(value: unknown): unknown[] {
  const read = container.safeParse(value);
  if (!read.success) return [];
  return Object.values(read.data).filter(
    (entry) => container.safeParse(entry).success,
  );
}

/**
 * Any JSON value whose objects and arrays nest at most `levels` deep, its
 * depth read level by level before the value is, so that no depth overflows
 * the stack.
 */
function boundedJson(levels: number, message: string) {
  return z.preprocess((value: Json, context) => {
    let level: unknown[] = [value];
    for (let depth = 1; level.length > 0; depth += 1) {
      if (depth > levels) {
        context.addIssue({ code: "custom", message });
        return value;
      }
      level = level.flatMap(containersUnder);
    }
    return value;
  }, z.json());
}

/**
 * Any JSON value that nests at most {@link MAX_DEFINITION_JSON_DEPTH} levels,
 * as a definition file must.
 */
export const definitionJsonSchema = boundedJson(
  MAX_DEFINITION_JSON_DEPTH,
  `a named composition nests its JSON ${MAX_DEFINITION_JSON_DEPTH} levels deep at most: flatten it`,
);

/**
 * The values an instance gives the props of the composition it uses, each
 * nested at most {@link MAX_COMPOSITION_DEPTH} levels deep, as an atom's
 * prop is.
 */
export const compositionPropsSchema = z.record(
  z.string(),
  boundedJson(
    MAX_COMPOSITION_DEPTH,
    `a prop value nests ${MAX_COMPOSITION_DEPTH} levels deep at most`,
  ),
);

/** A named composition, as `design/components/<name>.json` holds it. */
export const compositionDefinitionSchema = definitionJsonSchema.pipe(
  z.strictObject({
    description: z.string().max(MAX_COMPOSITION_TEXT).optional(),
    /** The props its instances may give, each with the value it takes when an instance gives none. */
    props: z
      .record(
        propNameSchema,
        z.strictObject({
          default: z.json().optional(),
          description: z.string().max(MAX_COMPOSITION_TEXT).optional(),
        }),
      )
      .optional(),
    /** The composition it draws, `"$props.<prop>"` where a prop's value goes. */
    tree: z.json(),
  }),
);

/** A named composition: the props its instances give, and the tree it draws. */
export type CompositionDefinition = z.infer<typeof compositionDefinitionSchema>;

const propReference = z.string().startsWith(COMPOSITION_PROP_REFERENCE);

function referencedProp(value: Json): string | undefined {
  return propReference
    .safeParse(value)
    .data?.slice(COMPOSITION_PROP_REFERENCE.length);
}

function isObject(value: Json): value is { [key: string]: Json } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function substitute(
  value: Json,
  propOf: (prop: string) => Json | undefined,
): Json | undefined {
  const prop = referencedProp(value);
  if (prop !== undefined) return propOf(prop);
  if (Array.isArray(value)) {
    return value.flatMap((entry) => substitute(entry, propOf) ?? []);
  }
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) => {
      const replaced = substitute(entry, propOf);
      return replaced === undefined ? [] : [[key, replaced]];
    }),
  );
}

/**
 * The tree `definition` draws for an instance that gives `props`: each
 * `"$props.<prop>"` replaced by the instance's value, or the prop's default.
 * A reference to a prop with neither is left out, as a member or an item of
 * a list, so the atom draws without it. A prop the definition does not
 * declare is ignored: {@link undeclaredProps} names them.
 */
export function expandComposition(
  definition: CompositionDefinition,
  props: Record<string, Json> = {},
): Json {
  const declared = definition.props ?? {};
  const propOf = (prop: string): Json | undefined => {
    if (!Object.hasOwn(declared, prop)) return undefined;
    return Object.hasOwn(props, prop) ? props[prop] : declared[prop].default;
  };
  return substitute(definition.tree, propOf) ?? null;
}

/** The props of `props` that `definition` does not declare. */
export function undeclaredProps(
  definition: CompositionDefinition,
  props: Record<string, Json> = {},
): string[] {
  const declared = definition.props ?? {};
  return Object.keys(props).filter((prop) => !Object.hasOwn(declared, prop));
}

/** The props `definition`'s tree refers to that it does not declare. */
export function undeclaredReferences(
  definition: CompositionDefinition,
): string[] {
  const found = new Set<string>();
  substitute(definition.tree, (prop) => {
    if (!Object.hasOwn(definition.props ?? {}, prop)) found.add(prop);
    return undefined;
  });
  return [...found];
}
