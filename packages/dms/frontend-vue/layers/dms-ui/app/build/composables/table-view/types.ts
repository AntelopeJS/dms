import type { DrawerDirection } from "../../../composables/containers/types";

export enum TableRowAction {
  view = "view",
  edit = "edit",
  new = "new",
  duplicate = "duplicate",
}

export enum FormContainerType {
  drawer = "drawer",
  modal = "modal",
  page = "page",
}

/**
 * Where a table view opens its forms when its `formContainer` names none:
 * interface-dms registers no form page for such a table view.
 */
export const DEFAULT_FORM_CONTAINER_TYPE = FormContainerType.modal;

/** The edges a table view's `drawer` form slides in from. */
export type FormDrawerDirection = Extract<DrawerDirection, "bottom" | "right">;

/** The edge a `drawer` form slides in from when its container names none. */
export const DEFAULT_FORM_DRAWER_DIRECTION: FormDrawerDirection = "bottom";
