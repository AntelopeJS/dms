import { z } from "zod";
import type { CompositionDefinitions } from "../utils/named-compositions";
import { blockTypeOf } from "./block-catalog";
import { COMPOSITION_TYPE, compositionUseOf, drawnUse } from "./compositions";
import type { JsonObject, MockupIssue, MockupNode } from "./model";
import { zodIssues } from "./model";

/** The option of a mockup Composition naming the custom component that builds it on the real page. */
export const BUILT_BY_OPTION = "builtBy";

const MAX_COMPONENT_NAME = 100;

/** A name a frontend layer registers a component under: PascalCase or kebab-case. */
export const customComponentNameSchema = z
  .string()
  .max(MAX_COMPONENT_NAME)
  .regex(
    /^[A-Za-z][A-Za-z\d]*(?:-[A-Za-z\d]+)*$/,
    "the name a frontend layer registers a component under, such as LoyaltyBanner",
  );

/**
 * The custom component that builds a mockup Composition on the real page,
 * where the data a composition cannot read is loaded: `component` is the
 * name the frontend layer registers it under, as `CustomComponent(name)`
 * places it.
 */
export const builtBySchema = z.strictObject({
  component: customComponentNameSchema,
});

export type BuiltBy = z.infer<typeof builtBySchema>;

/** The custom component a Composition node is linked to, or undefined when it is no Composition or links none. */
export function builtByOf(node: MockupNode): BuiltBy | undefined {
  if (blockTypeOf(node) !== COMPOSITION_TYPE) return undefined;
  return builtBySchema.safeParse(node.options?.[BUILT_BY_OPTION]).data;
}

/** How a mockup draws a Composition, from its options. */
export interface DrawnComposition {
  /** Its options as the block's own schema checks them: the link left out. */
  checked: JsonObject;
  /** The options it is drawn with, from the compiled `checked`. */
  draw(compiled: JsonObject): JsonObject;
  /** The named composition it uses, if any. */
  uses?: string;
  issues: MockupIssue[];
}

/**
 * How the Composition with `options` is drawn: with its named composition's
 * tree, its other options kept, when it uses one; with the custom component
 * it is built by, when it names one, kept for the viewer and page_verify to
 * read. The issues are at pointers under `pointer`, the options' own.
 */
export function drawnComposition(
  options: JsonObject,
  pointer: string,
  definitions: CompositionDefinitions,
): DrawnComposition {
  const { [BUILT_BY_OPTION]: link, ...checked } = options;
  const issues: MockupIssue[] = [];
  const builtBy =
    link === undefined ? undefined : builtBySchema.safeParse(link);
  if (builtBy?.error) {
    issues.push(
      ...zodIssues(`${pointer}/${BUILT_BY_OPTION}`, builtBy.error, link),
    );
  }
  const use = compositionUseOf(checked);
  const drawn = use && drawnUse(use, pointer, definitions);
  issues.push(...(drawn?.issues ?? []));
  return {
    checked,
    uses: use?.uses,
    issues,
    draw: (compiled) => ({
      ...Object.fromEntries(
        Object.entries(compiled).filter(
          ([key]) => !drawn || (key !== "uses" && key !== "props"),
        ),
      ),
      ...drawn?.options,
      ...(builtBy?.data && { [BUILT_BY_OPTION]: builtBy.data }),
    }),
  };
}
