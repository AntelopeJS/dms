import { previewStructureVersion } from "./page/notifications";

/**
 * A number that changes whenever a page, a category, a module or a dynamic
 * menu provider is registered or removed: what any user may open changed.
 */
export function pageStructureVersion(): number {
  return previewStructureVersion;
}
