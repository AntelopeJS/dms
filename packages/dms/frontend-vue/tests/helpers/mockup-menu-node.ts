import type { MockupMenuNode } from "../../layers/dms-ui/app/entries/utils/mockup";

/** Builds a dashboard menu node: a page when `extra.page` is true, else a category over `children`. */
export function menuNode(
  fullId: string,
  displayName: string,
  extra: { icon?: string; page?: boolean } = {},
  children: MockupMenuNode[] = [],
): MockupMenuNode {
  const id = fullId.split(".").at(-1) ?? fullId;
  const fullSlug = `/${fullId.replaceAll(".", "/")}`;
  return {
    id,
    fullId,
    fullSlug,
    displayName,
    ...(extra.icon !== undefined && { icon: extra.icon }),
    ...(extra.page && { layoutUrl: fullSlug }),
    children: Object.fromEntries(children.map((child) => [child.id, child])),
    childrenOrders: children.map((child) => child.id),
  };
}
