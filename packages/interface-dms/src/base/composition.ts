import { ComponentBuilder } from "../component";
import { z } from "zod";
import { type BlockOptionsFor, RegisterBlockType, ui } from "./block-registry";
import {
  type CompositionNode,
  compositionTreeSchema,
} from "./composition-atoms";

export * from "./composition-atoms";

/** Options for the Composition block. */
export interface CompositionOptions {
  /** The atom the composition draws, with its children. */
  tree: CompositionNode;
}

const COMPOSITION_COMPONENT_NAME = "dms-composition";
const DEFAULT_ICON = "i-ph-squares-four";

/** The options `Composition` accepts: a tree that keeps to the atoms' contracts. */
export const CompositionSchema = z.object({
  tree: ui(
    compositionTreeSchema.describe(
      "The atom the composition draws: { component, props, children, slots }, each child a node or a text.",
    ),
    {
      label: "Tree",
      group: "content",
      widget: "json",
      initial: { component: "DmsCardPanel", props: { title: "Composition" } },
    },
  ),
}) satisfies BlockOptionsFor<CompositionOptions>;

/**
 * Composition - a tree of the dashboard's atoms, drawn by one component
 *
 * Lays out cards, stacks, labels, pills, figures and meters as data, for a
 * part of a page no block draws, without writing a component. Each node names
 * one of the {@link COMPOSITION_ATOMS} and keeps to its contract; a node that
 * does not is drawn as an issue in its place.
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
 * ```
 *
 * @docsApi
 */
export function Composition(
  options: CompositionOptions,
): ComponentBuilder<CompositionOptions> {
  return new ComponentBuilder<CompositionOptions>(COMPOSITION_COMPONENT_NAME)
    .options(options)
    .meta({ name: "Composition", icon: DEFAULT_ICON });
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
  },
});
