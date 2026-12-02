import { createHash } from "node:crypto";
import { z } from "zod";
import type { CompositionDefinitions } from "../utils/named-compositions";
import { COMPOSITION_TYPE } from "./compositions";
import type { JsonObject, MockupIssue, MockupNode } from "./model";
import { type LinkScope, sketchLinks } from "./page-links";
import { compileSketch, SKETCH_TYPE, sketchComponentSchema } from "./sketch";

/** The reusable component a sketch became (see {@link sketchFingerprint}). */
export type SketchComponentLink = z.infer<typeof sketchComponentSchema>;

const drawnFieldsSchema = z.object({
  html: z.string(),
  css: z.string().optional(),
  states: z.record(z.string(), z.string()).optional(),
});

/**
 * What a sketch draws, as one SHA-256 hex digest of its `html`, `css` and
 * named states: a change of any of them changes it, its caption and height
 * do not.
 */
export function sketchFingerprint({
  html,
  css,
  states,
}: z.infer<typeof drawnFieldsSchema>): string {
  const drawn = [
    html,
    css ?? null,
    Object.entries(states ?? {}).sort(([a], [b]) => a.localeCompare(b)),
  ];
  return createHash("sha256").update(JSON.stringify(drawn)).digest("hex");
}

/** The reusable component the sketch `node` became, or undefined when it is no sketch or links none. */
export function sketchLinkOf(
  node: MockupNode,
): SketchComponentLink | undefined {
  if (node.type !== SKETCH_TYPE) return undefined;
  return sketchComponentSchema.safeParse(node.options?.component).data;
}

/**
 * Adds to `scope.warnings` what a sketch linked to a reusable component
 * warns of, at `pointer`, the sketch's own: a component `scope.definitions`
 * does not define yet, and a sketch edited since it became the component,
 * which the component does not follow.
 */
function warnOfSketchLink(
  node: MockupNode,
  pointer: string,
  scope: { definitions: CompositionDefinitions; warnings: MockupIssue[] },
): void {
  const link = sketchLinkOf(node);
  const drawn = drawnFieldsSchema.safeParse(node.options);
  if (!link || !drawn.success) return;
  const at = `${pointer}/options/component`;
  const file = `design/components/${link.name}.json`;
  if (!scope.definitions.get(link.name)?.ok) {
    scope.warnings.push({
      path: at,
      message: `this sketch became the reusable component "${link.name}", which ${file} does not define yet: compose it from the registry after the sketch`,
    });
  }
  if (sketchFingerprint(drawn.data) !== link.sketch) {
    scope.warnings.push({
      path: at,
      message: `this sketch changed since it became the reusable component "${link.name}": ${file} does not follow it until it is changed too; convert the sketch again under that name once it does`,
    });
  }
}

/**
 * The sketch the viewer draws for `node`, at `pointer` (see
 * {@link compileSketch}), with what its link to a reusable component warns
 * of added to `scope.warnings`.
 */
export function compileSketchNode(
  node: MockupNode,
  pointer: string,
  scope: LinkScope & {
    definitions: CompositionDefinitions;
    issues: MockupIssue[];
    warnings: MockupIssue[];
  },
): MockupNode {
  warnOfSketchLink(node, pointer, scope);
  return compileSketch(node, pointer, scope.issues, sketchLinks(scope));
}

/**
 * `node` as a build writes it: a sketch linked to a reusable component that
 * `definitions` defines is the Composition using it, in the sketch's place;
 * any other node is itself, with its children written the same way.
 */
export function builtNode(
  node: MockupNode,
  definitions: CompositionDefinitions,
): MockupNode {
  const link = sketchLinkOf(node);
  if (link && definitions.get(link.name)?.ok) {
    const { id, slot, colSpan } = node;
    return {
      type: COMPOSITION_TYPE,
      options: { uses: link.name },
      ...(id !== undefined && { id }),
      ...(slot !== undefined && { slot }),
      ...(colSpan !== undefined && { colSpan }),
    };
  }
  if (!node.children) return node;
  return {
    ...node,
    children: node.children.map((child) => builtNode(child, definitions)),
  };
}

/**
 * The options of a sketch that becomes the reusable component `name`: its
 * own, linked to the component with the fingerprint of what it draws now; or
 * undefined when `options` are no sketch's.
 */
export function linkedSketchOptions(
  options: JsonObject | undefined,
  name: string,
): JsonObject | undefined {
  const drawn = drawnFieldsSchema.safeParse(options);
  if (!options || !drawn.success) return undefined;
  return {
    ...options,
    component: { name, sketch: sketchFingerprint(drawn.data) },
  };
}
