import {
  type BaseComponentChild,
  type Component,
  ComponentTarget,
  type ComponentTargetInput,
} from "../../component";
import { isFunction } from "../../utils/internal/type-check";

/**
 * A component and its resolved position under a page's static root field.
 *
 * @internal
 */
export interface ResolvedComponentTarget {
  rootKey: string;
  path: readonly string[];
  component: Component;
}

/**
 * Read the info a component declares synchronously during page registration;
 * empty for one built from a promise.
 *
 * @internal
 */
export function getDeclaredComponentInfo(
  component: Component,
): Partial<Awaited<Component["componentInfo"]>> {
  const info: Partial<Awaited<Component["componentInfo"]>> &
    Partial<Promise<unknown>> = component.componentInfo;
  return !info || isFunction(info.then) ? {} : info;
}

/**
 * Read children that are available synchronously during page registration.
 *
 * @internal
 */
export function getDeclaredComponentChildren(
  component: Component,
): BaseComponentChild[] {
  return getDeclaredComponentInfo(component).children ?? [];
}

function targetParts(target: ComponentTargetInput): ComponentTarget {
  return target instanceof ComponentTarget
    ? target
    : new ComponentTarget(target, []);
}

function resolveDescendant(
  root: Component,
  path: readonly string[],
): Component | undefined {
  let component = root;
  for (const id of path) {
    const child = getDeclaredComponentChildren(component).find(
      (entry) => entry.id === id,
    );
    if (!child) return undefined;
    component = child.component;
  }
  return component;
}

/**
 * Resolve and validate a target against a page's static root components.
 *
 * @internal
 */
export function resolveComponentTarget(
  target: ComponentTargetInput,
  roots: Map<string, Component>,
): ResolvedComponentTarget | undefined {
  const { root, path } = targetParts(target);
  const rootEntry = [...roots].find(([, component]) => component === root);
  if (!rootEntry) return undefined;
  const component = resolveDescendant(root, path);
  if (!component) return undefined;
  return { rootKey: rootEntry[0], path, component };
}

/**
 * Build the id the recursive frontend component renderer assigns to a child,
 * from the id it assigned to the child's parent.
 *
 * @internal
 */
export function childComponentClientId(
  parentClientId: string,
  childId: string,
): string {
  return `${parentClientId}-child-${childId}`;
}

/**
 * Build the id assigned by the recursive frontend component renderer.
 *
 * @internal
 */
export function componentTargetClientId(
  target: ResolvedComponentTarget,
): string {
  return target.path.reduce(childComponentClientId, target.rootKey);
}
