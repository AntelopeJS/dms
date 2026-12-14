import { compositionCardId, type CanvasCards } from "./designComposition";
import type { CompositionPlace } from "./mockupAtomUsage";
import type { ProjectComposition } from "./projectCompositions";

/** What a node of the Components graph is: a card of the registry by its level, a named composition, an atom no card draws, or the custom component that builds a composition. */
export type GraphNodeKind =
  | "atom"
  | "molecule"
  | "organism"
  | "composition"
  | "registry-atom"
  | "builder";

/** The icon of each kind of node, on the cards of the deep view and on the selection pill. */
export const GRAPH_KIND_ICON: Record<GraphNodeKind, string> = {
  atom: "i-ph-atom",
  molecule: "i-ph-hexagon",
  organism: "i-ph-tree-structure",
  composition: "i-ph-stack",
  "registry-atom": "i-ph-puzzle-piece",
  builder: "i-ph-file-code",
};

/** One node: a card's or a composition's id is its canvas card's id, the others are `registry:` or `builder:` and their name. */
export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  /** The registry's card id for a card, which the canvas names; the name or title of anything else. */
  label: string;
}

/** What each node is made of and what uses it, molecules first, then organisms, atoms, compositions and custom components. */
export interface ComponentsGraph {
  node: (id: string) => GraphNode | undefined;
  parts: (id: string) => readonly GraphNode[];
  users: (id: string) => readonly GraphNode[];
}

const KIND_ORDER: readonly GraphNodeKind[] = [
  "molecule",
  "organism",
  "atom",
  "registry-atom",
  "composition",
  "builder",
];

/**
 * The Components graph: the registry's cards linked by the parts their code
 * renders, the project's named compositions linked to the cards of the atoms
 * they draw (an atom no card draws is a node of its own), and the custom
 * components that build a composition. Components only: no page or mockup is
 * a node.
 */
export function componentsGraph(options: {
  cards: CanvasCards;
  compositions: readonly ProjectComposition[];
  placesOf: (name: string) => readonly CompositionPlace[];
}): ComponentsGraph {
  const nodes = new Map<string, GraphNode>();
  const parts = new Map<string, Set<string>>();
  const users = new Map<string, Set<string>>();
  const add = (node: GraphNode) => {
    if (!nodes.has(node.id)) nodes.set(node.id, node);
    return node.id;
  };
  const link = (part: string, whole: string) => {
    parts.set(whole, (parts.get(whole) ?? new Set()).add(part));
    users.set(part, (users.get(part) ?? new Set()).add(whole));
  };

  const registry = options.cards.list.filter((card) => card.lane !== "project");
  const cardOfSource = new Map(registry.map((card) => [card.source, card.id]));
  for (const card of registry) {
    if (card.lane === "project") continue;
    add({ id: card.id, kind: card.lane, label: card.id });
  }
  for (const card of registry) {
    for (const part of card.parts) link(part, card.id);
  }
  for (const composition of options.compositions) {
    const id = add({
      id: compositionCardId(composition.name),
      kind: "composition",
      label: composition.name,
    });
    for (const atom of composition.atoms) {
      const card = cardOfSource.get(atom);
      link(
        card ??
          add({ id: `registry:${atom}`, kind: "registry-atom", label: atom }),
        id,
      );
    }
    for (const place of options.placesOf(composition.name)) {
      if (!place.builtBy) continue;
      link(
        id,
        add({
          id: `builder:${place.builtBy}`,
          kind: "builder",
          label: place.builtBy,
        }),
      );
    }
  }

  const ordered = (ids: ReadonlySet<string> | undefined): GraphNode[] =>
    [...(ids ?? [])]
      .flatMap((entry) => nodes.get(entry) ?? [])
      .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  return {
    node: (id) => nodes.get(id),
    parts: (id) => ordered(parts.get(id)),
    users: (id) => ordered(users.get(id)),
  };
}
