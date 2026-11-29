import type { NavigationMenuItem } from "@nuxt/ui";
import type {
  PreviewNavigation,
  PreviewNavigationCategory,
  PreviewNavigationItem,
  PreviewNavigationModule,
} from "#dms-ui/app/entries/utils/blockPreview";
import { DEFAULT_PAGE_ICON } from "../../../utils/dms-icons";

/** The menu slot drawing a mockup section's header. */
export const MOCKUP_SECTION_SLOT = "mockup-section";

/** The menu slot drawing a mockup page's row. */
export const MOCKUP_PAGE_SLOT = "mockup-page";

/** The menu slot drawing a module's root header and the labels of its sub-sections. */
export const MOCKUP_MODULE_SLOT = "mockup-module";

const SECTION_ID_PREFIX = "mockup-section:";
const PAGE_ID_PREFIX = "mockup-page:";
const MODULE_ID_PREFIX = "mockup-module:";
/** Sets a module's sub-section, its label and its rows, in from the module's root. */
const MODULE_NESTED_CLASS = "ps-6";
/** Spaces a sub-section's label from the rows above it. */
const MODULE_SECTION_LABEL_CLASS = `${MODULE_NESTED_CLASS} pt-3`;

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
 * spec's own sections stands for. A module's header and rows are in `groups`
 * alone: they are read-only, so no entry stands for them.
 */
export interface MockupMenu {
  groups: NavigationMenuItem[][];
  entries: ReadonlyMap<string, MockupMenuEntry>;
}

interface MockupMenuOptions {
  /** The default section's header: the real menu's title for its built-in Pages section. */
  defaultSection: string;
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

/** A module's header: its icon and title, a menu root under the app's own menu. */
function moduleHeader(module: PreviewNavigationModule): NavigationMenuItem {
  return {
    id: `${MODULE_ID_PREFIX}${module.id}`,
    type: "label",
    label: module.title,
    icon: module.icon,
    slot: MOCKUP_MODULE_SLOT,
    "data-dms-preview-module": module.id,
  };
}

/** The label of a module's sub-section: its category's title and icon. */
function moduleSectionLabel(
  module: PreviewNavigationModule,
  category: PreviewNavigationCategory,
): NavigationMenuItem {
  return {
    id: `${MODULE_ID_PREFIX}${module.id}:${category.id}`,
    type: "label",
    label: category.title,
    icon: category.icon,
    slot: MOCKUP_MODULE_SLOT,
    class: MODULE_SECTION_LABEL_CLASS,
    "data-dms-preview-module-section": category.id,
  };
}

/**
 * A module page's row: it picks the page like a spec page's, but is no
 * entry, so it is never dragged or edited. A row of a sub-section is set in
 * under its label.
 */
function modulePageItem(
  item: PreviewNavigationItem,
  isActive: boolean,
  isNested: boolean,
  select: (id: string) => void,
): NavigationMenuItem {
  return {
    ...(isNested && { class: MODULE_NESTED_CLASS }),
    label: item.label,
    icon: item.icon ?? DEFAULT_PAGE_ICON,
    active: isActive,
    "aria-label": item.label,
    "aria-current": isActive ? "page" : undefined,
    "data-dms-preview-page": item.id,
    onSelect: () => select(item.id),
  };
}

/** A module's group: its header, then its root pages, then each sub-section as a label over its pages. */
function moduleGroup(
  module: PreviewNavigationModule,
  active: string | undefined,
  select: (id: string) => void,
): NavigationMenuItem[] {
  const group = [moduleHeader(module)];
  for (const section of module.sections) {
    if (section.category) {
      group.push(moduleSectionLabel(module, section.category));
    }
    for (const item of section.items) {
      group.push(
        modulePageItem(
          item,
          item.id === active,
          section.category !== undefined,
          select,
        ),
      );
    }
  }
  return group;
}

/**
 * The sidebar's menu of a mockup, drawn after the app's own menu: first the
 * spec's own sections, then one group per module, in the spec's order. A
 * section is a label over its pages, the default one (pages without
 * category) under the real menu's Pages header, and each page a row with its
 * icon, the active one highlighted. A section with no page is left out,
 * except while editing, when every category is listed, and the default
 * section too once there are categories to drag its pages from. A module is
 * a root header with its icon and title, then its root pages, then each of
 * its categories as a label over its pages. Its header and rows are
 * read-only: a row picks its page and highlights while active, but is not
 * draggable, and no editing entry stands for it.
 */
export function mockupMenu(
  navigation: PreviewNavigation,
  options: MockupMenuOptions,
): MockupMenu {
  const isEditable = navigation.editable === true;
  const hasCategories = navigation.sections.some(
    (section) => section.category !== undefined,
  );
  const entries = new Map<string, MockupMenuEntry>();
  const groups: NavigationMenuItem[][] = [];
  navigation.sections.forEach((section, index) => {
    const isEmpty = section.items.length === 0;
    const isListed =
      !isEmpty ||
      (isEditable && (section.category !== undefined || hasCategories));
    if (!isListed) return;
    const id = `${SECTION_ID_PREFIX}${index}`;
    entries.set(id, {
      kind: "section",
      section: index,
      category: section.category,
      isEmpty,
    });
    const group = [headerItem(id, section.category, options.defaultSection)];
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
    groups.push(group);
  });
  for (const module of navigation.modules ?? []) {
    groups.push(moduleGroup(module, navigation.active, options.select));
  }
  return { groups, entries };
}
