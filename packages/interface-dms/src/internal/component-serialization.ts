import type {
  ChildSerialized,
  ComponentAnchor,
  ComponentInfoPromise,
  ComponentInfoSerialized,
} from "../component";
import { isString } from "../utils/internal/type-check";

/** @internal */
export function normalizeComponentAnchor(
  anchor: ComponentAnchor,
): readonly string[] {
  return isString(anchor) ? anchor.split(".") : [...anchor];
}

/** @internal */
export async function serializedInfo<T>(
  componentInfo: Awaited<ComponentInfoPromise<T>>,
  options: T | undefined,
): Promise<ComponentInfoSerialized<T>> {
  const children = componentInfo.children
    ? await Promise.all(componentInfo.children.map(serializeChild))
    : undefined;
  return { ...componentInfo, options, children: children ?? [] };
}

async function serializeChild(
  child: NonNullable<Awaited<ComponentInfoPromise>["children"]>[number],
): Promise<ChildSerialized> {
  const { id, component, ...additionalProps } = child;
  return {
    id,
    component: await component.serialize(),
    ...additionalProps,
  };
}

/** @internal */
export function serializeInfoSync<T>(
  info: ComponentInfoPromise<T>,
): ComponentInfoSerialized<T> {
  if (info instanceof Promise) {
    throw new TypeError(
      "serializeSync() cannot read a component built from a promise: call serialize()",
    );
  }
  return {
    ...info,
    children: (info.children ?? []).map(({ id, component, ...rest }) => ({
      id,
      component: component.serializeSync(),
      ...rest,
    })),
  };
}
