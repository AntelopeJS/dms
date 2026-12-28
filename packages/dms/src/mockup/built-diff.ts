import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { CompositionDefinitions } from "../utils/named-compositions";
import { blockNameOf } from "./apply-match";
import type { MockupNode } from "./model";
import { movedAmong } from "./sibling-moves";
import { builtNode } from "./sketch-link";
import type { MockupLocalBlock, MockupRemovedBlock } from "./state";

/** A node of a mockup page, where it is in the spec and which node of the built page it is written as. */
interface PlacedNode {
  node: MockupNode;
  pointer: string;
  /** The built node's id and its parents', `/`-joined; undefined when the built page has no such node. */
  key: string | undefined;
  children: PlacedNode[];
}

/** The key of the node `id` under the one of key `parent`, `""` for the page's top level. */
function keyUnder(parent: string, id: string): string {
  return parent === "" ? id : `${parent}/${id}`;
}

/**
 * `nodes`, at `pointer` in the spec, each with its children placed, against
 * the nodes of `built` by key. A node is written as the built node of its
 * id, else of its id's block name ({@link blockNameOf}), among those under
 * its parent's, each taken once.
 */
function nodesOf(
  nodes: readonly MockupNode[],
  pointer: string,
  built: ReadonlyMap<string, MockupNode>,
  parentKey: string | undefined,
): PlacedNode[] {
  const taken = new Set<string>();
  return nodes.map((node, index) => {
    const at = `${pointer}/${index}`;
    const { id } = node;
    const key =
      id === undefined || parentKey === undefined
        ? undefined
        : [id, blockNameOf(id)]
            .map((name) => keyUnder(parentKey, name))
            .find((name) => built.has(name) && !taken.has(name));
    if (key !== undefined) taken.add(key);
    return {
      node,
      pointer: at,
      key,
      children: nodesOf(node.children ?? [], `${at}/children`, built, key),
    };
  });
}

/** What a node draws of itself, its children aside. */
function ownContent({
  type,
  componentName,
  options,
  slot,
  colSpan,
}: MockupNode) {
  return { type, componentName, options, slot, colSpan };
}

export function localBlockOf(
  change: MockupLocalBlock["change"],
  { node, pointer, key }: Pick<PlacedNode, "node" | "pointer" | "key">,
): MockupLocalBlock {
  const type = node.type ?? node.componentName;
  return {
    change,
    pointer,
    ...(type !== undefined && { type }),
    ...(node.id !== undefined && { id: node.id }),
    ...(change === "changed" && key !== undefined && { key }),
  };
}

const titleSchema = z.string().trim().min(1);

function removedBlockOf(key: string, node: MockupNode): MockupRemovedBlock {
  const type = node.type ?? node.componentName;
  const title = titleSchema.safeParse(node.options?.title).data;
  return {
    id: node.id ?? key,
    key,
    ...(type !== undefined && { type }),
    ...(title !== undefined && { title }),
  };
}

/** Every node of a built page's `nodes` and under them, by its id and its parents', `/`-joined. */
function byKey(
  nodes: readonly MockupNode[],
  parentKey = "",
): Map<string, MockupNode> {
  return new Map(
    nodes.flatMap((node) => {
      if (node.id === undefined) return [];
      const key = keyUnder(parentKey, node.id);
      return [[key, node] as const, ...byKey(node.children ?? [], key)];
    }),
  );
}

/** How the nodes of a mockup page differ from those of its built page. */
interface TreeDiff {
  /** The nodes the built page has none of, by their ids: added in the mockup. */
  added: PlacedNode[];
  /** The nodes the built page holds with other content, or in another order among their siblings. */
  changed: PlacedNode[];
  /** The nodes of the built page gone from the mockup page, without those under one that is gone too. */
  removed: MockupRemovedBlock[];
}

/** The nodes of `built`, keyed by their ids, that `kept` does not hold, without those under one it lacks too. */
function removedFrom(
  built: ReadonlyMap<string, MockupNode>,
  kept: ReadonlySet<string>,
): MockupRemovedBlock[] {
  return [...built].flatMap(([key, node]) => {
    const parent = key.slice(0, Math.max(key.lastIndexOf("/"), 0));
    if (kept.has(key) || (parent !== "" && !kept.has(parent))) return [];
    return [removedBlockOf(key, node)];
  });
}

/**
 * How `tree`, at `pointer`, differs from `built`, each node compared as a
 * build writes it with `definitions`. A node added or changed is listed
 * alone, its children with it; one moved among its siblings is changed.
 */
export function diffTree(
  tree: readonly MockupNode[],
  pointer: string,
  built: readonly MockupNode[],
  definitions: CompositionDefinitions,
): TreeDiff {
  const builtNodes = byKey(built);
  const diff: TreeDiff = { added: [], changed: [], removed: [] };
  const rank = new Map(
    [...builtNodes.keys()].map((key, index) => [key, index]),
  );
  const seen = new Set<string>();
  const visit = (entries: readonly PlacedNode[]) => {
    const moved = movedAmong(
      entries.flatMap(({ key }) => key ?? []),
      rank,
    );
    for (const entry of entries) {
      const match =
        entry.key === undefined ? undefined : builtNodes.get(entry.key);
      if (entry.key === undefined || !match) {
        diff.added.push(entry);
        continue;
      }
      seen.add(entry.key);
      const written = builtNode(entry.node, definitions);
      if (
        moved.has(entry.key) ||
        !isDeepStrictEqual(ownContent(written), ownContent(match))
      ) {
        diff.changed.push(entry);
      }
      visit(entry.children);
    }
  };
  visit(nodesOf(tree, pointer, builtNodes, ""));
  diff.removed = removedFrom(builtNodes, seen);
  return diff;
}
