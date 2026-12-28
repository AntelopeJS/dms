import type { LiveChild } from "../types";
import type { MockupExtensionMenu, MockupSpecPage } from "./model";

/** The segment before a module's own page ids: `modules.<module>.<page>`. */
export const MODULE_PAGE_PREFIX = "modules.";

/** The section of the real dashboard's menu that holds the pages of the DMS itself. */
const SETTINGS_PREFIX = "settings.";

/**
 * The module a page id names: the one after `modules.` for a registered
 * module page, else the first segment, where a spec writes `module.page`.
 */
export function targetModule(id: string): string {
  const segments = id.split(".");
  const named = id.startsWith(MODULE_PAGE_PREFIX) ? segments[1] : segments[0];
  return named || id;
}

/**
 * Where the menu lists an extended page: the Settings section for a page of
 * `settings.`, the module's root for a page of `modules.<module>.`, listed or
 * not, or whose first segment is a listed module's id, else the app's own menu.
 */
export function extensionMenu(
  target: string,
  moduleIds: ReadonlySet<string>,
): MockupExtensionMenu {
  if (target.startsWith(SETTINGS_PREFIX)) return "settings";
  const module = targetModule(target);
  const isRegistered = target.startsWith(MODULE_PAGE_PREFIX);
  return isRegistered || moduleIds.has(module) ? { module } : "app";
}

/** The module whose root lists an extended page; none for a page of the app's menu or of Settings. */
export function menuModule(menu: MockupExtensionMenu): string | undefined {
  return menu === "app" || menu === "settings" ? undefined : menu.module;
}

/** What orders the pages that extend one target. */
type ExtensionOrdered = Pick<
  MockupSpecPage,
  "id" | "before" | "after" | "order"
>;

/** The pages that extend one target, in the order their blocks are drawn: around the target's own blocks, as `.before` and `.after` anchor them, or after them. */
export interface ExtensionGroups<Page extends ExtensionOrdered> {
  before: Page[];
  after: Page[];
  /** The pages with no anchor, appended after the target's own blocks. */
  end: Page[];
}

function byPlacement(left: ExtensionOrdered, right: ExtensionOrdered): number {
  const order = (left.order ?? 0) - (right.order ?? 0);
  if (order !== 0) return order;
  if (left.id === right.id) return 0;
  return left.id < right.id ? -1 : 1;
}

/**
 * Sorts the pages that extend one target, given in spec order, into the
 * groups a `RegisterPageExtension` class lands in: those with a `before`
 * anchor, those with an `after` anchor and those with none. Within a group,
 * the lower `order` goes first (a missing one is 0), then the lower page id,
 * then the earlier in the spec.
 */
export function extensionOrder<Page extends ExtensionOrdered>(
  pages: readonly Page[],
): ExtensionGroups<Page> {
  const sorted = (members: Page[]): Page[] => members.toSorted(byPlacement);
  return {
    before: sorted(pages.filter((page) => page.before !== undefined)),
    after: sorted(
      pages.filter(
        (page) => page.before === undefined && page.after !== undefined,
      ),
    ),
    end: sorted(
      pages.filter(
        (page) => page.before === undefined && page.after === undefined,
      ),
    ),
  };
}

/** What a target page's blocks are drawn from: the keys of its own blocks, in order, and the children of each. */
export interface ExtensionTarget {
  components: readonly LiveChild[];
}

/**
 * One place of a target's drawing: an extending page's blocks, or a real
 * block with what is drawn among its own children.
 */
export type ExtensionSlot<Page extends ExtensionOrdered> =
  | { kind: "page"; page: Page }
  | { kind: "block"; block: LiveChild; slots: ExtensionSlot<Page>[] };

/** An anchor the target has no block for, and the anchors it does have in that place. */
export interface UnknownAnchor<Page extends ExtensionOrdered> {
  page: Page;
  side: "before" | "after";
  anchor: string;
  /** The anchors the target offers where the walk of `anchor` stopped, dotted: its own block keys, or the children of the block `anchor` reached. */
  known: string[];
}

/** What the target page draws with its extensions in: its slots, in the order the real page serves them. */
export interface ExtensionPlan<Page extends ExtensionOrdered> {
  slots: ExtensionSlot<Page>[];
  /** The pages whose anchor the target lacks: they sit at the end of `slots`. */
  unknown: UnknownAnchor<Page>[];
}

/** The blocks of `level` the page declares: an anchor names one of those, never one another module injected. */
function declaredBlocks(level: readonly LiveChild[]): LiveChild[] {
  return level.filter((block) => block.injected !== true);
}

/** The block `path` names among the declared blocks of `blocks`, the dotted ids of a block and its declared descendants, or the declared siblings the walk stopped at. */
function walkAnchor(
  blocks: readonly LiveChild[],
  path: readonly string[],
): { found: true } | { found: false; known: string[] } {
  let level = declaredBlocks(blocks);
  const reached: string[] = [];
  for (const id of path) {
    const block = level.find((sibling) => sibling.id === id);
    if (!block) {
      return {
        found: false,
        known: level.map((sibling) => [...reached, sibling.id].join(".")),
      };
    }
    reached.push(id);
    level = declaredBlocks(block.children ?? []);
  }
  return { found: true };
}

interface Spot<Page extends ExtensionOrdered> {
  before: Page[];
  after: Page[];
}

/**
 * How the target page draws once the pages that extend it are installed,
 * mirroring `assembleLayoutComponents` of the runtime: around each of its
 * own blocks, the pages anchored `before` it, the block, the pages anchored
 * `after` it; a dotted anchor lands around that child inside its block; a page
 * with no anchor goes after the last block. An anchor names a block the target
 * declares, as the runtime resolves it, so never one another module's
 * extension injected into the target: a page whose anchor the target declares
 * no block for goes after the last block too, and is listed in `unknown`. The
 * pages sit next to their anchor, inside whatever other modules inject at the
 * same place; among themselves they go by {@link extensionOrder}'s tie-break. A
 * target the project does not register draws the extending pages alone, before
 * group, after group, then the rest.
 */
export function planExtensions<Page extends ExtensionOrdered>(
  target: ExtensionTarget | undefined,
  pages: readonly Page[],
): ExtensionPlan<Page> {
  const pageSlot = (page: Page): ExtensionSlot<Page> => ({
    kind: "page",
    page,
  });
  if (!target) {
    const { before, after, end } = extensionOrder(pages);
    return {
      slots: [...before, ...after, ...end].map(pageSlot),
      unknown: [],
    };
  }
  const spots = new Map<string, Spot<Page>>();
  const end: Page[] = [];
  const unknown: UnknownAnchor<Page>[] = [];
  for (const page of pages.toSorted(byPlacement)) {
    const side = page.before === undefined ? "after" : "before";
    const anchor = page.before ?? page.after;
    if (anchor === undefined) {
      end.push(page);
      continue;
    }
    const walked = walkAnchor(target.components, anchor.split("."));
    if (!walked.found) {
      end.push(page);
      unknown.push({ page, side, anchor, known: walked.known });
      continue;
    }
    const spot = spots.get(anchor) ?? { before: [], after: [] };
    spot[side].push(page);
    spots.set(anchor, spot);
  }
  const around = (
    block: LiveChild,
    path: readonly string[],
  ): ExtensionSlot<Page>[] => {
    const spot = spots.get(path.join("."));
    return [
      ...(spot?.before ?? []).map(pageSlot),
      {
        kind: "block",
        block,
        slots: (block.children ?? []).flatMap((child) =>
          around(child, [...path, child.id]),
        ),
      },
      ...(spot?.after ?? []).map(pageSlot),
    ];
  };
  return {
    slots: [
      ...target.components.flatMap((block) => around(block, [block.id])),
      ...end.map(pageSlot),
    ],
    unknown,
  };
}
