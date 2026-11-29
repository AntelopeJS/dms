import type { PermissionAccess } from "./permissions";

export interface ActionDefinition {
  title: string;
  icon?: string;
  description?: string;
  /**
   * Other actions of the same component this one needs, by id: a table's
   * `edit` needs its `view`, the read that loads the row into the form. The
   * roles editor grants them with it, and a role is saved with them.
   */
  dependencies?: string[];
  defaultGranted?: boolean;
  /**
   * Whether the action only reads data or changes it, carried to its
   * permission as `Permission.access`. Declare it on every action: an
   * action without it is never granted by a rule that grants reading only.
   */
  access?: PermissionAccess;
}
