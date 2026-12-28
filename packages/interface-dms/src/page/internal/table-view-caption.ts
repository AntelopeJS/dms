import {
  TABLE_VIEW_COMPONENT_NAME,
  UNTITLED_TABLE_VIEW_NAME,
} from "../../component-options/internal/page-layout";
import type {
  ChildSerialized,
  Component,
  ComponentInfoSerialized,
} from "../../component";
import { isObject, isString } from "../../utils/internal/type-check";
import { getDeclaredComponentInfo } from "./component-target";
import { collectComponentTree } from "./component-tree";

/**
 * The page title one registration gives the table views that declare no
 * caption, by the permission id of the position each one holds.
 *
 * @internal
 */
export type TableViewTitles = ReadonlyMap<string, string>;

/** No table view of the page takes its title. */
export const NO_TABLE_VIEW_TITLES: TableViewTitles = new Map();

function declaresCaption(component: Component): boolean {
  const { options } = getDeclaredComponentInfo(component);
  return isObject(options) && "caption" in options && isString(options.caption);
}

/** @internal */
export function isTableView(component: Component): boolean {
  return (
    getDeclaredComponentInfo(component).componentName ===
    TABLE_VIEW_COMPONENT_NAME
  );
}

/**
 * The titles one registration of a page gives its table views: the page's
 * title to its only table view, nested containers included, when that table
 * declares no caption, and nothing when the page carries two or more. A caption
 * a table declares, `""` included, is never replaced. Resolved from the
 * components the page holds as it registers, so a table view shared by several
 * pages takes the title of each one it is served on.
 *
 * @param roots The page's components by key.
 * @param permissionId The permission id a root component's key stands for.
 * @param title The page's `displayName`.
 *
 * @internal
 */
export function resolveTableViewTitles(
  roots: Record<string, Component>,
  permissionId: (key: string) => string,
  title: string | undefined,
): TableViewTitles {
  const tables = Object.entries(roots).flatMap(([key, root]) =>
    collectComponentTree(root, permissionId(key)).filter(
      (node) => node.access === "own" && isTableView(node.component),
    ),
  );
  const only = tables.length === 1 ? tables[0] : undefined;
  if (!title || !only || declaresCaption(only.component)) {
    return NO_TABLE_VIEW_TITLES;
  }
  return new Map([[only.permissionId, title]]);
}

/**
 * The name the roles editor lists a component under at a position: the page
 * title for a table view that takes it and has no name of its own.
 *
 * @internal
 */
export function titledName(
  titles: TableViewTitles,
  permissionId: string,
  component: Component,
): string {
  const title = titles.get(permissionId);
  return title !== undefined &&
    component.metadata.name === UNTITLED_TABLE_VIEW_NAME
    ? title
    : component.metadata.name;
}

/**
 * The serialization of a page component with each table view that takes the
 * page's title carrying it as its caption. Copies what it changes: the
 * serialization of a component shared with other pages is never written to.
 *
 * @param permissionId The permission id of the position `component` holds.
 *
 * @internal
 */
export function withTableViewTitles(
  component: ComponentInfoSerialized,
  permissionId: string,
  titles: TableViewTitles,
): ComponentInfoSerialized {
  if (titles.size === 0) return component;
  const children = component.children?.map((child): ChildSerialized => ({
    ...child,
    component: withTableViewTitles(
      child.component,
      `${permissionId}.${child.id}`,
      titles,
    ),
  }));
  const titled = children ? { ...component, children } : component;
  const title = titles.get(permissionId);
  if (title === undefined) return titled;
  const declared = isObject(component.options) ? component.options : undefined;
  return { ...titled, options: { ...declared, caption: title } };
}
