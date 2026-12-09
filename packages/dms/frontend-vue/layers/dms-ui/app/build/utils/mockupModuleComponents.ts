import { isString } from "../../../../dms-core/app/utils/type-check";
import {
  type ComponentAnatomy,
  isComponentLevel,
  isStringList,
  validAnatomy,
} from "./componentAnatomy";
import { isOptionalString, isRecord } from "./recordGuards";

/** A custom component an installed module registers, as the Components canvas draws its card. */
export interface MockupModuleComponent extends ComponentAnatomy {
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
    (value.level === undefined || isComponentLevel(value.level)) &&
    (value.madeOf === undefined || isStringList(value.madeOf))
  );
}

/**
 * `state` with the anatomy a module component writes wrongly left out of it,
 * so a wrong `level` or `madeOf` costs the component its field and the
 * mockup's state is not refused for it.
 */
export function withValidAnatomyOfModuleComponents(
  state: Parameters<typeof isRecord>[0],
): Parameters<typeof isRecord>[0] {
  if (!isRecord(state) || !Array.isArray(state.moduleComponents)) return state;
  return {
    ...state,
    moduleComponents: state.moduleComponents.map(
      (entry: Parameters<typeof isRecord>[0]) => {
        if (!isRecord(entry)) return entry;
        const { level, madeOf, ...rest } = entry;
        return { ...rest, ...validAnatomy({ level, madeOf }) };
      },
    ),
  };
}
