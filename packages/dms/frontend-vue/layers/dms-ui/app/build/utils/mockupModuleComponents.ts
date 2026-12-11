import { isString } from "../../../../dms-core/app/utils/type-check";
import {
  type ComponentAnatomy,
  type ComponentLevel,
  isComponentLevel,
  isStringList,
  validAnatomy,
} from "./componentAnatomy";
import { isOptionalString, isRecord } from "./recordGuards";

/** A reusable custom component an installed module registers, as the Components canvas draws its card. */
export interface MockupModuleComponent extends ComponentAnatomy {
  /** The level the component declares: the lane of its card. */
  level: ComponentLevel;
  /** The name the component is registered under: what a `madeOf` names it by. */
  componentName: string;
  /** The id of the module's `RegisterModule` root. */
  module: string;
  /** The module's title as registered, an i18n key (`$…`) included. */
  moduleTitle: string;
  /** The component's name as registered, an i18n key (`$…`) included. */
  name: string;
  description?: string;
  icon?: string;
}

/** Whether `value` is a module component, its anatomy included. */
export function isModuleComponent(
  value: Parameters<typeof isRecord>[0],
): value is MockupModuleComponent {
  return (
    isRecord(value) &&
    isString(value.componentName) &&
    isString(value.module) &&
    isString(value.moduleTitle) &&
    isString(value.name) &&
    isOptionalString(value.description) &&
    isOptionalString(value.icon) &&
    isComponentLevel(value.level) &&
    (value.madeOf === undefined || isStringList(value.madeOf))
  );
}

/**
 * `state` with the module components that cannot be listed left out of it: an
 * entry with no level or a wrong one is dropped, and a wrong `madeOf` costs
 * its component only that field, so the mockup's state is not refused for
 * either.
 */
export function withListableModuleComponents(
  state: Parameters<typeof isRecord>[0],
): Parameters<typeof isRecord>[0] {
  if (!isRecord(state) || !Array.isArray(state.moduleComponents)) return state;
  return {
    ...state,
    moduleComponents: state.moduleComponents.flatMap(
      (entry: Parameters<typeof isRecord>[0]) => {
        if (!isRecord(entry)) return [entry];
        if (!isComponentLevel(entry.level)) return [];
        const { madeOf, ...rest } = entry;
        return [{ ...rest, ...validAnatomy({ madeOf }) }];
      },
    ),
  };
}
