import { isString } from "../../../../dms-core/app/utils/type-check";

/** How far a card is composed: an atom draws itself, a molecule and an organism are made of other cards. */
export const COMPONENT_LEVELS = ["atom", "molecule", "organism"] as const;

export type ComponentLevel = (typeof COMPONENT_LEVELS)[number];

/** Whether `value` names a level of the design system. */
export function isComponentLevel(value: unknown): value is ComponentLevel {
  const levels: readonly unknown[] = COMPONENT_LEVELS;
  return levels.includes(value);
}

/** Whether `value` is a list of strings. */
export function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

/** Where a block type or a module component sits in the design system, and what it is made of. */
export interface ComponentAnatomy {
  level?: ComponentLevel;
  /** A design atom by name, a block type by its catalog key, or a module component by its component name. */
  madeOf?: string[];
}

/**
 * The anatomy of a registration read from the backend, each field kept only
 * when it is well-formed: a registration with a wrong `level` or `madeOf`
 * keeps its card, minus that field.
 */
export function validAnatomy(read: {
  level?: unknown;
  madeOf?: unknown;
}): ComponentAnatomy {
  return {
    ...(isComponentLevel(read.level) && { level: read.level }),
    ...(isStringList(read.madeOf) && { madeOf: read.madeOf }),
  };
}
