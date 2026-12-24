/**
 * The children of a layout block (a Card, a VStack, a Grid) as
 * `RecursiveComponent` draws them: each child's component resolved by its
 * registered name, none when no component has it, its own children likewise.
 */
export function resolveComponentChildren(
  children: ComponentChild[],
): ResolvedComponentInfo[] {
  return children.map((child) => {
    const { id, component, ...additionalProps } = child;
    return {
      id,
      options: component.options,
      component: resolveDmsComponent(component.componentName),
      componentName: component.componentName,
      refreshName: component.refreshName,
      children: component.children
        ? resolveComponentChildren(component.children)
        : [],
      ...additionalProps,
    };
  });
}
