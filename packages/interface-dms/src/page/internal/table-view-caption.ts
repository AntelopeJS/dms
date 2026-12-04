import type { Component } from "../../component";
import { childAccess } from "./component-tree";
import { getDeclaredComponentChildren } from "./component-target";

/**
 * Sets or clears the caption a table view takes from its page. Handed the
 * page's title when the table is the only one on its page, `undefined`
 * otherwise.
 */
type AdoptPageTitle = (title: string | undefined) => void;

/**
 * Every table view a factory built. One that declares its own caption has no
 * `adopt`, so it counts toward its page's tables without taking a title.
 */
const declaredTableViews = new WeakMap<Component, { adopt?: AdoptPageTitle }>();

/**
 * Record a table view, so the page that mounts it counts it among its tables.
 *
 * @param adopt Given only when the table declares no caption: sets the
 * caption and the name the roles editor lists the table under.
 *
 * @internal
 */
export function declareTableView(
  component: Component,
  adopt?: AdoptPageTitle,
): void {
  declaredTableViews.set(component, { adopt });
}

function collectTableViews(
  component: Component,
  found: Component[],
  ancestors: Set<Component>,
): void {
  if (ancestors.has(component)) return;
  if (declaredTableViews.has(component)) found.push(component);
  ancestors.add(component);
  for (const child of getDeclaredComponentChildren(component)) {
    if (childAccess(component, child.id) === "own") {
      collectTableViews(child.component, found, ancestors);
    }
  }
  ancestors.delete(component);
}

/**
 * Give the only table view of a page, nested containers included, the page's
 * title as its caption when it declares none; give every table of a page with
 * two or more none. Runs when the page registers, before its components'
 * permissions are registered, so the caption served and the name the roles
 * editor lists agree. A table opts out with `caption: ""`.
 *
 * @internal
 */
export function applyTableViewCaptions(
  components: Record<string, Component>,
  title: string | undefined,
): void {
  const tables: Component[] = [];
  for (const component of Object.values(components)) {
    collectTableViews(component, tables, new Set());
  }
  const adopted = tables.length === 1 && title ? title : undefined;
  for (const table of tables) {
    declaredTableViews.get(table)?.adopt?.(adopted);
  }
}
