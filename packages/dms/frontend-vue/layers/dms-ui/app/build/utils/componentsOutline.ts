import {
  type ComponentCard,
  type ComponentLevel,
  compositionCardId,
} from "./designComposition";
import type { ProjectComposition } from "./projectCompositions";

export type OutlineChip = "all" | "used" | "unused" | "invalid";

export const OUTLINE_CHIPS: readonly OutlineChip[] = [
  "all",
  "used",
  "unused",
  "invalid",
];

export interface OutlineFilter {
  text: string;
  chip: OutlineChip;
}

/** One row of the outline: a canvas card's id and the name the canvas shows for it. */
export interface OutlineItem {
  id: string;
  label: string;
}

/** A composition row: `used` counts its places across every mockup, `isInvalid` marks one the editor could not read. */
export interface OutlineComposition extends OutlineItem {
  used: number;
  isInvalid: boolean;
}

/** The compositions sharing the first word of their name, or {@link OTHER_GROUP} for those alone with theirs. */
export interface OutlineGroup {
  key: string;
  items: OutlineComposition[];
}

/** The group the compositions alone with their first word share: not a word a composition name can start with. */
export const OTHER_GROUP = "*other";

const PREFIX = /^[^-]+/;

/** Whether `composition` passes `chip`; an invalid composition is never `unused`. */
export function passesChip(
  composition: OutlineComposition,
  chip: OutlineChip,
): boolean {
  if (chip === "invalid") return composition.isInvalid;
  if (chip === "unused") return !composition.isInvalid && !composition.used;
  if (chip === "used") return composition.used > 0;
  return true;
}

/** Whether `label` contains the trimmed `text`, ignoring case. */
export const matchesText = (label: string, text: string): boolean =>
  label.toLowerCase().includes(text.trim().toLowerCase());

/** The cards of `level` among `cards`, named by `titleOf`, whose name matches `text`. */
export function outlineTier(
  cards: readonly ComponentCard[],
  level: ComponentLevel,
  titleOf: (card: ComponentCard) => string,
  text: string,
): OutlineItem[] {
  return cards.flatMap((card) => {
    const label = titleOf(card);
    return card.lane === level && matchesText(label, text)
      ? [{ id: card.id, label }]
      : [];
  });
}

export const outlineComposition = (
  composition: ProjectComposition,
  usedOf: (composition: ProjectComposition) => number,
): OutlineComposition => ({
  id: compositionCardId(composition.name),
  label: composition.name,
  used: usedOf(composition),
  isInvalid: composition.invalid !== undefined,
});

/** The groups of every composition: by the first word of the name, sorted by it, rows by name, those alone in theirs under a last {@link OTHER_GROUP}. */
function groupsOf(compositions: readonly OutlineComposition[]): OutlineGroup[] {
  const byPrefix = new Map<string, OutlineComposition[]>();
  for (const composition of compositions) {
    const key = PREFIX.exec(composition.label)?.[0] ?? composition.label;
    const group = byPrefix.get(key);
    if (group) group.push(composition);
    else byPrefix.set(key, [composition]);
  }
  const byName = (a: OutlineComposition, b: OutlineComposition) =>
    a.label.localeCompare(b.label);
  const alone: OutlineComposition[] = [];
  const groups: OutlineGroup[] = [];
  for (const [key, items] of [...byPrefix].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (items.length > 1) groups.push({ key, items: items.sort(byName) });
    else alone.push(...items);
  }
  return alone.length
    ? [...groups, { key: OTHER_GROUP, items: alone.sort(byName) }]
    : groups;
}

/**
 * The groups of all `compositions`, each keeping the rows that pass
 * `filter`; a group left with none is dropped, and no row changes group.
 */
export function outlineGroups(
  compositions: readonly OutlineComposition[],
  filter: OutlineFilter,
): OutlineGroup[] {
  return groupsOf(compositions).flatMap(({ key, items }) => {
    const shown = items.filter(
      (item) =>
        matchesText(item.label, filter.text) && passesChip(item, filter.chip),
    );
    return shown.length ? [{ key, items: shown }] : [];
  });
}

/** How many compositions matching `text` pass each chip. */
export function chipCounts(
  compositions: readonly OutlineComposition[],
  text: string,
): Record<OutlineChip, number> {
  const held = compositions.filter((entry) => matchesText(entry.label, text));
  return {
    all: held.length,
    used: held.filter((entry) => passesChip(entry, "used")).length,
    unused: held.filter((entry) => passesChip(entry, "unused")).length,
    invalid: held.filter((entry) => passesChip(entry, "invalid")).length,
  };
}

export const JUMP_LIMIT = 12;

/**
 * The rows the quick jump offers for `text`: those whose name holds it, the
 * names that start with it first, then by name; at most {@link JUMP_LIMIT}.
 */
export function jumpResults<Item extends OutlineItem>(
  items: readonly Item[],
  text: string,
): Item[] {
  const wanted = text.trim().toLowerCase();
  const starts = (item: Item) => item.label.toLowerCase().startsWith(wanted);
  return items
    .filter((item) => matchesText(item.label, wanted))
    .sort(
      (a, b) =>
        Number(starts(b)) - Number(starts(a)) || a.label.localeCompare(b.label),
    )
    .slice(0, JUMP_LIMIT);
}

/** How the outline orders the compositions of a group: by name, or the most used first. */
export type OutlineSort = "name" | "usage";

export const OUTLINE_SORTS: readonly OutlineSort[] = ["name", "usage"];

/** The size past which a group of compositions starts folded. */
export const GROUP_FOLD_ABOVE = 8;

/** `items` in `sort` order; by usage, ties by name. */
export function sortedRows(
  items: readonly OutlineComposition[],
  sort: OutlineSort,
): OutlineComposition[] {
  const byName = (a: OutlineComposition, b: OutlineComposition) =>
    a.label.localeCompare(b.label);
  return [...items].sort(
    sort === "usage" ? (a, b) => b.used - a.used || byName(a, b) : byName,
  );
}

/** One piece of a name: the part the search matches, or a part around it. */
export interface NameSegment {
  text: string;
  isMatch: boolean;
}

/** `label` cut around the first part that matches the trimmed `text`, ignoring case; no match leaves it whole. */
export function highlightSegments(label: string, text: string): NameSegment[] {
  const wanted = text.trim().toLowerCase();
  const at = wanted ? label.toLowerCase().indexOf(wanted) : -1;
  if (at < 0) return [{ text: label, isMatch: false }];
  return [
    { text: label.slice(0, at), isMatch: false },
    { text: label.slice(at, at + wanted.length), isMatch: true },
    { text: label.slice(at + wanted.length), isMatch: false },
  ].filter((segment) => segment.text !== "");
}
