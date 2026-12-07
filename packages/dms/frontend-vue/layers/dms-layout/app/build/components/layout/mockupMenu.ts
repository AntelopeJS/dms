import type { NavigationMenuItem } from "@nuxt/ui";
import { stripQueryAndHash } from "#dms-core/app/utils/routePath";
import { isString } from "#dms-core/app/utils/type-check";
import type {
  PreviewNavigation,
  PreviewNavigationCategory,
  PreviewNavigationItem,
} from "#dms-ui/app/entries/utils/blockPreview";
import { DEFAULT_PAGE_ICON } from "../../../utils/dms-icons";

/** The menu slot drawing a mockup section's header. */
export const MOCKUP_SECTION_SLOT = "mockup-section";

/** The menu slot drawing a mockup page's row. */
export const MOCKUP_PAGE_SLOT = "mockup-page";

/** The menu slot drawing the placeholder row of a section with no page. */
const MOCKUP_EMPTY_SLOT = "mockup-empty";

const SECTION_ID_PREFIX = "mockup-section:";
const MODULE_SECTION_ID_PREFIX = "mockup-module-section:";
const EMPTY_ID_PREFIX = "mockup-empty:";
const PAGE_ID_PREFIX = "mockup-page:";

/** A mockup section's header: the default section's has no category. */
export interface MockupMenuSection {
  kind: "section";
  /** Its index among the navigation's sections, the default section being 0. */
  section: number;
  category?: PreviewNavigationCategory;
  /** Whether the section lists no page. */
  isEmpty: boolean;
}

/** A mockup page's row, at `index` in the section `section`. */
export interface MockupMenuPage {
  kind: "page";
  page: string;
  section: number;
  index: number;
  /** Whether it is the section's last page. */
  isLast: boolean;
}

export type MockupMenuEntry = MockupMenuSection | MockupMenuPage;

/**
 * A mockup's menu: the groups the sidebar draws, and what each entry of the
 * spec's own sections stands for, an empty section's placeholder standing
 * for its section. `footer` holds the sections whose category
 * has `placement: "footer"`, which the sidebar pins at its bottom, and
 * `groups` the others. The rows of a module are in `groups` alone: they are
 * read-only, so no entry stands for them.
 */
export interface MockupMenu {
  groups: NavigationMenuItem[][];
  footer: NavigationMenuItem[][];
  entries: ReadonlyMap<string, MockupMenuEntry>;
}

interface MockupMenuOptions {
  /** The default section's header: the real menu's title for its built-in Pages section. */
  defaultSection: string;
  /** The placeholder row of a section with no page. */
  emptySection: string;
  /** Resolves the i18n key a module category's title may be. */
  translate?: (title: string) => string;
  /** Picks the page `id`. */
  select: (id: string) => void;
}

/** The header of a mockup section: its category's title and icon, else the default section's title. */
function headerItem(
  id: string,
  category: PreviewNavigationCategory | undefined,
  defaultSection: string,
): NavigationMenuItem {
  return {
    id,
    type: "label",
    label: category?.title ?? defaultSection,
    icon: category?.icon,
    slot: MOCKUP_SECTION_SLOT,
    class: "group",
  };
}

/** A mockup page's row, which picks the page. */
function pageItem(
  id: string,
  item: PreviewNavigationItem,
  isActive: boolean,
  select: (id: string) => void,
): NavigationMenuItem {
  return {
    id,
    label: item.label,
    icon: item.icon ?? DEFAULT_PAGE_ICON,
    active: isActive,
    slot: MOCKUP_PAGE_SLOT,
    "aria-label": item.label,
    "aria-current": isActive ? "page" : undefined,
    "data-dms-preview-page": item.id,
    onSelect: () => select(item.id),
  };
}

/**
 * A read-only page's row, of a module: it picks the page like
 * a spec page's, but is no entry, so it is never dragged or edited.
 */
function readOnlyPageItem(
  item: PreviewNavigationItem,
  isActive: boolean,
  select: (id: string) => void,
): NavigationMenuItem {
  return {
    label: item.label,
    icon: item.icon ?? DEFAULT_PAGE_ICON,
    active: isActive,
    "aria-label": item.label,
    "aria-current": isActive ? "page" : undefined,
    "data-dms-preview-page": item.id,
    onSelect: () => select(item.id),
  };
}

/**
 * The sidebar's menu of a mockup, drawn after the app's own menu. While a
 * page of a module is current, the sidebar is inside that module, as the
 * dashboard draws it: the module's pages, read-only, the active one marked,
 * under a header per category the module registers, as its root's menu groups
 * them (one headerless group when it registers none), with the footer sections still pinned below, as the dashboard
 * keeps its footer entries there. Otherwise: the spec's own sections alone.
 * The dashboard's sidebar has no Settings entry, so neither do the pages of
 * Settings and the pages that extend one: the settings navigation and the
 * Overview list them. A section whose category has `placement: "footer"` is
 * in `footer`, not `groups`, with its entries and its section index; inside a
 * module only those sections are listed. A section is a label over its
 * pages, the default one (pages without category) under the real menu's
 * Pages header, and each page a row with its icon, the active one
 * highlighted. A section with no page is left out,
 * except while editing, when every category is listed, an empty one over a
 * placeholder row. The default section
 * is the root category: it shows only when it holds a page.
 */
export function mockupMenu(
  navigation: PreviewNavigation,
  options: MockupMenuOptions,
): MockupMenu {
  const entries = new Map<string, MockupMenuEntry>();
  const isEditable = navigation.editable === true;
  const groups: NavigationMenuItem[][] = [];
  const footer: NavigationMenuItem[][] = [];
  navigation.sections.forEach((section, index) => {
    const isFooter = section.category?.placement === "footer";
    if (navigation.module && !isFooter) return;
    const isEmpty = section.items.length === 0;
    const isListed = !isEmpty || (isEditable && section.category !== undefined);
    if (!isListed) return;
    const id = `${SECTION_ID_PREFIX}${index}`;
    const entry: MockupMenuSection = {
      kind: "section",
      section: index,
      category: section.category,
      isEmpty,
    };
    entries.set(id, entry);
    const group = [headerItem(id, section.category, options.defaultSection)];
    if (isEmpty) {
      const emptyId = `${EMPTY_ID_PREFIX}${index}`;
      entries.set(emptyId, entry);
      group.push({
        id: emptyId,
        type: "label",
        label: options.emptySection,
        slot: MOCKUP_EMPTY_SLOT,
      });
    }
    section.items.forEach((item, at) => {
      const pageId = `${PAGE_ID_PREFIX}${item.id}`;
      entries.set(pageId, {
        kind: "page",
        page: item.id,
        section: index,
        index: at,
        isLast: at === section.items.length - 1,
      });
      group.push(
        pageItem(pageId, item, item.id === navigation.active, options.select),
      );
    });
    (isFooter ? footer : groups).push(group);
  });
  if (navigation.module) {
    const rows = (items: readonly PreviewNavigationItem[]) =>
      items.map((item) =>
        readOnlyPageItem(item, item.id === navigation.active, options.select),
      );
    const { sections } = navigation.module;
    return {
      groups: sections
        ? sections.map(({ category, items }, at) => [
            ...(category
              ? [
                  {
                    ...headerItem(
                      `${MODULE_SECTION_ID_PREFIX}${at}`,
                      {
                        ...category,
                        title: (options.translate ?? String)(category.title),
                      },
                      options.defaultSection,
                    ),
                    slot: undefined,
                  },
                ]
              : []),
            ...rows(items),
          ])
        : [rows(navigation.module.items)],
      footer,
      entries,
    };
  }
  return { groups, footer, entries };
}

/** The path a menu entry links to, none for a section without a page. */
function routeOf(item: NavigationMenuItem): string | undefined {
  return isString(item.to) ? stripQueryAndHash(item.to) : undefined;
}

/** Whether `copied` holds the entry's route or its full id, which a page that extends it is named by. */
function isCopied(
  item: NavigationMenuItem,
  route: string | undefined,
  copied: ReadonlySet<string>,
): boolean {
  const fullId = isString(item.fullId) ? item.fullId : undefined;
  return (
    (route !== undefined && copied.has(route)) ||
    (fullId !== undefined && copied.has(fullId))
  );
}

function withoutRoutes(
  items: readonly NavigationMenuItem[],
  routes: ReadonlySet<string>,
): NavigationMenuItem[] {
  return items.flatMap((item) => {
    const route = routeOf(item);
    if (isCopied(item, route, routes)) return [];
    if (!item.children?.length) return [item];
    const children = withoutRoutes(item.children, routes);
    if (children.length === 0 && route === undefined) return [];
    return [{ ...item, children: children.length > 0 ? children : undefined }];
  });
}

/** The id of the section the real menu's Pages header and Home sit under. */
const PAGES_SECTION_ID = "pages";

/**
 * The app's own menu `groups` without the header of its Pages section, which
 * the mockup's default section draws in its place, so one Pages header shows.
 */
export function withoutPagesHeader(
  groups: readonly NavigationMenuItem[][],
): NavigationMenuItem[][] {
  return groups
    .map((group) =>
      group.filter(
        (item) => !(item.type === "label" && item.id === PAGES_SECTION_ID),
      ),
    )
    .filter((group) => group.length > 0);
}

/**
 * The app's own menu `groups` without the entries of the pages at `routes`
 * (or named by these full ids), the ones a mockup's spec copies or extends, so the sidebar lists each page once. An
 * entry that is no page goes once its children are gone, and a group once
 * its label is all that is left.
 */
export function withoutLivePages(
  groups: readonly NavigationMenuItem[][],
  routes: readonly string[],
): NavigationMenuItem[][] {
  const copied = new Set(routes);
  return groups
    .map((group) => withoutRoutes(group, copied))
    .filter((group) => group.some((item) => item.type !== "label"));
}
