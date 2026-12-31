import { isString } from "../../../../dms-core/app/utils/type-check";
import {
  blockCardId,
  cardUsages,
  compositionCardId,
  type CanvasLane,
  type ComponentCard,
} from "./designComposition";
import type { MockupAnnotation } from "./mockupAnnotations";
import {
  compositionPlaces,
  eachNode,
  mockupAtomUsages,
} from "./mockupAtomUsage";
import { columnIcon, type ExplorerTable } from "./mockupSchema";
import type { MockupSpecDocument, MockupSpecNode } from "./mockupSpec";

/** The most results the recent list holds. */
export const MOCKUP_SEARCH_RECENT_LIMIT = 6;

/** The most "Used in" rows one term lists. */
export const MOCKUP_SEARCH_USED_IN_LIMIT = 10;

/** The longest a comment's text reads in a result. */
const COMMENT_LABEL_LENGTH = 80;

/** Where a result takes the person to, and selects. */
export type MockupSearchTarget =
  | { kind: "page"; page: string }
  | { kind: "block"; page: string; pointer: string }
  | { kind: "component"; card: string }
  | { kind: "usedIn"; page: string; pointer?: string }
  | { kind: "table"; table: string; column?: string }
  | { kind: "comment"; page: string; note: string };

export type MockupSearchKind = MockupSearchTarget["kind"];

type TargetOf<Kind extends MockupSearchKind> = Extract<
  MockupSearchTarget,
  { kind: Kind }
>;

/** One entry per kind of target: what a table indexed by the kinds holds. */
export type MockupSearchByKind<Result> = {
  [Kind in MockupSearchKind]: (target: TargetOf<Kind>) => Result;
};

/** Runs the entry of `table` that the kind of `target` names. */
export function byMockupSearchKind<Result>(
  table: MockupSearchByKind<Result>,
  target: MockupSearchTarget,
): Result {
  switch (target.kind) {
    case "page":
      return table.page(target);
    case "block":
      return table.block(target);
    case "component":
      return table.component(target);
    case "usedIn":
      return table.usedIn(target);
    case "table":
      return table.table(target);
    case "comment":
      return table.comment(target);
  }
}

const TARGET_KEYS: MockupSearchByKind<string> = {
  page: ({ page }) => `page:${page}`,
  block: ({ page, pointer }) => `block:${page}:${pointer}`,
  component: ({ card }) => `component:${card}`,
  usedIn: ({ page, pointer }) => `usedIn:${page}:${pointer ?? ""}`,
  table: ({ table, column }) => `table:${table}:${column ?? ""}`,
  comment: ({ page, note }) => `comment:${page}:${note}`,
};

/** What tells a target from another: two targets are the same place when their keys are. */
export function mockupSearchTargetKey(target: MockupSearchTarget): string {
  return byMockupSearchKind(TARGET_KEYS, target);
}

/** The groups of results, in the order they list in; `recent` lists alone, before `pages`, while the term is empty. */
export type MockupSearchGroupId =
  | "recent"
  | "pages"
  | "blocks"
  | "components"
  | "usedIn"
  | "tables"
  | "comments";

/** A place that uses a component: a page, and the first block on it that does. */
export interface MockupSearchPlace {
  page: string;
  pageTitle: string;
  pointer?: string;
}

export interface MockupSearchEntry {
  id: string;
  group: MockupSearchGroupId;
  label: string;
  suffix?: string;
  icon: string;
  /** Text the search reads and the result never shows. */
  searchText?: string;
  target: MockupSearchTarget;
  /** The pages that use the component, for a component. */
  places?: readonly MockupSearchPlace[];
}

/** What the index names with words of the interface's language. */
export interface MockupSearchLabels {
  /** A text of the spec as the viewer shows it: an i18n key read in the interface's language. */
  localize: (text: string) => string;
  /** The kind of a component, by the lane of its card; a named composition is `composition`. */
  componentKind: (kind: CanvasLane | "composition") => string;
  table: string;
}

/** The plain inputs the index is built from. */
export interface MockupSearchSource {
  /** The pages on screen, with the titles the viewer shows. */
  pages: readonly { id: string; title: string }[];
  spec: MockupSpecDocument | undefined;
  /** The name of a block type as the catalog shows it. */
  blockName: (type: string) => string | undefined;
  /** The cards of the Design system canvas. */
  cards: readonly ComponentCard[];
  cardTitle: (card: ComponentCard) => string;
  /** The names of the project's compositions. */
  compositions: readonly string[];
  tables: readonly ExplorerTable[];
  notes: readonly MockupAnnotation[];
  labels: MockupSearchLabels;
  /** Whether the results on a page are listed, while one space is shown; without it, every page's are. */
  inSpace?: (page: string) => boolean;
}

const LABEL_OPTIONS = ["title", "label", "caption"] as const;

function nodeLabel(node: MockupSpecNode): string | undefined {
  for (const option of LABEL_OPTIONS) {
    const value = node.options?.[option];
    if (isString(value) && value.trim() !== "") return value;
  }
  return undefined;
}

function pageEntries({
  pages,
  inSpace,
}: MockupSearchSource): MockupSearchEntry[] {
  return pages
    .filter(({ id }) => inSpace?.(id) !== false)
    .map(({ id, title }) => ({
      id: `pages:${id}`,
      group: "pages",
      label: title,
      suffix: `/${id}`,
      icon: "i-ph-file-text",
      target: { kind: "page", page: id },
    }));
}

function blockEntries(source: MockupSearchSource): MockupSearchEntry[] {
  const { spec, labels, cards } = source;
  if (!spec) return [];
  const titles = new Map(source.pages.map(({ id, title }) => [id, title]));
  const icons = new Map(cards.map(({ id, icon }) => [id, icon]));
  const entries: MockupSearchEntry[] = [];
  eachNode(spec, (node, pointer, page) => {
    const label = nodeLabel(node);
    if (label === undefined || node.type === undefined) return;
    if (source.inSpace?.(page.id) === false) return;
    const typeName = source.blockName(node.type) ?? node.type;
    entries.push({
      id: `blocks:${page.id}:${pointer}`,
      group: "blocks",
      label: labels.localize(label),
      suffix: `${titles.get(page.id) ?? page.title} · ${typeName}`,
      icon: icons.get(blockCardId(node.type)) ?? "i-ph-cube",
      searchText: [typeName, node.type, node.id].filter(isString).join(" "),
      target: { kind: "block", page: page.id, pointer },
    });
  });
  return entries;
}

/** The first of `places` on each page the search lists, with the title the viewer shows of it. */
function firstPerPage(
  places: readonly MockupSearchPlace[],
  titles: ReadonlyMap<string, string>,
  inSpace: MockupSearchSource["inSpace"],
): MockupSearchPlace[] {
  const byPage = new Map<string, MockupSearchPlace>();
  for (const place of places) {
    if (inSpace?.(place.page) === false) continue;
    const pageTitle = titles.get(place.page) ?? place.pageTitle;
    if (!byPage.has(place.page))
      byPage.set(place.page, { ...place, pageTitle });
  }
  return [...byPage.values()];
}

function componentEntries(source: MockupSearchSource): MockupSearchEntry[] {
  const { spec, labels } = source;
  const titles = new Map(source.pages.map(({ id, title }) => [id, title]));
  const usages = spec ? mockupAtomUsages(spec) : [];
  const cards = source.cards.filter((card) => card.lane !== "project");
  const fromCards = cards.map((card): MockupSearchEntry => {
    const places = cardUsages(card, usages).flatMap((usage) =>
      usage.kind === "mockup"
        ? [
            {
              page: usage.page,
              pageTitle: usage.pageTitle,
              ...(usage.pointer !== undefined && { pointer: usage.pointer }),
            },
          ]
        : [],
    );
    return {
      id: `components:${card.id}`,
      group: "components",
      label: source.cardTitle(card),
      suffix: labels.componentKind(card.lane),
      icon: card.icon,
      searchText: [card.source, card.description].filter(isString).join(" "),
      target: { kind: "component", card: card.id },
      places: firstPerPage(places, titles, source.inSpace),
    };
  });
  const fromCompositions = source.compositions.map(
    (name): MockupSearchEntry => ({
      id: `components:${compositionCardId(name)}`,
      group: "components",
      label: name,
      suffix: labels.componentKind("composition"),
      icon: "i-ph-stack",
      target: { kind: "component", card: compositionCardId(name) },
      places: firstPerPage(
        spec ? compositionPlaces(spec, name) : [],
        titles,
        source.inSpace,
      ),
    }),
  );
  return [...fromCards, ...fromCompositions];
}

function tableEntries({ tables, labels }: MockupSearchSource) {
  return tables.flatMap((table): MockupSearchEntry[] => [
    {
      id: `tables:${table.name}`,
      group: "tables",
      label: table.name,
      suffix: labels.table,
      icon: "i-ph-table",
      target: { kind: "table", table: table.name },
    },
    ...table.columns.map((column): MockupSearchEntry => ({
      id: `tables:${table.name}.${column.name}`,
      group: "tables",
      label: column.name,
      suffix: `${table.name} · ${column.type}`,
      icon: columnIcon(column),
      target: { kind: "table", table: table.name, column: column.name },
    })),
  ]);
}

function commentEntries(source: MockupSearchSource): MockupSearchEntry[] {
  const titles = new Map(source.pages.map(({ id, title }) => [id, title]));
  return source.notes.flatMap((note): MockupSearchEntry[] => {
    if (note.status !== "open" || note.page === undefined) return [];
    if (source.inSpace?.(note.page) === false) return [];
    const text = note.text.trim();
    const label =
      text.length > COMMENT_LABEL_LENGTH
        ? `${text.slice(0, COMMENT_LABEL_LENGTH)}…`
        : text;
    return [
      {
        id: `comments:${note.id}`,
        group: "comments",
        label,
        suffix: titles.get(note.page) ?? note.page,
        icon: "i-ph-chat-circle-text",
        searchText: text,
        target: { kind: "comment", page: note.page, note: note.id },
      },
    ];
  });
}

/**
 * Every result the search can list, but "Used in" rows, which depend on the
 * term: the pages by title and address, the labelled blocks of the spec, the
 * Design system's components and the project's compositions, the tables and
 * their columns, and the notes still open. Fixture rows, design tokens and
 * other mockups are not searchable.
 */
export function mockupSearchIndex(
  source: MockupSearchSource,
): MockupSearchEntry[] {
  return [
    ...pageEntries(source),
    ...blockEntries(source),
    ...componentEntries(source),
    ...tableEntries(source),
    ...commentEntries(source),
  ];
}

/** `text` lowercased and without accents, the form a term is compared in. */
export function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * The "Used in" rows of a term: for each component whose name holds it, one
 * row per page that uses the component, pointing at the first block on that
 * page that does. None for an empty term.
 */
export function mockupUsedIn(
  term: string,
  entries: readonly MockupSearchEntry[],
): MockupSearchEntry[] {
  const wanted = plain(term.trim());
  if (wanted === "") return [];
  return entries
    .filter(
      (entry) =>
        entry.group === "components" && plain(entry.label).includes(wanted),
    )
    .flatMap((entry) =>
      (entry.places ?? []).map(
        ({ page, pageTitle, pointer }): MockupSearchEntry => ({
          id: `usedIn:${entry.id}:${page}`,
          group: "usedIn",
          label: pageTitle,
          suffix: entry.label,
          icon: entry.icon,
          target: {
            kind: "usedIn",
            page,
            ...(pointer !== undefined && { pointer }),
          },
        }),
      ),
    )
    .slice(0, MOCKUP_SEARCH_USED_IN_LIMIT);
}

/** `list` with `target` first, and the earlier copy of it dropped, down to the limit. */
export function recordRecentTarget(
  list: readonly MockupSearchTarget[],
  target: MockupSearchTarget,
): MockupSearchTarget[] {
  const key = mockupSearchTargetKey(target);
  return [
    target,
    ...list.filter((entry) => mockupSearchTargetKey(entry) !== key),
  ].slice(0, MOCKUP_SEARCH_RECENT_LIMIT);
}

const RECENT_KINDS: ReadonlySet<MockupSearchKind> = new Set([
  "page",
  "component",
  "table",
]);

/** The entries of the targets last opened, newest first, as the index names them now: a page or a table that is gone has none. */
function recentEntries(
  recents: readonly MockupSearchTarget[],
  entries: readonly MockupSearchEntry[],
): MockupSearchEntry[] {
  const byKey = new Map(
    entries.map((entry) => [mockupSearchTargetKey(entry.target), entry]),
  );
  return recents.flatMap((target) => {
    const entry = RECENT_KINDS.has(target.kind)
      ? byKey.get(mockupSearchTargetKey(target))
      : undefined;
    return entry
      ? [{ ...entry, id: `recent:${entry.id}`, group: "recent" }]
      : [];
  });
}

/** A group of results. */
export interface MockupSearchGroup {
  id: MockupSearchGroupId;
  entries: readonly MockupSearchEntry[];
}

/**
 * The groups the search lists. With no term: what was opened last in this
 * mockup, then every page. With one: the pages, blocks, components, the
 * pages that use a component the term names, the tables and the comments;
 * the search's own filter narrows each to the term.
 */
export function mockupSearchGroups(
  entries: readonly MockupSearchEntry[],
  recents: readonly MockupSearchTarget[],
  term: string,
): MockupSearchGroup[] {
  const of = (group: MockupSearchGroupId) =>
    entries.filter((entry) => entry.group === group);
  const groups: MockupSearchGroup[] =
    term.trim() === ""
      ? [
          { id: "recent", entries: recentEntries(recents, entries) },
          { id: "pages", entries: of("pages") },
        ]
      : [
          { id: "pages", entries: of("pages") },
          { id: "blocks", entries: of("blocks") },
          { id: "components", entries: of("components") },
          { id: "usedIn", entries: mockupUsedIn(term, entries) },
          { id: "tables", entries: of("tables") },
          { id: "comments", entries: of("comments") },
        ];
  return groups.filter((group) => group.entries.length > 0);
}

/** Whether `value` is a target of the recent list, as it was stored: a page, a component or a table. */
export function isRecentTarget(value: unknown): value is MockupSearchTarget {
  if (typeof value !== "object" || value === null) return false;
  if (!("kind" in value)) return false;
  switch (value.kind) {
    case "page":
      return "page" in value && isString(value.page);
    case "component":
      return "card" in value && isString(value.card);
    case "table":
      return (
        "table" in value &&
        isString(value.table) &&
        (!("column" in value) || value.column === undefined)
      );
    default:
      return false;
  }
}
