import type { SiteLayoutTree } from "../../layers/dms-core/app/types/page";

export interface SiteLayoutNodeSpec {
  slug?: string;
  hasAccess?: boolean;
  hidden?: boolean;
  isModuleRoot?: boolean;
  children?: Record<string, SiteLayoutNodeSpec>;
}

function layoutNode(id: string, spec: SiteLayoutNodeSpec): SiteLayoutTree {
  const children = Object.fromEntries(
    Object.entries(spec.children ?? {}).map(([childId, child]) => [
      childId,
      layoutNode(childId, child),
    ]),
  );
  return {
    id,
    fullId: id,
    displayName: id,
    fullSlug: spec.slug ?? "",
    layoutUrl: spec.slug ? `${spec.slug}/pagelayout` : undefined,
    hasAccess: spec.hasAccess,
    hidden: spec.hidden,
    isModuleRoot: spec.isModuleRoot,
    children,
    childrenOrders: Object.keys(children),
  };
}

/** Builds a root `SiteLayoutTree` from nested page specs. */
export function buildSiteLayoutTree(
  children: Record<string, SiteLayoutNodeSpec>,
): SiteLayoutTree {
  return layoutNode("root", { children });
}
