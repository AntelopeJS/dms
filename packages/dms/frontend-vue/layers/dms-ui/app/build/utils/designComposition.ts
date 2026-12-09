import type { PreviewRect } from "./blockPreviewMessages";
import type { ComponentLevel } from "./componentAnatomy";
import type { AtomName } from "./designComponents";
import { REGISTRY_FAMILIES, type RegistryFamily } from "./designRegistry";
import type { AtomUsage } from "./mockupAtomUsage";
import type { MockupBlockType } from "./mockupCatalog";
import type { MockupModuleComponent } from "./mockupModuleComponents";

export type { ComponentLevel } from "./componentAnatomy";

/** A column of the Components canvas: one per level, then the project's own. */
export type CanvasLane = ComponentLevel | "project";

export const CANVAS_LANES: readonly CanvasLane[] = [
  "atom",
  "molecule",
  "organism",
  "project",
];

/** What a card is: a design atom, a registered block type, a module's custom component, or a lane of the project's own. */
export type CardKind = "atom" | "block" | "module" | "project";

/** A card's name: a key of the Components locale for the cards the editor ships, the registered name for the others. */
export type CardTitle = { key: string } | { text: string };

/** The module a custom component comes from. */
export interface CardModule {
  id: string;
  /** As registered, an i18n key (`$…`) included. */
  title: string;
}

/** One card of the Components canvas. */
export interface ComponentCard {
  id: string;
  kind: CardKind;
  lane: CanvasLane;
  icon: string;
  title: CardTitle;
  description?: string;
  /** The name the card's code goes by: the atom's component, the block type, or the module component's name. */
  source: string;
  /** The registry family whose variants an atom card draws, in their states; the KPI card's too. */
  family?: RegistryFamily;
  /** The cards it is made of, from its `madeOf`. */
  parts: readonly string[];
  /** The mockup block types that render it: its page count. An atom counts its own variants instead. */
  blocks: readonly string[];
  /** The module of a module component's card. */
  module?: CardModule;
  /** A module component that declares no level: it sits with the organisms. */
  isUntagged?: boolean;
}

/** A card's place on the canvas, in the canvas's own pixels. */
export interface CardFrame {
  id: string;
  rect: PreviewRect;
}

/** One composition link: `part` is drawn inside `whole`. */
export interface CompositionLink {
  part: string;
  whole: string;
}

/** What a card is made of, all the way down, and what is made of it, all the way up. */
export interface CompositionChain {
  below: ReadonlySet<string>;
  above: ReadonlySet<string>;
  links: ReadonlySet<CompositionLink>;
}

/** The cards of the Components canvas, linked by what each is made of, with the lookups the canvas runs on them. */
export interface CanvasCards {
  list: readonly ComponentCard[];
  links: readonly CompositionLink[];
  /** The modules that ship a component on the canvas, in the order their first component comes. */
  modules: readonly CardModule[];
  byId: (id: string) => ComponentCard | undefined;
  /** The cards that draw `id` directly. */
  usersOf: (id: string) => ComponentCard[];
  /** The card that draws an atom: its family's card, or the block card that is that atom (the KPI card). */
  cardOfAtom: (name: AtomName) => string | undefined;
  /**
   * The chain of `id` both ways: its parts and theirs, the cards that use it
   * and theirs, and the links on those paths only, not a sibling's.
   */
  chain: (id: string) => CompositionChain;
}

const familyOf = (id: string): RegistryFamily | undefined =>
  REGISTRY_FAMILIES.find((family) => family.id === id);

const atom = (id: string, icon: string, source: string): ComponentCard => ({
  id,
  kind: "atom",
  lane: "atom",
  icon,
  title: { key: `dms.mockup.design_system.card_${id}` },
  source,
  family: familyOf(id),
  parts: [],
  blocks: [],
});

const project = (id: string, icon: string, source: string): ComponentCard => ({
  id,
  kind: "project",
  lane: "project",
  icon,
  title: { key: `dms.mockup.design_system.card_${id}` },
  source,
  parts: [],
  blocks: [],
});

/** The atoms of the closed list of D14 and the public `Dms*` atoms the blocks render, which a `madeOf` names by atom. */
const ATOM_CARDS: readonly ComponentCard[] = [
  atom("buttons", "i-ph-cursor-click", "UButton"),
  atom("fields", "i-ph-textbox", "UInput"),
  atom("badges", "i-ph-seal", "UBadge"),
  atom("statuses", "i-ph-tag", "DmsStatusPill"),
  atom("tabs", "i-ph-tabs", "UTabs"),
  atom("segmented", "i-ph-toggle-left", "DmsSegmentedControl"),
  atom("cards", "i-ph-cards", "DmsCardPanel"),
  atom("tables", "i-ph-table", "UTable"),
];

const PROJECT_CARDS: readonly ComponentCard[] = [
  project("compositions", "i-ph-stack", "Composition"),
  project("to_create", "i-ph-sparkle", "sketch"),
];

/** The block type whose card also draws a registry family, which the KPI's variants are tuned on. */
const FAMILY_OF_BLOCK: ReadonlyMap<string, string> = new Map([
  ["KpiCard", "kpis"],
]);

const BLOCK_CARD_PREFIX = "block:";
const MODULE_CARD_PREFIX = "component:";
const COMPOSITION_CARD_PREFIX = "composition:";

/** The id of the card of the block type `type`. */
export const blockCardId = (type: string): string =>
  `${BLOCK_CARD_PREFIX}${type}`;

/** The id of the card of the module component `componentName`. */
export const moduleCardId = (componentName: string): string =>
  `${MODULE_CARD_PREFIX}${componentName}`;

/** The id of the canvas card that draws the named composition `name`. */
export const compositionCardId = (name: string): string =>
  `${COMPOSITION_CARD_PREFIX}${name}`;

/** The named composition a canvas card draws, or undefined for a card of the registry. */
export const compositionOfCard = (id: string): string | undefined =>
  id.startsWith(COMPOSITION_CARD_PREFIX)
    ? id.slice(COMPOSITION_CARD_PREFIX.length)
    : undefined;

const atomCardOf = (name: string): string | undefined =>
  ATOM_CARDS.find((card) =>
    card.family?.variants.some((variant) => variant.atom === name),
  )?.id;

function blockCard(block: MockupBlockType): ComponentCard {
  const family = FAMILY_OF_BLOCK.get(block.type);
  return {
    id: blockCardId(block.type),
    kind: "block",
    lane: block.meta.level ?? "organism",
    icon: block.meta.icon ?? "i-ph-cube",
    title: { text: block.meta.name },
    ...(block.meta.description !== undefined && {
      description: block.meta.description,
    }),
    source: block.type,
    ...(family !== undefined && { family: familyOf(family) }),
    parts: block.meta.madeOf ?? [],
    blocks: [block.type],
  };
}

function moduleCard(component: MockupModuleComponent): ComponentCard {
  return {
    id: moduleCardId(component.componentName),
    kind: "module",
    lane: component.level ?? "organism",
    icon: component.icon ?? "i-ph-puzzle-piece",
    title: { text: component.name },
    ...(component.description !== undefined && {
      description: component.description,
    }),
    source: component.componentName,
    parts: component.madeOf ?? [],
    blocks: [],
    module: { id: component.module, title: component.moduleTitle },
    ...(component.level === undefined && { isUntagged: true }),
  };
}

function closure(from: string, step: (id: string) => readonly string[]) {
  const seen = new Set<string>();
  const queue = [...step(from)];
  for (let next = queue.shift(); next; next = queue.shift()) {
    if (seen.has(next)) continue;
    seen.add(next);
    queue.push(...step(next));
  }
  return seen;
}

/**
 * The cards of the Components canvas: the design atoms, one card per block
 * type the registry lists (each chart type its own), one per custom component
 * of the installed modules, then the project's own. A card sits in the lane of
 * its level, and its parts are its `madeOf` resolved to cards: a design atom
 * by name, then a block type, then a module component; an entry that names
 * none of them draws no link.
 */
export function buildCanvasCards(
  blocks: readonly MockupBlockType[],
  moduleComponents: readonly MockupModuleComponent[],
): CanvasCards {
  const named = [...blocks.map(blockCard), ...moduleComponents.map(moduleCard)];
  const ids = new Set(named.map((card) => card.id));
  const resolve = (entry: string): string | undefined =>
    atomCardOf(entry) ??
    [blockCardId(entry), moduleCardId(entry)].find((id) => ids.has(id));
  const list = [
    ...ATOM_CARDS,
    ...named.map((card) => ({
      ...card,
      parts: [
        ...new Set(
          card.parts.flatMap((entry) => {
            const id = resolve(entry);
            return id === undefined || id === card.id ? [] : [id];
          }),
        ),
      ],
    })),
    ...PROJECT_CARDS,
  ];
  const byId = new Map(list.map((card) => [card.id, card]));
  const links = list.flatMap((card) =>
    card.parts.map((part) => ({ part, whole: card.id })),
  );
  const usersOf = (id: string) =>
    list.filter((card) => card.parts.includes(id));
  const modules = [
    ...new Map(
      list.flatMap((card) =>
        card.module ? [[card.module.id, card.module]] : [],
      ),
    ).values(),
  ];
  return {
    list,
    links,
    modules,
    byId: (id) => byId.get(id),
    usersOf,
    cardOfAtom: (name) =>
      list.find((card) =>
        card.family?.variants.some((variant) => variant.atom === name),
      )?.id,
    chain(id) {
      const below = closure(id, (card) => byId.get(card)?.parts ?? []);
      const above = closure(id, (card) => usersOf(card).map((user) => user.id));
      const down = new Set([id, ...below]);
      const up = new Set([id, ...above]);
      return {
        below,
        above,
        links: new Set(
          links.filter(
            (link) =>
              (down.has(link.whole) && below.has(link.part)) ||
              (up.has(link.part) && above.has(link.whole)),
          ),
        ),
      };
    },
  };
}

/** The cards a module filter shows: the module's own cards and what they are made of, all the way down; every card without one. */
export function cardsOfModule(
  cards: CanvasCards,
  module: string | undefined,
): ReadonlySet<string> | undefined {
  if (module === undefined) return undefined;
  const own = cards.list.filter((card) => card.module?.id === module);
  return new Set(
    own.flatMap((card) => [card.id, ...cards.chain(card.id).below]),
  );
}

/** The usages of the mockup a card stands for: an atom card's variants, or the blocks that render a composed card, one per block. */
export function cardUsages(
  card: ComponentCard,
  usages: readonly AtomUsage[],
): AtomUsage[] {
  if (card.lane === "atom" && card.family) {
    const keys = new Set(
      card.family.variants.map(
        (variant) => `${variant.atom}:${variant.variant}`,
      ),
    );
    return usages.filter((usage) => keys.has(`${usage.atom}:${usage.variant}`));
  }
  const seen = new Set<string>();
  return usages.filter((usage) => {
    if (usage.kind !== "mockup") return false;
    const key = `${usage.page}${usage.pointer ?? ""}`;
    if (!usage.blockType || !card.blocks.includes(usage.blockType))
      return false;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The path of a link, from the part's right edge to the whole's left edge, in the canvas's pixels. */
export function linkPath(part: PreviewRect, whole: PreviewRect): string {
  const from = { x: part.x + part.width, y: part.y + part.height / 2 };
  const to = { x: whole.x, y: whole.y + Math.min(whole.height / 2, 56) };
  const bend = Math.max(48, (to.x - from.x) / 2);
  return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
}
