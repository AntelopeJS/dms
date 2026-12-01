import type { MockupExtensionMenu, MockupNode, MockupSpecPage } from "./model";
import { SKETCH_TYPE } from "./sketch";

/** The first segment of a page id that is a module's: where `module.page` ids start. */
function firstSegment(id: string): string {
  return id.split(".")[0] ?? id;
}

/** The section of the real dashboard's menu that holds the pages of the DMS itself. */
const SETTINGS_PREFIX = "settings.";

/**
 * Where the menu lists an extended page: the Settings section for a page of
 * `settings.`, the module's root for a page whose first segment is a listed
 * module's id, else the app's own menu.
 */
export function extensionMenu(
  target: string,
  moduleIds: ReadonlySet<string>,
): MockupExtensionMenu {
  if (target.startsWith(SETTINGS_PREFIX)) return "settings";
  const first = firstSegment(target);
  return moduleIds.has(first) ? { module: first } : "app";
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

/** The pages in the order their blocks are drawn: the `before` group, the target's own blocks at `own`, the `after` group, then the `end` group. */
export interface ExtensionLayout<Page extends ExtensionOrdered> {
  pages: Page[];
  /** How many of `pages` come before the target's own blocks. */
  own: number;
}

/** `groups` as one run of pages around the target's own blocks. */
export function extensionLayout<Page extends ExtensionOrdered>(
  groups: ExtensionGroups<Page>,
): ExtensionLayout<Page> {
  return {
    pages: [...groups.before, ...groups.after, ...groups.end],
    own: groups.before.length,
  };
}

const PLACEHOLDER_CSS =
  ".own{display:flex;align-items:center;gap:8px;padding:14px 16px;border:1px dashed var(--sketch-border);border-radius:var(--sketch-radius);background:var(--sketch-surface-muted);color:var(--sketch-text-muted)}.own code{font-family:ui-monospace,monospace;font-size:12px;color:var(--sketch-text-strong)}";
const PLACEHOLDER_HEIGHT = 80;
const PLACEHOLDER_OPENING = '<div class="own">';

/** Whether a sketch's `html` is the one {@link targetPlaceholder} draws. */
export function isTargetPlaceholderHtml(html: string | undefined): boolean {
  return (
    html?.startsWith(`${PLACEHOLDER_OPENING}<span>Blocks of</span>`) === true
  );
}

/**
 * The node that stands for the target page's own blocks among the extending
 * pages' blocks: a sketch the viewer draws and nothing in the spec holds, so
 * it is never selected, edited or commented.
 */
export function targetPlaceholder(target: string): MockupNode {
  return {
    type: SKETCH_TYPE,
    options: {
      html: `${PLACEHOLDER_OPENING}<span>Blocks of</span><code>${target}</code></div>`,
      css: PLACEHOLDER_CSS,
      height: PLACEHOLDER_HEIGHT,
    },
  };
}
