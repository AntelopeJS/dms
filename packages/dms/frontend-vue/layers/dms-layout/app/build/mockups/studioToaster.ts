import { isStudioPath } from "#dms-ui/app/entries/utils/mockupLinks";

/** The corners the toaster stacks its toasts in. */
export type ToasterPosition = "bottom-left" | "bottom-right";

/**
 * The corner every toast stacks in on the page at `path`: bottom left in the
 * Studio, where the assistant's composer sits bottom right, bottom right
 * elsewhere.
 */
export function toasterPositionFor(path: string): ToasterPosition {
  return isStudioPath(path) ? "bottom-left" : "bottom-right";
}
