import type { ComponentLevel } from "@antelopejs/interface-dms/component-anatomy";

/** A custom component an installed module registers, as the mockup's Components tab draws its card. */
export interface MockupModuleComponent {
  /** The name the component is registered under, which a `madeOf` names it by. */
  componentName: string;
  /** The id of the module's `RegisterModule` root. */
  module: string;
  /** The root's title as registered, an i18n key included. */
  moduleTitle: string;
  /** The name `.meta()` gives the component, its component name when it gives none. */
  name: string;
  description?: string;
  icon?: string;
  level?: ComponentLevel;
  madeOf?: string[];
}
