import type { PreviewRect } from "./blockPreviewMessages";
import type { AtomName } from "./designComponents";
import { REGISTRY_FAMILIES, type RegistryFamily } from "./designRegistry";
import type { AtomUsage } from "./mockupAtomUsage";

/** How far a card is composed: an atom draws itself, a molecule and an organism are made of other cards. */
export type ComponentLevel = "atom" | "molecule" | "organism";

/** A column of the Components canvas: one per level, then the project's own. */
export type CanvasLane = ComponentLevel | "project";

export const CANVAS_LANES: readonly CanvasLane[] = [
  "atom",
  "molecule",
  "organism",
  "project",
];

/** One card of the Components canvas. */
export interface ComponentCard {
  id: string;
  lane: CanvasLane;
  icon: string;
  /** The DMS component the card draws, by the name its code uses. */
  source: string;
  /** An atom card: the registry family whose variants it draws, in their states. */
  family?: RegistryFamily;
  /** The cards it is made of, as its DMS component renders them. */
  parts: readonly string[];
  /** The mockup block types that render it: its page count. An atom counts its own variants instead. */
  blocks: readonly string[];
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

const familyOf = (id: string): RegistryFamily | undefined =>
  REGISTRY_FAMILIES.find((family) => family.id === id);

const atom = (id: string, icon: string, source: string): ComponentCard => ({
  id,
  lane: "atom",
  icon,
  source,
  family: familyOf(id),
  parts: [],
  blocks: [],
});

/**
 * The cards of the Components canvas. Atoms are the closed list of D14 and
 * the public `Dms*` atoms the blocks render. Molecules and organisms are the
 * DMS components and blocks made of them, each with the parts its code
 * really renders: `TableActions` draws a search field and buttons,
 * `DmsPeriodSelector` a segmented control and a button, `KpiCard` a card
 * panel and reads the page's period, `DmsRecordCard` a status and buttons,
 * `FormFieldControl` a field, `TableView` its actions, tabs, table, statuses
 * and row buttons, `FormBlock` a card of fields and a save bar of buttons.
 */
export const COMPONENT_CARDS: readonly ComponentCard[] = [
  atom("buttons", "i-ph-cursor-click", "UButton"),
  atom("fields", "i-ph-textbox", "UInput"),
  atom("badges", "i-ph-seal", "UBadge"),
  atom("statuses", "i-ph-tag", "DmsStatusPill"),
  atom("tabs", "i-ph-tabs", "UTabs"),
  atom("segmented", "i-ph-toggle-left", "DmsSegmentedControl"),
  atom("cards", "i-ph-cards", "DmsCardPanel"),
  atom("tables", "i-ph-table", "UTable"),
  {
    id: "search_toolbar",
    lane: "molecule",
    icon: "i-ph-magnifying-glass",
    source: "TableActions",
    parts: ["fields", "buttons"],
    blocks: ["TableView"],
  },
  {
    id: "period",
    lane: "molecule",
    icon: "i-ph-calendar-blank",
    source: "DmsPeriodSelector",
    parts: ["segmented", "buttons"],
    blocks: [],
  },
  {
    id: "form_field",
    lane: "molecule",
    icon: "i-ph-text-aa",
    source: "FormFieldControl",
    parts: ["fields"],
    blocks: ["ResourceForm"],
  },
  {
    id: "kpi_card",
    lane: "molecule",
    icon: "i-ph-chart-line-up",
    source: "KpiCard",
    family: familyOf("kpis"),
    parts: ["cards"],
    blocks: ["KpiCard"],
  },
  {
    id: "record_card",
    lane: "molecule",
    icon: "i-ph-identification-card",
    source: "DmsRecordCard",
    parts: ["statuses", "buttons"],
    blocks: [],
  },
  {
    id: "table_view",
    lane: "organism",
    icon: "i-ph-table",
    source: "TableView",
    parts: ["search_toolbar", "tabs", "tables", "statuses", "buttons"],
    blocks: ["TableView"],
  },
  {
    id: "form",
    lane: "organism",
    icon: "i-ph-note-pencil",
    source: "FormBlock",
    parts: ["cards", "form_field", "buttons"],
    blocks: ["ResourceForm"],
  },
  {
    id: "kpi_row",
    lane: "organism",
    icon: "i-ph-squares-four",
    source: "Grid · KpiCard",
    parts: ["period", "kpi_card"],
    blocks: ["KpiCard"],
  },
  {
    id: "chart_card",
    lane: "organism",
    icon: "i-ph-chart-bar",
    source: "ChartCard",
    parts: ["cards"],
    blocks: ["ChartCard"],
  },
  {
    id: "compositions",
    lane: "project",
    icon: "i-ph-stack",
    source: "Composition",
    parts: [],
    blocks: [],
  },
  {
    id: "to_create",
    lane: "project",
    icon: "i-ph-sparkle",
    source: "sketch",
    parts: [],
    blocks: [],
  },
];

const CARD_BY_ID = new Map(COMPONENT_CARDS.map((card) => [card.id, card]));

const COMPOSITION_CARD_PREFIX = "composition:";

/** The id of the canvas card that draws the named composition `name`. */
export const compositionCardId = (name: string): string =>
  `${COMPOSITION_CARD_PREFIX}${name}`;

/** The named composition a canvas card draws, or undefined for a card of the registry. */
export const compositionOfCard = (id: string): string | undefined =>
  id.startsWith(COMPOSITION_CARD_PREFIX)
    ? id.slice(COMPOSITION_CARD_PREFIX.length)
    : undefined;

export const cardById = (id: string): ComponentCard | undefined =>
  CARD_BY_ID.get(id);

/** Every composition link of the canvas, part to whole. */
export const COMPOSITION_LINKS: readonly CompositionLink[] =
  COMPONENT_CARDS.flatMap((card) =>
    card.parts.map((part) => ({ part, whole: card.id })),
  );

/** The cards that draw `id` directly. */
export const usersOf = (id: string): ComponentCard[] =>
  COMPONENT_CARDS.filter((card) => card.parts.includes(id));

/** The card that draws an atom: its family's card, or the molecule that is that atom (the KPI card). */
export function cardOfAtom(name: AtomName): string | undefined {
  return COMPONENT_CARDS.find((card) =>
    card.family?.variants.some((variant) => variant.atom === name),
  )?.id;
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

/** What a card is made of, all the way down, and what is made of it, all the way up. */
export interface CompositionChain {
  below: ReadonlySet<string>;
  above: ReadonlySet<string>;
  links: ReadonlySet<CompositionLink>;
}

/**
 * The chain of `id` both ways: its parts and theirs, the cards that use it
 * and theirs, and the links on those paths only, not a sibling's: an
 * organism's chain holds its molecules' atoms, not the other users of them.
 */
export function compositionChain(id: string): CompositionChain {
  const below = closure(id, (card) => cardById(card)?.parts ?? []);
  const above = closure(id, (card) => usersOf(card).map((user) => user.id));
  const down = new Set([id, ...below]);
  const up = new Set([id, ...above]);
  const links = new Set(
    COMPOSITION_LINKS.filter(
      (link) =>
        (down.has(link.whole) && below.has(link.part)) ||
        (up.has(link.part) && above.has(link.whole)),
    ),
  );
  return { below, above, links };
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
