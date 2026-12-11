import {
  cardUsages,
  compositionCardId,
  type CanvasCards,
  type ComponentCard,
} from "./designComposition";
import type { AtomUsage, CompositionPlace } from "./mockupAtomUsage";
import type { ProjectComposition } from "./projectCompositions";

/** What a node of the Components graph is: a card of the registry by its level, a named composition, an atom no card draws, a page of the open mockup, the custom component that builds a composition, or another mockup. */
export type GraphNodeKind =
  | "atom"
  | "molecule"
  | "organism"
  | "composition"
  | "registry-atom"
  | "page"
  | "builder"
  | "mockup";

/** The icon of each kind of node, on the cards of the deep view and on the selection pill. */
export const GRAPH_KIND_ICON: Record<GraphNodeKind, string> = {
  atom: "i-ph-atom",
  molecule: "i-ph-hexagon",
  organism: "i-ph-tree-structure",
  composition: "i-ph-stack",
  "registry-atom": "i-ph-puzzle-piece",
  page: "i-ph-browser",
  builder: "i-ph-file-code",
  mockup: "i-ph-browsers",
};

/** One node: a card's or a composition's id is its canvas card's id, the others are `registry:`, `page:`, `builder:` or `mockup:` and their name. */
export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  /** The registry's card id for a card, which the canvas names; the name or title of anything else. */
  label: string;
}

/** What each node is made of and what uses it, molecules first, then organisms, atoms, compositions, pages, custom components and mockups. */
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
  "page",
  "builder",
  "mockup",
];

function blocksAbove(cards: CanvasCards, card: ComponentCard): Set<string> {
  const blocks = new Set<string>();
  const queue = cards.usersOf(card.id);
  for (let user = queue.shift(); user; user = queue.shift()) {
    for (const block of user.blocks) blocks.add(block);
    queue.push(...cards.usersOf(user.id));
  }
  return blocks;
}

/**
 * The Components graph: the registry's cards linked by the parts their code
 * renders, the project's named compositions linked to the cards of the atoms
 * they draw (an atom no card draws is a node of its own), and what uses each:
 * the pages of the open mockup, the custom components that build a
 * composition, and the other mockups that place it. A page is linked to the
 * highest card it renders, not to the parts drawn inside it.
 */
export function componentsGraph(options: {
  cards: CanvasCards;
  compositions: readonly ProjectComposition[];
  placesOf: (name: string) => readonly CompositionPlace[];
  usages: readonly AtomUsage[];
  openMockup: string;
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
  const page = (id: string, title: string) =>
    add({ id: `page:${id}`, kind: "page", label: title });

  const registry = options.cards.list.filter((card) => card.lane !== "project");
  const cardOfSource = new Map(registry.map((card) => [card.source, card.id]));
  for (const card of registry) {
    if (card.lane === "project") continue;
    add({ id: card.id, kind: card.lane, label: card.id });
  }
  for (const card of registry) {
    for (const part of card.parts) link(part, card.id);
    const above = blocksAbove(options.cards, card);
    for (const usage of cardUsages(card, options.usages)) {
      if (usage.kind !== "mockup") continue;
      if (usage.blockType && above.has(usage.blockType)) continue;
      link(card.id, page(usage.page, usage.pageTitle));
    }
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
    const places = options.placesOf(composition.name);
    for (const place of places) link(id, page(place.page, place.pageTitle));
    for (const place of places) {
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
    for (const other of composition.usedIn) {
      if (other.mockup === options.openMockup) continue;
      link(
        id,
        add({
          id: `mockup:${other.mockup}`,
          kind: "mockup",
          label: other.mockup,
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
