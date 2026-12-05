import type { NavigationMenuItem } from "@nuxt/ui";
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

/** The menu slot drawing the header of the read-only Settings group. */
export const MOCKUP_SETTINGS_SLOT = "mockup-settings";

const SECTION_ID_PREFIX = "mockup-section:";
const PAGE_ID_PREFIX = "mockup-page:";
const SETTINGS_ID = "mockup-settings";
const SETTINGS_ICON = "i-ph-gear-light";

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
 * spec's own sections stands for. `footer` holds the sections whose category
 * has `placement: "footer"`, which the sidebar pins at its bottom, and
 * `groups` the others. The rows of a module and of Settings are in `groups`
 * alone: they are read-only, so no entry stands for them.
 */
export interface MockupMenu {
  groups: NavigationMenuItem[][];
  footer: NavigationMenuItem[][];
  entries: ReadonlyMap<string, MockupMenuEntry>;
}

interface MockupMenuOptions {
  /** The default section's header: the real menu's title for its built-in Pages section. */
  defaultSection: string;
  /** The header of the group of pages that extend a page of Settings. */
  settingsSection: string;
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
 * A read-only page's row, of a module or of Settings: it picks the page like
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

/** The group of the pages that extend a page of Settings: a Settings header with its gear, then a row for each. */
function settingsGroup(
  items: readonly PreviewNavigationItem[],
  active: string | undefined,
  options: MockupMenuOptions,
): NavigationMenuItem[] {
  return [
    {
      id: SETTINGS_ID,
      type: "label",
      label: options.settingsSection,
      icon: SETTINGS_ICON,
      slot: MOCKUP_SETTINGS_SLOT,
      "data-dms-preview-settings": "",
    },
    ...items.map((item) =>
      readOnlyPageItem(item, item.id === active, options.select),
    ),
  ];
}

/**
 * The sidebar's menu of a mockup, drawn after the app's own menu. While a
 * page of a module is current, the sidebar is inside that module, as the
 * dashboard draws it: one group of the module's pages, read-only, the active
 * one marked, with the footer sections still pinned below, as the dashboard
 * keeps its footer entries there. Otherwise: the spec's own sections, then
 * the Settings group. A section whose category has `placement: "footer"` is
 * in `footer`, not `groups`, with its entries and its section index; inside a
 * module only those sections are listed. A section is a label over its
 * pages, the default one (pages without category) under the real menu's
 * Pages header, and each page a row with its icon, the active one
 * highlighted. A section with no page is left out,
 * except while editing, when every category is listed. The default section
 * is the root category: it shows only when it holds a page. The pages that
 * extend a page of Settings follow under a Settings header, read-only: a row
 * picks its page and highlights while active, but is not draggable, and no
 * editing entry stands for it.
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
    (isFooter ? footer : groups).push(group);
  });
  if (navigation.module) {
    return {
      groups: [
        navigation.module.items.map((item) =>
          readOnlyPageItem(item, item.id === navigation.active, options.select),
        ),
      ],
      footer,
      entries,
    };
  }
  if (navigation.settings && navigation.settings.length > 0) {
    groups.push(settingsGroup(navigation.settings, navigation.active, options));
  }
  return { groups, footer, entries };
}
