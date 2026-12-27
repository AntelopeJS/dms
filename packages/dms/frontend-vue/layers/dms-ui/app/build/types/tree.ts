import type { LinkProps, NavigationMenuItem } from "@nuxt/ui";
import { buildLinkWithQuery } from "#dms-core/app/utils/routePath";

export interface TreeItem extends LinkProps {
  id: string;
  title: string;
  icon?: string;
  children?: TreeItem[];
}

/** The menu groups of the first-level entries declared with `placement`, unset for the scrolling menu. */
export function convertSiteLayoutTreeToTreeItems(
  siteLayoutTree: SiteLayoutTree | null | undefined,
  placement?: SiteLayoutTree["placement"],
): NavigationMenuItem[][] {
  if (!siteLayoutTree) {
    return [];
  }

  return convertToTreeItems(siteLayoutTree, placement);
}

const EXCLUDED_TOP_LEVEL_IDS = new Set(["settings", "modules"]);

/** Whether nothing of `item` shows: a page left out of the menu still gives its children, which take its place. */
function isBranchHidden(item: SiteLayoutTree): boolean {
  return item.hasAccess === false && !item.layoutUrl;
}

function isExcludedFromRoot(item: SiteLayoutTree): boolean {
  return (
    EXCLUDED_TOP_LEVEL_IDS.has(item.id) ||
    item.isModuleRoot === true ||
    isBranchHidden(item)
  );
}

export function buildMenuItemTarget(item: SiteLayoutTree): string | undefined {
  if (!item.layoutUrl) {
    return undefined;
  }
  return buildLinkWithQuery(item.fullSlug, item.query);
}

function buildNavigationItem(
  item: SiteLayoutTree,
  children: NavigationMenuItem[],
): DmsMenuItem {
  const to = buildMenuItemTarget(item);
  return {
    id: item.fullId,
    fullId: item.fullId,
    label: item.displayName,
    icon: item.icon,
    to,
    variant: item.variant,
    status: item.status,
    badge: item.badge,
    badgeTone: item.badgeTone,
    children: children.length > 0 ? children : undefined,
  };
}

function buildLabelGroup(
  item: SiteLayoutTree,
  children: NavigationMenuItem[],
): NavigationMenuItem[] {
  return [
    {
      id: item.id,
      fullId: item.fullId,
      label: item.displayName,
      icon: item.icon,
      type: "label",
    },
    ...children,
  ];
}

function convertToTreeItems(
  node: SiteLayoutTree,
  placement: SiteLayoutTree["placement"],
): NavigationMenuItem[][] {
  const groups: NavigationMenuItem[][] = [];

  for (const nodeId of node.childrenOrders) {
    const item = node.children[nodeId];
    if (!item || isExcludedFromRoot(item) || item.placement !== placement) {
      continue;
    }

    const children = convertChildrenToItems(item);

    if (item.hasAccess === false) {
      groups.push(...children.map((child) => [child]));
    } else if (item.type === "label") {
      if (children.length === 0) {
        continue;
      }
      groups.push(buildLabelGroup(item, children));
    } else {
      groups.push([buildNavigationItem(item, children)]);
    }
  }

  return groups;
}

function convertChildrenToItems(node: SiteLayoutTree): NavigationMenuItem[] {
  return node.childrenOrders.flatMap((nodeId): NavigationMenuItem[] => {
    const item = node.children[nodeId];
    if (!item || item.isModuleRoot || isBranchHidden(item)) {
      return [];
    }
    if (item.hasAccess === false) return convertChildrenToItems(item);

    return [buildNavigationItem(item, convertChildrenToItems(item))];
  });
}

const MODULE_PAGES_GROUP_ID = "module-pages";
const MODULE_PAGES_GROUP_LABEL = "$menu.section.pages";

export function convertSiteLayoutTreeToTreeItemsForModule(
  moduleRoot: SiteLayoutTree | null | undefined,
): NavigationMenuItem[][] {
  if (!moduleRoot) {
    return [];
  }

  const subCategoryGroups: NavigationMenuItem[][] = [];
  const pageItems: NavigationMenuItem[] = [];

  for (const nodeId of moduleRoot.childrenOrders) {
    const item = moduleRoot.children[nodeId];
    if (!item || isBranchHidden(item)) {
      continue;
    }

    const children = convertChildrenToItems(item);

    if (item.hasAccess === false) {
      pageItems.push(...children);
    } else if (item.type === "label") {
      if (children.length === 0) {
        continue;
      }

      subCategoryGroups.push(buildLabelGroup(item, children));
    } else {
      pageItems.push(buildNavigationItem(item, children));
    }
  }

  const groups: NavigationMenuItem[][] = [];

  if (pageItems.length > 0) {
    groups.push([
      {
        id: MODULE_PAGES_GROUP_ID,
        label: MODULE_PAGES_GROUP_LABEL,
        type: "label",
      },
      ...pageItems,
    ]);
  }
  groups.push(...subCategoryGroups);

  return groups;
}
