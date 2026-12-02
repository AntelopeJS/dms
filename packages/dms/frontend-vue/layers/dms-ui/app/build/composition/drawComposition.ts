import { type Component, h, type VNode, type VNodeChild } from "vue";
import { z } from "zod";
import BlockPreviewIssue from "../components/block-preview/BlockPreviewIssue.vue";
import type { PreviewIssue } from "../utils/blockPreview";
import { resolveDataComponent } from "../utils/dataComponent";
import {
  type CompositionIssue,
  compositionIssueOf,
  compositionNodeSchema,
  MAX_COMPOSITION_DEPTH,
  MAX_COMPOSITION_NODES,
  MAX_COMPOSITION_TEXT,
  nestsTooDeep,
} from "./compositionAtoms.generated";

type ComponentLookup = (name: string) => Component | undefined;
type Json = z.core.util.JSONType;

const namedNode = z.object({ component: z.string() });

function previewIssue({ key, name, value }: CompositionIssue): PreviewIssue {
  const shown = value === undefined ? { name } : { name, value };
  return key === "invalid_slot"
    ? { key: "undeclared_slot", ...shown }
    : { key, ...shown };
}

function drawIssue(issue: CompositionIssue): VNode {
  return h(BlockPreviewIssue, { issue: previewIssue(issue) });
}

const textChild = z.string().max(MAX_COMPOSITION_TEXT);

function drawChild(child: Json, lookup: ComponentLookup): VNodeChild {
  const text = textChild.safeParse(child);
  return text.success ? text.data : drawNode(child, lookup);
}

function drawNode(value: Json, lookup: ComponentLookup): VNode {
  const read = compositionNodeSchema.safeParse(value);
  if (!read.success) {
    const name = namedNode.safeParse(value).data?.component ?? "node";
    const [issue] = read.error.issues;
    return drawIssue(
      issue ? compositionIssueOf(name, issue) : { key: "invalid_node", name },
    );
  }
  const { component, props = {}, children, slots = {} } = read.data;
  const filled = Object.entries({
    ...slots,
    ...(children && { default: children }),
  }).map(([slot, list]): [string, () => VNodeChild[]] => [
    slot,
    () => list.map((child) => drawChild(child, lookup)),
  ]);
  return h(
    resolveDataComponent({ componentName: component, options: props }, lookup),
    props,
    Object.fromEntries(filled),
  );
}

const countedNode = z.looseObject({
  children: z.array(z.json()).optional(),
  slots: z.record(z.string(), z.array(z.json())).optional(),
});

function countAtoms(tree: Json): number {
  let count = 0;
  const pending: Json[] = [tree];
  while (pending.length > 0 && count <= MAX_COMPOSITION_NODES) {
    const node = countedNode.safeParse(pending.pop() ?? null);
    if (!node.success) continue;
    count += 1;
    const { children = [], slots = {} } = node.data;
    pending.push(...children, ...Object.values(slots).flat());
  }
  return count;
}

/**
 * The composition `tree` as the page draws it: each atom found by `lookup`
 * under its registered name, as every component page data names, so a
 * project's replacement draws in its place, and an issue in place of each
 * node out of its atom's contract, or of the whole composition when it nests
 * its atoms too deep or draws too many.
 */
export function drawComposition(tree: Json, lookup: ComponentLookup): VNode {
  if (nestsTooDeep(tree))
    return drawIssue({
      key: "too_deep",
      name: "composition",
      value: String(MAX_COMPOSITION_DEPTH),
    });
  return countAtoms(tree) > MAX_COMPOSITION_NODES
    ? drawIssue({
        key: "too_many_nodes",
        name: "composition",
        value: String(MAX_COMPOSITION_NODES),
      })
    : drawNode(tree, lookup);
}

/**
 * What the page draws for a Composition that uses the named composition
 * `name` and came without its tree: the definition is missing, or what it
 * draws with this instance's props is outside the atoms' contract.
 */
export function drawUnresolvedUse(name: string): VNode {
  return h(BlockPreviewIssue, { issue: { key: "invalid_use", name } });
}
