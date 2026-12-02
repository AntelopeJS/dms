import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { type AtomName, atomKey } from "./designComponents";
import { isJsonObject } from "./json";
import {
  nodePointer,
  pageHeaderActions,
  type MockupSpecDocument,
  type MockupSpecNode,
} from "./mockupSpec";

/** One place of the mockup that renders an atom variant. */
export interface AtomUsage {
  atom: AtomName;
  variant: string;
  page: string;
  pageTitle: string;
  block: string;
  /** The type of that block (`TableView`, `KpiCard`…); none for a page header button. */
  blockType?: string;
  /** The spec pointer of the block, where a note about the atom is pinned; none for a page header button. */
  pointer?: string;
}

type Found = Pick<AtomUsage, "atom" | "variant">;

function badgeTones(columns: JsonValue | undefined): Found[] {
  if (!isJsonObject(columns)) return [];
  return Object.values(columns).flatMap((column) => {
    const display = isJsonObject(column) ? column.display : undefined;
    if (!isJsonObject(display) || display.kind !== "badge") return [];
    const items = Array.isArray(display.items) ? display.items : [];
    return items.flatMap((item) =>
      isJsonObject(item) && isString(item.tone)
        ? [{ atom: "status" as const, variant: item.tone }]
        : [],
    );
  });
}

/**
 * The atoms a block renders, as far as its spec says: a table renders its
 * table, its search field, its tabs and one status per badge value; a KPI
 * block its KPI card; a chart its card; row actions a discreet button. A
 * custom component or a sketch renders no public atom.
 */
function atomsOf(node: MockupSpecNode): Found[] {
  const options = node.options ?? {};
  switch (node.type) {
    case "KpiCard":
      return [{ atom: "kpi", variant: "default" }];
    case "ChartCard":
      return [{ atom: "card", variant: "default" }];
    case "TableView":
      return [
        { atom: "table", variant: "default" },
        { atom: "input", variant: "search" },
        ...(options.tabsFrom
          ? [{ atom: "tabs" as const, variant: "table" }]
          : []),
        ...(isJsonObject(options.rowActions)
          ? Object.keys(options.rowActions).map(() => ({
              atom: "button" as const,
              variant: "neutral-ghost",
            }))
          : []),
        ...badgeTones(options.columns),
      ];
    case "ResourceForm":
      return [{ atom: "card", variant: "default" }];
    default:
      return [];
  }
}

/** Every atom variant the mockup renders, with the page and block it is in. */
export function mockupAtomUsages(spec: MockupSpecDocument): AtomUsage[] {
  const usages: AtomUsage[] = [];
  spec.pages.forEach((page, index) => {
    const at = { page: page.id, pageTitle: page.title };
    for (const action of pageHeaderActions(page)) {
      const variant = `${action.color ?? "primary"}-${action.variant ?? "default"}`;
      usages.push({ atom: "button", variant, ...at, block: "" });
    }
    const walk = (nodes: readonly MockupSpecNode[], steps: number[]): void => {
      nodes.forEach((node, step) => {
        const pointer = nodePointer({ page: index, steps: [...steps, step] });
        for (const found of atomsOf(node)) {
          const block = node.id ?? "";
          usages.push({
            ...found,
            ...at,
            block,
            blockType: node.type,
            pointer,
          });
        }
        walk(node.children ?? [], [...steps, step]);
      });
    };
    walk(page.tree, []);
  });
  return usages;
}

/** The usages of each atom variant, by `atomKey`. */
export function usagesByKey(
  usages: readonly AtomUsage[],
): Map<string, AtomUsage[]> {
  const byKey = new Map<string, AtomUsage[]>();
  for (const usage of usages) {
    const key = atomKey(usage.atom, usage.variant);
    byKey.set(key, [...(byKey.get(key) ?? []), usage]);
  }
  return byKey;
}
