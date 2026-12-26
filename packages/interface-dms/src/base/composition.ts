import { ComponentBuilder } from "../component";
import { z } from "zod";
import { type BlockOptionsFor, RegisterBlockType, ui } from "./block-registry";
import {
  type CompositionNode,
  compositionTreeSchema,
} from "./composition-atoms";
import { ReadCompositionDefinition } from "./internal/composition-definitions";
import {
  compositionNameSchema,
  compositionPropsSchema,
  expandComposition,
} from "./composition-definition";

export * from "./composition-atoms";
export * from "./composition-definition";

/**
 * Options for the Composition block: the tree it draws, or the named
 * composition it `uses` with the props this instance gives it. One of
 * `tree` and `uses`, never both.
 */
export interface CompositionOptions {
  /** The atom the composition draws, with its children. */
  tree?: CompositionNode;
  /**
   * The named composition it draws, `design/components/<uses>.json`. A page
   * with `publicAccess`, `authOnly` or `noComponentPermissions` does not draw
   * it: give a `tree` there.
   */
  uses?: string;
  /** The values this instance gives the props of the composition it uses. */
  props?: Record<string, z.core.util.JSONType>;
}

const COMPOSITION_COMPONENT_NAME = "dms-composition";
const DEFAULT_ICON = "i-ph-squares-four";

/**
 * The options `Composition` accepts: a tree that keeps to the atoms'
 * contracts, or the name of a named composition and its props.
 */
export const CompositionSchema = z
  .object({
    tree: ui(
      compositionTreeSchema
        .optional()
        .describe(
          "The atom the composition draws: { component, props, children, slots }, each child a node or a text.",
        ),
      {
        label: "Tree",
        group: "content",
        widget: "json",
        initial: { component: "DmsCardPanel", props: { title: "Composition" } },
      },
    ),
    uses: ui(
      compositionNameSchema
        .optional()
        .describe(
          "The named composition it draws instead of a tree: design/components/<uses>.json.",
        ),
      { label: "Named composition", group: "content" },
    ),
    props: ui(
      compositionPropsSchema
        .optional()
        .describe(
          "The values this instance gives the named composition's props.",
        ),
      { label: "Props", group: "content", widget: "json" },
    ),
  })
  .superRefine(({ tree, uses, props }, context) => {
    if ((tree === undefined) === (uses === undefined)) {
      context.addIssue({
        code: "custom",
        path: tree === undefined ? [] : ["uses"],
        message:
          "a Composition draws a tree or uses a named composition: give one of them",
      });
    } else if (props !== undefined && uses === undefined) {
      context.addIssue({
        code: "custom",
        path: ["props"],
        message: "props go with uses: a tree writes its values in place",
      });
    }
  }) satisfies BlockOptionsFor<CompositionOptions>;

/**
 * The options the page sends of a Composition that uses a named composition:
 * the tree its definition draws now with this instance's props, or the name
 * alone when the definition is missing or draws outside the atoms' contract,
 * which the dashboard draws as an issue.
 */
async function drawnUse(
  options: CompositionOptions,
): Promise<CompositionOptions> {
  if (options.uses === undefined) return options;
  const definition = await ReadCompositionDefinition(options.uses);
  const tree =
    definition &&
    compositionTreeSchema.safeParse(
      expandComposition(definition, options.props),
    ).data;
  return tree ? { tree } : { uses: options.uses };
}

/**
 * Composition - a tree of the dashboard's atoms, drawn by one component
 *
 * Lays out cards, stacks, labels, pills, figures and meters as data, for a
 * part of a page no block draws, without writing a component. Each node names
 * one of the {@link COMPOSITION_ATOMS} and keeps to its contract; a node that
 * does not is drawn as an issue in its place.
 *
 * With `uses`, it draws the named composition `design/components/<uses>.json`
 * with the `props` this instance gives, read on each request: every instance
 * follows an edit of the definition.
 *
 * @example
 * ```typescript
 * Composition({
 *   tree: {
 *     component: "DmsCardPanel",
 *     props: { title: "Loyalty programme" },
 *     children: [
 *       { component: "DmsStatusPill", props: { label: "Gold", tone: "warning" } },
 *     ],
 *   },
 * })
 *
 * // design/components/loyalty-banner.json:
 * // { "props": { "title": { "default": "Loyalty programme" } },
 * //   "tree": { "component": "DmsCardPanel", "props": { "title": "$props.title" } } }
 * Composition({ uses: "loyalty-banner", props: { title: "Club members" } })
 * ```
 *
 * @docsApi
 */
export function Composition(
  options: CompositionOptions,
): ComponentBuilder<CompositionOptions> {
  const builder = new ComponentBuilder<CompositionOptions>(
    COMPOSITION_COMPONENT_NAME,
  )
    .options(options)
    .meta({ name: "Composition", icon: DEFAULT_ICON });
  return options.uses === undefined
    ? builder
    : builder.blockFilter((_permissions, served) => drawnUse(served));
}

RegisterBlockType({
  type: "Composition",
  componentName: COMPOSITION_COMPONENT_NAME,
  schema: CompositionSchema,
  meta: {
    name: "Composition",
    icon: DEFAULT_ICON,
    description:
      "Cards, stacks, labels, pills, figures and meters laid out as data.",
    group: "layout",
    level: "organism",
    madeOf: [],
  },
  sample: {
    options: {
      tree: {
        component: "DmsCardPanel",
        props: { title: "Loyalty programme" },
        children: [
          {
            component: "DmsStatusPill",
            props: { label: "Gold", tone: "warning" },
          },
          {
            component: "DmsMeterBar",
            props: {
              label: "Points to Platinum",
              hint: "280 points to go",
              value: 72,
            },
          },
        ],
      },
    },
  },
});
