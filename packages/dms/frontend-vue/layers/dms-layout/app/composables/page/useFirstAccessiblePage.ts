const SIDEBAR_EXCLUDED_TOP_LEVEL_IDS = new Set(["settings", "modules"]);
const LAST_RESORT_EXCLUDED_TOP_LEVEL_IDS = new Set(["modules"]);

interface NavigablePage {
  path: string;
  hasAccess: boolean;
}

/** The path of a page a person can navigate to, or `undefined` for any other node. */
function navigablePath(node: SiteLayoutTree): string | undefined {
  const { fullSlug } = node;
  if (!node.layoutUrl || !fullSlug || fullSlug.includes(":")) {
    return undefined;
  }
  return node.hidden === true ? undefined : fullSlug;
}

/**
 * The navigable project pages under `node`, in tree (sidebar) order, a page
 * before the pages under it. Module roots and the excluded top-level ids are
 * skipped. A page the viewer cannot open is yielded and descended into all the
 * same, because a denied category can hold accessible pages.
 */
function* navigablePages(
  node: SiteLayoutTree,
  excludedTopLevelIds: Set<string>,
  isTopLevel: boolean,
): Generator<NavigablePage> {
  for (const childId of node.childrenOrders) {
    const child = node.children[childId];
    if (!child || child.isModuleRoot) {
      continue;
    }
    if (isTopLevel && excludedTopLevelIds.has(child.id)) {
      continue;
    }
    const path = navigablePath(child);
    if (path !== undefined) {
      yield { path, hasAccess: child.hasAccess !== false };
    }
    yield* navigablePages(child, excludedTopLevelIds, false);
  }
}

function firstAccessibleIn(
  tree: SiteLayoutTree,
  excludedTopLevelIds: Set<string>,
): string | undefined {
  for (const page of navigablePages(tree, excludedTopLevelIds, true)) {
    if (page.hasAccess) {
      return page.path;
    }
  }
  return undefined;
}

/**
 * Pure resolver: the path of the first page a user can access in the given site
 * layout tree, in tree (sidebar) order. A category the user cannot access is
 * still descended into, because it can hold accessible pages — the goal is to
 * drop the user on a usable page rather than a 403, even when the sidebar hides
 * that page's category. Only navigable, non-hidden leaf pages the user can
 * access are returned. `settings` pages are a last resort; module pages are
 * never a target. Returns `undefined` when the tree is missing or nothing is
 * accessible. Takes the tree as an argument so it can run after an `await`
 * (where composable context is no longer available).
 */
export function firstAccessiblePagePath(
  tree: SiteLayoutTree | undefined,
): string | undefined {
  if (!tree) {
    return undefined;
  }
  return (
    firstAccessibleIn(tree, SIDEBAR_EXCLUDED_TOP_LEVEL_IDS) ??
    firstAccessibleIn(tree, LAST_RESORT_EXCLUDED_TOP_LEVEL_IDS)
  );
}

/** What the homepage shows when no page the person can open sits at its address. */
export type HomepageFallback =
  | { kind: "redirect"; path: string }
  | { kind: "empty-project" }
  | { kind: "no-access" };

/** Who is at the homepage, as far as its fallback is concerned. */
export interface HomepageViewer {
  /** The platform owner, in a development build, where mockups exist. */
  ownerInDevelopment: boolean;
}

/**
 * What the homepage shows when no page the person can open sits at its
 * address:
 *
 * - the owner in development, in a project with no navigable project page,
 *   or before the tree loads: `empty-project`, so they start building;
 * - otherwise the first page the person can open, as
 *   {@link firstAccessiblePagePath} finds it (project pages, then
 *   `settings`): `redirect` to its path;
 * - no page at all the person can open: `no-access`.
 */
export function homepageFallback(
  tree: SiteLayoutTree | undefined,
  viewer: HomepageViewer,
): HomepageFallback {
  if (viewer.ownerInDevelopment && !hasProjectPage(tree)) {
    return { kind: "empty-project" };
  }
  const path = firstAccessiblePagePath(tree);
  return path === undefined
    ? { kind: "no-access" }
    : { kind: "redirect", path };
}

function hasProjectPage(tree: SiteLayoutTree | undefined): boolean {
  return (
    tree !== undefined &&
    navigablePages(tree, SIDEBAR_EXCLUDED_TOP_LEVEL_IDS, true).next().done !==
      true
  );
}

/**
 * Composable wrapper around {@link firstAccessiblePagePath} that reads the
 * current site layout. Call it synchronously (outside an `await`); to resolve
 * after an `await`, capture the tree first and call `firstAccessiblePagePath`.
 */
export function useFirstAccessiblePagePath(): string | undefined {
  const { siteLayoutTree } = useSiteLayout();
  return firstAccessiblePagePath(siteLayoutTree.value);
}
