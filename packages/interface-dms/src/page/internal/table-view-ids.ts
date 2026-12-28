import { TABLE_VIEW_COMPONENT_NAME } from "../../component-options/internal/page-layout";
import type { ChildSerialized, ComponentInfoSerialized } from "../../component";
import { isObject } from "../../utils/internal/type-check";

/** What a served table view learns of its place in the page. */
interface TableViewPlacement {
  /** Its {@link tableViewKey}, prefixing its URL keys (`?<tableId>.view=`). */
  tableId: string;
  /** No other table view shares the page: the short URL keys are its own. */
  isSoleTableView: boolean;
}

const isTableView = (component: ComponentInfoSerialized): boolean =>
  component.componentName === TABLE_VIEW_COMPONENT_NAME;

const lastId = (path: string): string => path.slice(path.lastIndexOf(".") + 1);

/**
 * The key of a table view in its page: its id, or the path of ids down to it
 * (`closed.table`) when another table view of the page has the same id.
 *
 * @param path The path of ids of the table view.
 * @param paths The paths of every table view of the page.
 *
 * @internal
 */
export function tableViewKey(path: string, paths: readonly string[]): string {
  const id = lastId(path);
  return paths.some((other) => other !== path && lastId(other) === id)
    ? path
    : id;
}

function tableViewPaths(
  components: Record<string, ComponentInfoSerialized>,
): string[] {
  const pathsUnder = (
    component: ComponentInfoSerialized,
    path: string,
  ): string[] => [
    ...(isTableView(component) ? [path] : []),
    ...(component.children ?? []).flatMap((child) =>
      pathsUnder(child.component, `${path}.${child.id}`),
    ),
  ];
  return Object.entries(components).flatMap(([id, component]) =>
    pathsUnder(component, id),
  );
}

function placeTableViews(
  component: ComponentInfoSerialized,
  path: string,
  placementOf: (path: string) => TableViewPlacement,
): ComponentInfoSerialized {
  const children = component.children?.map((child): ChildSerialized => ({
    ...child,
    component: placeTableViews(
      child.component,
      `${path}.${child.id}`,
      placementOf,
    ),
  }));
  const placed = children ? { ...component, children } : component;
  if (!isTableView(component)) return placed;
  const { options } = component;
  const declared = isObject(options) ? options : undefined;
  return { ...placed, options: { ...declared, ...placementOf(path) } };
}

/**
 * The page's components, each table view among them told its key in the
 * page and whether it is the page's only one: a URL addresses a table view's
 * views and tabs by that key, and by the short `?view=` / `?tab=` only when
 * it is alone.
 *
 * @param components The components served to the caller.
 * @param declared Every component of the page, so that a key does not depend
 * on what the caller may see.
 *
 * @internal
 */
export function withTableViewPlacements(
  components: Record<string, ComponentInfoSerialized>,
  declared = components,
): Record<string, ComponentInfoSerialized> {
  const total = tableViewPaths(components).length;
  if (total === 0) return components;
  const paths = tableViewPaths(declared);
  const placementOf = (path: string): TableViewPlacement => ({
    tableId: tableViewKey(path, paths),
    isSoleTableView: total === 1,
  });
  return Object.fromEntries(
    Object.entries(components).map(([id, component]) => [
      id,
      placeTableViews(component, id, placementOf),
    ]),
  );
}
