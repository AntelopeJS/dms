/** The paths of the Studio: the viewer of one mockup, and the list of mockups with the page that creates one under it. */
const STUDIO_PATHS = ["/mockup", "/mockups"];

/** The corners the toaster stacks its toasts in. */
export type ToasterPosition = "bottom-left" | "bottom-right";

/**
 * The corner every toast stacks in on the page at `path`: bottom left in the
 * Studio, where the assistant's composer sits bottom right, bottom right
 * elsewhere.
 */
export function toasterPositionFor(path: string): ToasterPosition {
  const isStudio = STUDIO_PATHS.some(
    (studio) => path === studio || path.startsWith(`${studio}/`),
  );
  return isStudio ? "bottom-left" : "bottom-right";
}
