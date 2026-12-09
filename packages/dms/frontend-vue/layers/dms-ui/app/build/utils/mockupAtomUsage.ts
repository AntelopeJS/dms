import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { z } from "zod";
import { type AtomName, atomKey } from "./designComponents";
import { isJsonObject } from "./json";
import type { MockupAnnotationDraft } from "./mockupAnnotations";
import {
  builtByOf,
  COMPOSITION_TYPE,
  linkedComponentOf,
} from "./mockupComponents";
import {
  MOCKUP_SKETCH_TYPE,
  nodePointer,
  pageHeaderActions,
  type MockupSpecDocument,
  type MockupSpecNode,
  type MockupSpecPage,
} from "./mockupSpec";
import type { ProjectComposition } from "./projectCompositions";

interface UsageBase {
  atom: AtomName;
  variant: string;
}

/** One place of the mockup that renders an atom variant. */
export interface MockupAtomUsage extends UsageBase {
  kind: "mockup";
  page: string;
  pageTitle: string;
  block: string;
  /** The type of that block (`TableView`, `KpiCard`…); none for a page header button. */
  blockType?: string;
  /** The spec pointer of the block, where a note about the atom is pinned; none for a page header button. */
  pointer?: string;
}

/** One instance of an atom variant in a `.vue` template of the project's own code. */
export interface CodeAtomUsage extends UsageBase {
  kind: "code";
  /** The file, relative to the project root. */
  file: string;
  line: number;
}

/** Where an atom variant is used: a place of the mockup, or a line of the project's code, whose `variant` reads `?` in a part bound to an expression. */
export type AtomUsage = MockupAtomUsage | CodeAtomUsage;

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

function eachNode(
  spec: MockupSpecDocument,
  visit: (node: MockupSpecNode, pointer: string, page: MockupSpecPage) => void,
): void {
  spec.pages.forEach((page, index) => {
    const walk = (nodes: readonly MockupSpecNode[], steps: number[]): void => {
      nodes.forEach((node, step) => {
        const at = [...steps, step];
        visit(node, nodePointer({ page: index, steps: at }), page);
        walk(node.children ?? [], at);
      });
    };
    walk(page.tree, []);
  });
}

/** Every atom variant the mockup renders, with the page and block it is in. */
export function mockupAtomUsages(spec: MockupSpecDocument): MockupAtomUsage[] {
  const usages: MockupAtomUsage[] = [];
  const placeOf = (page: MockupSpecPage) => ({
    kind: "mockup" as const,
    page: page.id,
    pageTitle: page.title,
  });
  for (const page of spec.pages) {
    for (const action of pageHeaderActions(page)) {
      const variant = `${action.color ?? "primary"}-${action.variant ?? "default"}`;
      usages.push({ atom: "button", variant, ...placeOf(page), block: "" });
    }
  }
  eachNode(spec, (node, pointer, page) => {
    for (const found of atomsOf(node)) {
      usages.push({
        ...found,
        ...placeOf(page),
        block: node.id ?? "",
        blockType: node.type,
        pointer,
      });
    }
  });
  return usages;
}

/** A sketch of the mockup: a part drawn outside the design system, which a composition should replace. */
export interface MockupSketch {
  page: string;
  pageTitle: string;
  pointer: string;
  /** Its caption, else its id; none when it has neither. */
  label?: string;
}

/** Every sketch of the mockup's pages not yet converted into a reusable component, in page and tree order. */
export function mockupSketches(spec: MockupSpecDocument): MockupSketch[] {
  const sketches: MockupSketch[] = [];
  eachNode(spec, (node, pointer, page) => {
    if (node.type !== MOCKUP_SKETCH_TYPE || linkedComponentOf(node)) return;
    const caption = node.options?.caption;
    const label = isString(caption) && caption ? caption : node.id;
    sketches.push({
      page: page.id,
      pageTitle: page.title,
      pointer,
      ...(label && { label }),
    });
  });
  return sketches;
}

/** A Composition of the mockup that uses a named composition, or a sketch converted into it, and the custom component that builds it on the real page when it names one. */
export interface CompositionPlace {
  page: string;
  pageTitle: string;
  pointer: string;
  builtBy?: string;
}

/** Every Composition of the mockup's pages that uses the named composition `name`, and every sketch converted into it, in page and tree order. */
export function compositionPlaces(
  spec: MockupSpecDocument,
  name: string,
): CompositionPlace[] {
  const places: CompositionPlace[] = [];
  eachNode(spec, (node, pointer, page) => {
    const uses =
      node.type === COMPOSITION_TYPE
        ? node.options?.uses
        : linkedComponentOf(node);
    if (uses !== name) return;
    const builtBy = builtByOf(node);
    places.push({
      page: page.id,
      pageTitle: page.title,
      pointer,
      ...(builtBy && { builtBy }),
    });
  });
  return places;
}

/**
 * The project's compositions `listed`, and after them, as pending, each
 * component a sketch of `spec` was converted into that the list has not, so
 * a conversion shows before the server lists it.
 */
export function withConvertedSketches(
  listed: readonly ProjectComposition[],
  spec: MockupSpecDocument,
): readonly ProjectComposition[] {
  const names = new Set(listed.map(({ name }) => name));
  const pending: ProjectComposition[] = [];
  eachNode(spec, (node) => {
    const name = linkedComponentOf(node);
    if (!name || names.has(name)) return;
    names.add(name);
    pending.push({ name, props: {}, atoms: [], pending: true, usedIn: [] });
  });
  return pending.length ? [...listed, ...pending] : listed;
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

const CODE_ATOMS = [
  "button",
  "badge",
  "input",
  "card",
  "status",
  "segmented",
  "kpi",
] as const satisfies readonly AtomName[];

const codeUsagesAnswer = z.object({
  usages: z.array(
    z.object({
      atom: z.enum(CODE_ATOMS),
      variant: z.string().max(80),
      file: z.string().max(1024),
      line: z.number().int().nonnegative(),
    }),
  ),
});

/** The instances of public atoms `GET /api/mockup-design/usages` answered, or none from an answer of another shape. */
export function parseCodeUsages(answer: unknown): CodeAtomUsage[] {
  const parsed = codeUsagesAnswer.safeParse(answer);
  return parsed.success
    ? parsed.data.usages.map((usage) => ({ kind: "code", ...usage }))
    : [];
}

/** A request to the agent from the Components mode: what it is about, the text, and the usages it is about. */
export interface AgentRequest {
  subject: string;
  text: string;
  places: readonly AtomUsage[];
}

/**
 * The note that carries a request to the agent, pinned at the middle of the
 * first place of the mockup it is about, else of the first page (a place on
 * a page the spec no longer has included), and the title of that page; none
 * for a mockup with no page.
 */
export function requestNote(
  request: AgentRequest,
  spec: MockupSpecDocument,
): { draft: MockupAnnotationDraft; pageTitle: string } | undefined {
  const place = request.places.find(
    (usage): usage is MockupAtomUsage => usage.kind === "mockup",
  );
  const own = place && spec.pages.find((entry) => entry.id === place.page);
  const page = own ?? spec.pages[0];
  if (!page) return undefined;
  return {
    pageTitle: page.title,
    draft: {
      page: page.id,
      ...(own && place.pointer && { path: place.pointer }),
      offset: { x: 0.5, y: 0.5 },
      text: `${request.subject}: ${request.text}`,
    },
  };
}
