import type { SiteLayoutTree } from "#dms-core/app/types/page";

const MODULES_TREE_KEY = "modules";

function findModuleRootNode(
  tree: SiteLayoutTree | undefined,
  moduleId: string,
): SiteLayoutTree | null {
  if (!tree) return null;
  const modulesNode = tree.children[MODULES_TREE_KEY];
  if (!modulesNode) return null;
  for (const childId of modulesNode.childrenOrders) {
    const child = modulesNode.children[childId];
    if (!child) continue;
    if (child.isModuleRoot && child.id === moduleId) {
      return child;
    }
  }
  return null;
}

function isOpenablePage(node: SiteLayoutTree): boolean {
  return !!node.layoutUrl && node.hasAccess !== false;
}

/** Whether the page's address can be opened as it is, with no parameter to fill. */
function hasFixedAddress(node: SiteLayoutTree): boolean {
  return !node.fullSlug.includes(":");
}

function isMenuPage(node: SiteLayoutTree): boolean {
  return node.hidden !== true && hasFixedAddress(node);
}

/** The first page the caller may open under `node`, in menu order. */
function findPage(
  node: SiteLayoutTree,
  accepts: (page: SiteLayoutTree) => boolean,
): SiteLayoutTree | null {
  if (isOpenablePage(node) && accepts(node)) return node;
  for (const childId of node.childrenOrders) {
    const child = node.children[childId];
    if (!child || child.hasAccess === false) continue;
    const found = findPage(child, accepts);
    if (found) return found;
  }
  return null;
}

/**
 * The page a module opens on: its `landingPage` when the caller may open it,
 * else the first page of its menu, else its first hidden page without a
 * parameter in its address.
 */
export function resolveModuleLandingSlug(
  tree: SiteLayoutTree | undefined,
  moduleId: string,
  landingPage: string | undefined,
): string | null {
  const moduleRoot = findModuleRootNode(tree, moduleId);
  if (!moduleRoot) return null;
  const declared = landingPage
    ? findPage(moduleRoot, (page) => page.id === landingPage)
    : null;
  const page =
    declared ??
    findPage(moduleRoot, isMenuPage) ??
    findPage(moduleRoot, hasFixedAddress);
  return page?.fullSlug ?? null;
}
