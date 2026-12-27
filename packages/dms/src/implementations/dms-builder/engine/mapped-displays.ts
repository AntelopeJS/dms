import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import type {
  BlockNode,
  ColumnDisplay,
  ColumnPresentation,
} from "@antelopejs/interface-dms-builder";
import { badgeTabs } from "@antelopejs/interface-dms/base/internal/column-badges";
import { ts } from "ts-morph";
import { buildPageBlocks } from "./block-tree";
import { displayOfDataType } from "./column-display";
import { presentationOf } from "./column-presentation";
import { isString } from "./scalar-guards";
import { isPlainObject } from "./plain-object";
import { TABLE_BLOCK } from "./map-resources-pages";
import { buildPageStructure } from "./page-structure";
import type { ResourceRecord } from "./resource-index";
import { buildResourceStructure } from "./resource-structure";
import { type PageRecord, joinSlug } from "./scan";
import {
  findCategoryRecord,
  findPageRecord,
  listPageRecords,
} from "./source-index";

/** The name a property's text spells: the value of a quoted name, any other as it is. */
export function propertyName(text: string): string {
  const scanner = ts.createScanner(
    ts.ScriptTarget.ESNext,
    true,
    ts.LanguageVariant.Standard,
    text,
  );
  return scanner.scan() === ts.SyntaxKind.StringLiteral
    ? scanner.getTokenValue()
    : text;
}

/** The id a mapping gives the page of a relation: its schema's folder and its own. */
function pageNameOf(record: ResourceRecord): string {
  const folder = path.dirname(record.databaseFile);
  return path
    .relative(path.dirname(path.dirname(folder)), folder)
    .split(path.sep)
    .join("-");
}

/** Whether a page holds the TableView block a mapping writes, bound to the resource `ref`. */
function showsTable(page: PageRecord, ref: string): boolean {
  return buildPageBlocks(page).some(
    (block) =>
      block.name === TABLE_BLOCK &&
      block.type === "TableView" &&
      block.controller === ref,
  );
}

/** The page of a resource's table outside the connection's category, one that kept the id a mapping gives it first. */
function pageElsewhere(record: ResourceRecord): PageRecord | undefined {
  const name = pageNameOf(record);
  const pages = listPageRecords();
  return [
    ...pages.filter((page) => page.id === name),
    ...pages.filter((page) => page.id !== name),
  ].find((page) => showsTable(page, record.ref));
}

/** The page of a mapped relation's TableView, when the connection's category holds it. */
export function categoryPageOf(
  connection: string,
  record: ResourceRecord,
): PageRecord | undefined {
  const category = findCategoryRecord(`pages.${connection}`);
  return (
    category && findPageRecord(joinSlug(category.fullSlug, pageNameOf(record)))
  );
}

/** The page of a mapped relation's TableView: in the connection's category, else wherever the menu has it. */
export function pageOf(
  connection: string,
  record: ResourceRecord,
): PageRecord | undefined {
  const isServed = record.routes === undefined || record.routes.length > 0;
  return (
    categoryPageOf(connection, record) ??
    (isServed ? pageElsewhere(record) : undefined)
  );
}

/** What a mapped relation's controller holds for each column: how it is drawn, and its label. */
export interface CurrentColumns {
  displays: Map<string, ColumnDisplay>;
  labels: Map<string, string>;
  /** How the TableView presents each column: its cell display, group, width and help. */
  presentations: Map<string, ColumnPresentation>;
}

/** The display of each column of a mapped relation's controller that has one, and every label. */
export function currentColumns(record: ResourceRecord): CurrentColumns {
  const structure = buildResourceStructure(record.ref);
  const displays = new Map<string, ColumnDisplay>();
  const labels = new Map<string, string>();
  const presentations = new Map<string, ColumnPresentation>();
  for (const field of structure.ok ? structure.data.fields : []) {
    const name = propertyName(field.name);
    presentations.set(name, presentationOf(field));
    if (field.label !== undefined) {
      labels.set(name, field.label);
    }
    const display = displayOfDataType(field.dataType);
    if (display) {
      displays.set(name, display);
    }
  }
  return { displays, labels, presentations };
}

/** The options of the TableView a mapping wrote on a page, as the page holds them. */
export function tableConfigOf(
  page: PageRecord | undefined,
): BlockNode["config"] {
  const structure = page && buildPageStructure(page.ref);
  return structure?.ok
    ? structure.data.blocks.find((block) => block.name === TABLE_BLOCK)?.config
    : undefined;
}

/** The label of the "all" tab a mapping wrote at the head of `tabs`, before tabs were read from the rows. */
const LEGACY_ALL_TAB_LABEL = "All";

/**
 * The column whose values the tabs of the page's TableView were written from: the badge column its
 * `tabsFrom` reads, or, on a page a mapping wrote before tabs were read from the rows, the badge
 * column its `tabs` list the items of. Tabs edited by hand are not the mapping's, so no column is
 * answered for them.
 */
export function tabsColumnOf(
  page: PageRecord | undefined,
  displays: ReadonlyMap<string, ColumnDisplay>,
): string | undefined {
  const config = tableConfigOf(page);
  const tabsFrom = config?.tabsFrom;
  if (isPlainObject(tabsFrom) && isString(tabsFrom.column)) {
    return displays.get(tabsFrom.column)?.kind === "badge"
      ? tabsFrom.column
      : undefined;
  }
  const stored = config?.tabs;
  return [...displays].find(
    ([column, display]) =>
      display.kind === "badge" &&
      isDeepStrictEqual(stored, [
        { id: "all", label: LEGACY_ALL_TAB_LABEL },
        ...badgeTabs(column, display.items),
      ]),
  )?.[0];
}
